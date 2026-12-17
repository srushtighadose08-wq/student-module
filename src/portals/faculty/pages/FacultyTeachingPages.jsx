import React, { useState } from 'react';
import { getFacultyApi } from '../../../api/faculty';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';
import { loadRosterSafely } from '../../../lib/rosterSecurity';

export function FacultyAllocationsPage() {
  const [termId, setTermId] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const allocations = await api.getMyFacultyAllocationHistory();
    const terms = [...new Map(allocations.map((item) => [
      item.academic_term_id,
      { id: item.academic_term_id, name: item.academic_term },
    ])).values()];
    const selectedTermId = termId || '';
    const visibleAllocations = selectedTermId
      ? allocations.filter((item) => item.academic_term_id === selectedTermId)
      : allocations;
    return { terms, selectedTermId, allocations: visibleAllocations };
  }, `faculty-allocations:${termId}`);

  if (loading && !data) return <FacultyLoading label="Loading teaching allocations..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Teaching allocations" description="Allocation history is read-only. Only rows marked teachable by the database are available to teaching workflows.">
        <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => setTermId(event.target.value)} aria-label="Academic term">
          <option value="">All terms</option>
          {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
        </select>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {!data?.allocations?.length ? <FacultyEmpty>No teaching allocations are available for this selection.</FacultyEmpty>
        : data.allocations.map((item) => (
          <article className="card" key={item.allocation_id}>
            <h3>{item.subject_code} · {item.subject_name}</h3>
            <p style={{ color: '#64748b', marginTop: '6px' }}>{item.component_type} · {item.department} · {item.program}, semester {item.semester} · {item.division}</p>
            <p style={{ color: '#64748b', fontSize: '13px' }}>Term: {item.academic_term} · Status: {item.status} · Allocated: {formatDate(item.allocated_at)} · {item.can_teach ? 'Current teaching access' : 'Historical / read-only'}</p>
            {item.locked_at && <p style={{ color: '#64748b', fontSize: '13px' }}>Locked: {formatDate(item.locked_at)}</p>}
            {item.ended_at && <p style={{ color: '#64748b', fontSize: '13px' }}>Ended: {formatDate(item.ended_at)}</p>}
            {item.revocation_reason && <p>{item.revocation_reason}</p>}
          </article>
        ))}
    </div>
  );
}

