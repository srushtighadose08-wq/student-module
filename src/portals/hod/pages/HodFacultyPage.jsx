import React, { useState } from 'react';
import { getHodApi } from '../../../api/hod';
import { useAuth } from '../../../context/AuthContext';
import { useHodRequest } from '../useHodRequest';
import { HodEmpty, HodError, HodHeader, HodLoading } from './HodPageStates';

export function HodFacultyPage() {
  const { account } = useAuth();
  const departmentId = account?.department_id;
  const [divisionId, setDivisionId] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const { data, error, loading, retry } = useHodRequest(async () => {
    const api = getHodApi();
    const [catalogue, faculty, registrations] = await Promise.all([
      api.getAcademicCatalogue(departmentId),
      api.getDepartmentFaculty(),
      api.getPendingRegistrations(departmentId),
    ]);
    const assignments = await api.getClassTeacherAssignments(catalogue.divisions.map((division) => division.id));
    return { catalogue, faculty, registrations, assignments };
  }, `hod-faculty:${departmentId}`);

  const assignTeacher = async (event) => {
    event.preventDefault();
    setActionError('');
    setBusy('class-teacher');
    try {
      await getHodApi().assignClassTeacher(divisionId, facultyId);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Class teacher assignment failed.');
    } finally {
      setBusy('');
    }
  };

  const review = async (request, decision) => {
    let reason = '';
    if (decision === 'REJECTED') {
      reason = window.prompt('Enter the rejection reason:') || '';
      if (!reason.trim()) return;
    }
    if (!window.confirm(`${decision === 'APPROVED' ? 'Approve' : 'Reject'} this ${request.requested_role.toLowerCase()} registration?`)) return;
    setActionError('');
    setBusy(request.request_id);
    try {
      await getHodApi().reviewRegistration(request.request_id, decision, reason);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Registration review failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <HodLoading label="Loading department faculty and approvals..." />;
  if (error && !data) return <HodError error={error} retry={retry} />;
  const divisions = (data?.catalogue?.divisions || []).filter((item) => (
    item.is_active && ['PLANNED', 'SELECTION_OPEN', 'ACTIVE'].includes(item.term?.status)
  ));
  const assignedByDivision = new Map((data?.assignments || []).map((item) => [item.class_division_id, item]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <HodHeader title="Faculty & registration approvals" description="Department-scoped faculty data and registration decisions use HOD-authorized database interfaces." />
      {error && <HodError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      <section className="card">
        <HodHeader title="Department faculty directory" description="The authorized directory RPC returns identity, employee number, designation and specialization." />
        {!data?.faculty?.length ? <HodEmpty>No faculty records are available in this department.</HodEmpty>
          : <div style={{ overflowX: 'auto', marginTop: '12px' }}>
            <table className="data-table">
              <thead><tr><th>Name</th><th>Employee number</th><th>Designation</th><th>Specialization</th></tr></thead>
              <tbody>{data.faculty.map((member) => (
                <tr key={member.user_id}><td>{member.full_name}</td><td>{member.employee_number || '—'}</td><td>{member.designation || '—'}</td><td>{member.specialization || '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>}
      </section>
      <section className="card">
        <HodHeader title="Assign class teachers" description="The RPC verifies the faculty member, division, department and eligible term." />
        {!divisions.length || !data?.faculty?.length ? <HodEmpty>Active divisions and approved department faculty are required to assign a class teacher.</HodEmpty>
          : <form onSubmit={assignTeacher} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginTop: '12px' }}>
            <label>Class division
              <select className="form-select" value={divisionId} onChange={(event) => setDivisionId(event.target.value)} required>
                <option value="">Select a division</option>
                {divisions.map((item) => <option key={item.id} value={item.id}>{divisionLabel(item)}</option>)}
              </select>
            </label>
            <label>Faculty
              <select className="form-select" value={facultyId} onChange={(event) => setFacultyId(event.target.value)} required>
                <option value="">Select faculty</option>
                {data.faculty.map((member) => <option key={member.user_id} value={member.user_id}>{member.full_name} · {member.employee_number || 'No employee number'}</option>)}
              </select>
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy === 'class-teacher'}>Assign class teacher</button>
          </form>}
        {!!data?.assignments?.length && <div style={{ overflowX: 'auto', marginTop: '14px' }}>
          <table className="data-table"><thead><tr><th>Division</th><th>Assigned faculty</th><th>Assigned</th></tr></thead>
            <tbody>{data.assignments.map((item) => {
              const member = data.faculty.find((faculty) => faculty.user_id === item.faculty_id);
              const division = divisions.find((candidate) => candidate.id === item.class_division_id);
              return <tr key={item.id}><td>{division ? divisionLabel(division) : item.class_division_id}</td><td>{member?.full_name || item.faculty_id}</td><td>{formatDate(item.assigned_at)}</td></tr>;
            })}</tbody>
          </table>
        </div>}
      </section>
      <section className="card">
        <HodHeader title="Pending registrations" description="Only requests returned by the authorized registration RPC for this HOD's department are listed." />
        {!data?.registrations?.length ? <HodEmpty>No pending registration requests.</HodEmpty>
          : data.registrations.map((request) => (
            <article key={request.request_id} style={{ borderBottom: '1px solid #e2e8f0', padding: '12px 0' }}>
              <strong>{request.full_name} · {request.requested_role}</strong>
              <p style={{ color: '#64748b', marginTop: '4px' }}>{request.email} · {request.roll_or_employee_number || 'Identifier not provided'}</p>
              <p style={{ color: '#64748b', fontSize: '13px' }}>
                {[request.program, request.division, request.admission_type].filter(Boolean).join(' · ') || 'No student-specific registration data'}
              </p>
              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-sm btn-primary" disabled={Boolean(busy)} onClick={() => review(request, 'APPROVED')}>Approve</button>
                <button type="button" className="btn btn-sm btn-secondary" disabled={Boolean(busy)} onClick={() => review(request, 'REJECTED')}>Reject</button>
              </div>
            </article>
          ))}
      </section>
    </div>
  );
}

function divisionLabel(division) {
  return `${division.program?.name || 'Program'} · Semester ${division.semester?.semester_number ?? '?'} · ${division.display_name} · ${division.term?.name || 'Term'}`;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}
