import React, { useState } from 'react';
import { getHodApi } from '../../../api/hod';
import { useAuth } from '../../../context/AuthContext';
import { useHodRequest } from '../useHodRequest';
import { HodEmpty, HodError, HodHeader, HodLoading } from './HodPageStates';
import { loadRosterSafely } from '../../../lib/rosterSecurity';

export function HodStudentsPage() {
  const { account } = useAuth();
  const [divisionId, setDivisionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [selectedEnrollments, setSelectedEnrollments] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [targetDivisionId, setTargetDivisionId] = useState('');
  const [newRollNumber, setNewRollNumber] = useState('');
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [resultMessage, setResultMessage] = useState('');
  const { data, error, loading, retry } = useHodRequest(async () => {
    const api = getHodApi();
    const [catalogue, subjects] = await Promise.all([
      api.getAcademicCatalogue(account?.department_id),
      api.getDepartmentSubjects(),
    ]);
    const activeDivisions = catalogue.divisions.filter((division) => division.is_active);
    const selectedDivisionId = divisionId || activeDivisions[0]?.id || '';
    const selectedDivision = catalogue.divisions.find((division) => division.id === selectedDivisionId) || null;
    const [rosterResult, electiveAllocations] = selectedDivision
      ? await Promise.all([
        loadRosterSafely((divisionId) => api.getDivisionStudents(divisionId), selectedDivision.id, 'division'),
        api.getDivisionElectiveAllocations(selectedDivision.id),
      ])
      : [{ roster: [], rosterError: null }, []];
    return { catalogue, subjects, selectedDivision, selectedDivisionId, students: rosterResult.roster, rosterError: rosterResult.rosterError, electiveAllocations };
  }, `hod-students:${account?.department_id}:${divisionId}`);

  const runAction = async (label, operation) => {
    setBusy(label);
    setActionError('');
    setResultMessage('');
    try {
      const result = await operation(getHodApi());
      setResultMessage(JSON.stringify(result));
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The student operation failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <HodLoading label="Loading department student records..." />;
  if (error && !data) return <HodError error={error} retry={retry} />;

  const catalogue = data?.catalogue;
  const division = data?.selectedDivision;
  const students = data?.students || [];
  const rosterError = data?.rosterError || null;
  const activeStudents = students.filter((student) => student.status === 'ACTIVE');
  const electives = (data?.subjects || []).filter((subject) => (
    subject.is_elective && division && subject.program_semester_id === division.program_semester_id && subject.is_active
  ));
  const allocationSet = new Set((data?.electiveAllocations || []).map((item) => `${item.enrollment_id}:${item.subject_id}`));
  const nextSemester = (catalogue?.semesters || []).find((semester) => (
    semester.program_id === division?.semester?.program_id
      && semester.semester_number === Number(division?.semester?.semester_number) + 1
  ));
  const targetDivisions = (catalogue?.divisions || []).filter((candidate) => (
    candidate.is_active
      && candidate.program_semester_id === nextSemester?.id
      && ['PLANNED', 'SELECTION_OPEN', 'ACTIVE'].includes(candidate.term?.status)
      && candidate.term?.start_date > division?.term?.end_date
  ));
  const promotionSourceEligible = ['COMPLETED', 'ARCHIVED'].includes(division?.term?.status);
  const selectedSubject = electives.find((subject) => subject.subject_id === subjectId);
  const selectedStudent = activeStudents.find((student) => student.student_id === selectedStudentId);

  const toggleEnrollment = (enrollmentId) => setSelectedEnrollments((previous) => (
    previous.includes(enrollmentId)
      ? previous.filter((id) => id !== enrollmentId)
      : [...previous, enrollmentId]
  ));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <HodHeader title="Student rosters, electives & promotions" description="Division rosters and every mutation are checked by the corresponding department-scoped RPC." >
        <select className="form-select" value={divisionId || data?.selectedDivisionId || ''} onChange={(event) => {
          setDivisionId(event.target.value);
          setSelectedEnrollments([]);
          setSelectedStudentId('');
          setTargetDivisionId('');
        }} aria-label="Class division">
          <option value="">Select a division</option>
          {(catalogue?.divisions || []).filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{divisionLabel(item)}</option>)}
        </select>
      </HodHeader>
      {error && <HodError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {resultMessage && <div role="status" className="card"><strong>Database response</strong><pre style={{ whiteSpace: 'pre-wrap', marginTop: '8px' }}>{resultMessage}</pre></div>}
      {!division && <HodEmpty>No active class divisions are configured for this department.</HodEmpty>}
      {division && <section className="card">
        <HodHeader title={`${division.display_name} roster`} description="Roster returned by get_division_students; student profiles are not queried directly." />
        {rosterError ? <div role="alert" className="alert alert-danger">{rosterError}</div>
        : !students.length ? <HodEmpty>No eligible active or completed enrollments in this division.</HodEmpty>
          : <div style={{ overflowX: 'auto', marginTop: '10px' }}>
            <table className="data-table">
              <thead><tr><th>Elective selection</th><th>Roll number</th><th>Student</th><th>PRN</th><th>Admission type</th><th>Enrollment status</th></tr></thead>
              <tbody>{students.map((student) => {
                const hasElective = selectedSubject && allocationSet.has(`${student.enrollment_id}:${selectedSubject.subject_id}`);
                return <tr key={student.enrollment_id}>
                  <td><input type="checkbox" aria-label={`Select ${student.full_name} for elective allocation`} disabled={student.status !== 'ACTIVE' || Boolean(hasElective)} checked={selectedEnrollments.includes(student.enrollment_id)} onChange={() => toggleEnrollment(student.enrollment_id)} /></td>
                  <td>{student.roll_number || '—'}</td><td>{student.full_name}</td><td>{student.prn || '—'}</td><td>{student.admission_type || '—'}</td><td>{student.status}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
      </section>}
      {division && <section className="card">
        <HodHeader title="Allocate elective" description="The RPC validates student eligibility, subject-semester match and existing allocation constraints." />
        {!electives.length ? <HodEmpty>No active electives are configured for this program semester.</HodEmpty>
          : <>
            <label>Elective subject
              <select className="form-select" value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setSelectedEnrollments([]); }}>
                <option value="">Select an elective</option>
                {electives.map((subject) => <option key={subject.subject_id} value={subject.subject_id}>{subject.subject_code} · {subject.subject_name}</option>)}
              </select>
            </label>
            <p style={{ color: '#64748b', marginTop: '8px' }}>Select active enrollments in the roster, then allocate the selected elective in one authorized bulk operation.</p>
            <button type="button" className="btn btn-primary" disabled={!selectedSubject || !selectedEnrollments.length || Boolean(busy)} onClick={() => runAction('electives', (api) => api.bulkAssignStudentElective(selectedEnrollments, selectedSubject.subject_id))}>
              Allocate to {selectedEnrollments.length} selected student(s)
            </button>
          </>}
        {!!data?.electiveAllocations?.length && <div style={{ marginTop: '12px' }}>
          <strong>Current division elective allocations</strong>
          <ul>{data.electiveAllocations.map((item) => <li key={item.allocation_id}>{item.student_name} · {item.roll_number} · {item.subject_code} · {item.subject_name}</li>)}</ul>
        </div>}
      </section>}
      {division && <section className="card">
        <HodHeader title="Promote students" description="The backend requires an eligible next-semester division in a later academic term; it finalizes the source enrollment." />
        {!promotionSourceEligible ? <HodEmpty>Promotion is available only after the source academic term is COMPLETED or ARCHIVED.</HodEmpty>
          : !targetDivisions.length ? <HodEmpty>No active next-semester division in a PLANNED, SELECTION_OPEN or ACTIVE later term is configured.</HodEmpty>
          : <>
            <label>Target division
              <select className="form-select" value={targetDivisionId} onChange={(event) => setTargetDivisionId(event.target.value)}>
                <option value="">Select target division</option>
                {targetDivisions.map((target) => <option key={target.id} value={target.id}>{divisionLabel(target)}</option>)}
              </select>
            </label>
            <button type="button" className="btn btn-secondary" style={{ marginTop: '10px' }} disabled={!targetDivisionId || !activeStudents.length || Boolean(busy)} onClick={() => {
              if (!window.confirm(`Promote all ${activeStudents.length} active students from ${division.display_name}?`)) return;
              runAction('bulk-promotion', (api) => api.bulkPromoteStudents(division.id, targetDivisionId));
            }}>Promote all active students ({activeStudents.length})</button>
            {!activeStudents.length ? <HodEmpty>No active students are available for promotion.</HodEmpty>
              : <form onSubmit={(event) => {
                event.preventDefault();
                if (!selectedStudent || !targetDivisionId) return;
                if (!window.confirm(`Promote ${selectedStudent.full_name} to the selected division?`)) return;
                runAction('single-promotion', (api) => api.promoteStudent(selectedStudent.student_id, targetDivisionId, newRollNumber));
              }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px', marginTop: '12px', alignItems: 'end' }}>
                <label>Student
                  <select className="form-select" value={selectedStudentId} onChange={(event) => setSelectedStudentId(event.target.value)}>
                    <option value="">Select an active student</option>
                    {activeStudents.map((student) => <option key={student.student_id} value={student.student_id}>{student.roll_number} · {student.full_name}</option>)}
                  </select>
                </label>
                <label>New roll number (optional)<input className="form-input" maxLength={100} value={newRollNumber} onChange={(event) => setNewRollNumber(event.target.value)} /></label>
                <button type="submit" className="btn btn-primary" disabled={!selectedStudentId || !targetDivisionId || Boolean(busy)}>Promote selected student</button>
              </form>}
          </>}
      </section>}
    </div>
  );
}

function divisionLabel(division) {
  return `${division.program?.name || 'Program'} · Semester ${division.semester?.semester_number ?? '?'} · ${division.display_name} · ${division.term?.name || 'Term'}`;
}