export function FacultySubjectsPage() {
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const terms = await api.getAcademicTerms();
    const selectedTermId = termId || terms.find((term) => term.status === 'ACTIVE')?.id || null;
    const allocations = await api.getMyFacultyAllocations(selectedTermId);
    const selectedOfferingId = offeringId || allocations[0]?.offering_id || '';
    const rosterResult = selectedOfferingId
      ? await loadRosterSafely((offeringId) => api.getOfferingStudents(offeringId), selectedOfferingId, 'offering')
      : { roster: [], rosterError: null };
    return { terms, selectedTermId, allocations, selectedOfferingId, ...rosterResult };
  }, `faculty-subjects:${termId}:${offeringId}`);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Subjects and offering rosters" description="Rosters are offering-specific and returned only when the backend authorizes the teaching allocation.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => { setTermId(event.target.value); setOfferingId(''); }} aria-label="Academic term">
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={offeringId || data?.selectedOfferingId || ''} onChange={(event) => setOfferingId(event.target.value)} aria-label="Teaching offering">
            {(data?.allocations || []).map((item) => <option key={item.offering_id} value={item.offering_id}>{item.subject_code} · {item.component_type} · {item.division}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {loading && !data ? <FacultyLoading /> : error ? <FacultyError error={error} retry={retry} />
        : !data?.allocations?.length ? <FacultyEmpty>No active teaching allocations are available.</FacultyEmpty>
          : data.rosterError ? <div role="alert" className="alert alert-danger">{data.rosterError}</div>
          : !data.roster.length ? <FacultyEmpty>No eligible students are enrolled in this offering.</FacultyEmpty>
            : <section className="card">
              <FacultyHeader title={`Roster · ${data.roster.length} students`} description="Active and completed enrollment records returned by get_offering_students." />
              <div style={{ overflowX: 'auto', marginTop: '12px' }}>
                <table className="data-table">
                  <thead><tr><th>Roll number</th><th>Student</th><th>PRN</th><th>Admission</th><th>Enrollment</th></tr></thead>
                  <tbody>{data.roster.map((student) => (
                    <tr key={student.enrollment_id}><td>{student.roll_number}</td><td>{student.full_name}</td><td>{student.prn || '—'}</td><td>{student.admission_type || '—'}</td><td>{student.status}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </section>}
    </div>
  );
}

export function FacultyClassTeacherPage() {
  const [divisionId, setDivisionId] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const [assignments, pending] = await Promise.all([api.getClassTeacherAssignments(), api.getPendingRegistrations()]);
    const selectedDivisionId = divisionId || assignments[0]?.class_division_id || '';
    const rosterResult = selectedDivisionId
      ? await loadRosterSafely((divisionId) => api.getDivisionStudents(divisionId), selectedDivisionId, 'division')
      : { roster: [], rosterError: null };
    const selectedAssignments = assignments.filter((item) => item.class_division_id === selectedDivisionId);
    const assignedDivisionIds = new Set(assignments.map((item) => item.class_division_id));
    const requests = pending.filter((request) => (
      request.requested_role === 'STUDENT' && assignedDivisionIds.has(request.class_division_id)
    ));
    return { assignments, selectedDivisionId, selectedAssignments, ...rosterResult, requests };
  }, `faculty-class-teacher:${divisionId}`);

  const review = async (request, decision) => {
    const reason = decision === 'REJECTED' ? window.prompt('Enter a rejection reason:') : '';
    if (decision === 'REJECTED' && !reason?.trim()) return;
    if (!window.confirm(`${decision === 'APPROVED' ? 'Approve' : 'Reject'} this registration?`)) return;
    setBusy(request.request_id);
    setActionError('');
    try {
      await getFacultyApi().reviewRegistration(request.request_id, decision, reason || '');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The registration review failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading class teacher responsibilities..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Class teacher responsibilities" description="Only active class-teacher assignments and requests for assigned divisions are shown.">
        <select className="form-select" value={divisionId || data?.selectedDivisionId || ''} onChange={(event) => setDivisionId(event.target.value)} aria-label="Assigned division">
          {(data?.assignments || []).map((item) => <option key={item.id} value={item.class_division_id}>{item.division?.program} · Semester {item.division?.semester} · {item.division?.display_name} · {item.division?.academic_year} {item.division?.academic_term}</option>)}
        </select>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {!data?.assignments?.length ? <FacultyEmpty>No class teacher responsibilities are assigned to your account.</FacultyEmpty>
        : <section className="card">
          <FacultyHeader title="Eligible student roster" description="Roster access is authorized by get_division_students." />
          {data.rosterError ? <div role="alert" className="alert alert-danger">{data.rosterError}</div>
          : !data.roster.length ? <FacultyEmpty>No active or completed enrollments in this division.</FacultyEmpty>
            : <div style={{ overflowX: 'auto', marginTop: '12px' }}>
              <table className="data-table"><thead><tr><th>Roll number</th><th>Student</th><th>PRN</th><th>Admission type</th><th>Status</th></tr></thead>
                <tbody>{data.roster.map((student) => <tr key={student.enrollment_id}><td>{student.roll_number}</td><td>{student.full_name}</td><td>{student.prn || '—'}</td><td>{student.admission_type || '—'}</td><td>{student.status}</td></tr>)}</tbody>
              </table>
            </div>}
        </section>}
      <section className="card">
        <FacultyHeader title="Pending student registration requests" description="Faculty registrations remain HOD-only; the server enforces class teacher assignment and review scope." />
        {!data?.requests?.length ? <FacultyEmpty>No student registration requests are pending in your assigned divisions.</FacultyEmpty>
          : data.requests.map((request) => (
            <article key={request.request_id} style={{ borderBottom: '1px solid #e2e8f0', padding: '12px 0' }}>
              <strong>{request.full_name}</strong>
              <p style={{ color: '#64748b' }}>{request.email} · {request.roll_or_employee_number} · {request.program} · {request.division}</p>
              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button className="btn btn-sm btn-primary" type="button" disabled={busy === request.request_id} onClick={() => review(request, 'APPROVED')}>Approve</button>
                <button className="btn btn-sm btn-secondary" type="button" disabled={busy === request.request_id} onClick={() => review(request, 'REJECTED')}>Reject</button>
              </div>
            </article>
          ))}
      </section>
    </div>
  );
}

export function FacultyCurriculumPage() {
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const terms = await api.getAcademicTerms();
    const selectedTermId = termId || terms.find((term) => term.status === 'ACTIVE')?.id || null;
    const allocations = await api.getMyFacultyAllocations(selectedTermId);
    const selected = allocations.find((allocation) => allocation.offering_id === offeringId) || allocations[0];
    const curriculum = selected ? await api.getCurriculum(selected.subject_id) : [];
    return { terms, selectedTermId, allocations, selected, curriculum };
  }, `faculty-curriculum:${termId}:${offeringId}`);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Curriculum and syllabus" description="Published curriculum is modeled at subject level in the database, not by component.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => { setTermId(event.target.value); setOfferingId(''); }} aria-label="Academic term">
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={offeringId || data?.selected?.offering_id || ''} onChange={(event) => setOfferingId(event.target.value)} aria-label="Subject">
            {(data?.allocations || []).map((item) => <option key={item.offering_id} value={item.offering_id}>{item.subject_code} · {item.subject_name} · {item.component_type}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {loading && !data ? <FacultyLoading /> : error ? <FacultyError error={error} retry={retry} />
        : !data?.selected ? <FacultyEmpty>No active subject allocations are available.</FacultyEmpty>
          : !data.curriculum.length ? <FacultyEmpty>No published curriculum is available for this subject.</FacultyEmpty>
            : data.curriculum.map((unit) => (
              <section className="card" key={unit.id}>
                <h3>Unit {unit.unit_number}: {unit.title}</h3>
                {unit.description && <p>{unit.description}</p>}
                {unit.estimated_hours !== null && <small>{unit.estimated_hours} estimated hours</small>}
                {!unit.topics.length ? <p style={{ color: '#64748b', marginTop: '8px' }}>No published topics.</p>
                  : <ol style={{ marginTop: '10px' }}>{unit.topics.map((topic) => <li key={topic.id}><strong>{topic.topic_number}. {topic.title}</strong>{topic.description && <p>{topic.description}</p>}</li>)}</ol>}
              </section>
            ))}
    </div>
  );
}
