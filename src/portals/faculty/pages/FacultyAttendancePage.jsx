import React, { useEffect, useRef, useState } from 'react';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { ATTENDANCE_STATUSES } from '../../../lib/facultyCore';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';
import { createRosterRequestGuard, loadRosterSafely } from '../../../lib/rosterSecurity';

export function FacultyAttendancePage() {
  const { user } = useAuth();
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [records, setRecords] = useState({});
  const [sessionForm, setSessionForm] = useState({ sessionDate: '', startTime: '', endTime: '', topic: '' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const rosterGuard = useRef(createRosterRequestGuard());
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const terms = await api.getAcademicTerms();
    const selectedTermId = termId || terms.find((term) => term.status === 'ACTIVE')?.id || null;
    const allocations = await api.getMyFacultyAllocations(selectedTermId);
    const selectedOfferingId = allocations.some((item) => item.offering_id === offeringId)
      ? offeringId
      : allocations[0]?.offering_id || '';
    const sessions = selectedOfferingId ? await api.getAttendanceSessions([selectedOfferingId]) : [];
    const selectedSessionId = sessions.some((session) => session.id === sessionId)
      ? sessionId
      : sessions[0]?.id || '';
    const isCurrentRoster = rosterGuard.current.begin();
    const rosterResult = selectedOfferingId
      ? await loadRosterSafely((offeringId) => api.getOfferingStudents(offeringId), selectedOfferingId, 'offering')
      : { roster: [], rosterError: null };
    if (!isCurrentRoster()) return null;
    const [attendanceRecords, summary] = selectedOfferingId
      ? await Promise.all([
        selectedSessionId ? api.getAttendanceRecords(selectedSessionId) : [],
        api.getOfferingAttendance(selectedOfferingId),
      ])
      : [[], []];
    return { terms, selectedTermId, allocations, selectedOfferingId, sessions, selectedSessionId, ...rosterResult, attendanceRecords, summary };
  }, `faculty-attendance:${user?.id || ''}:${termId}:${offeringId}:${sessionId}`);

  useEffect(() => {
    if (!data) return;
    setRecords(Object.fromEntries(data.attendanceRecords.map((record) => [record.student_id, {
      status: record.status,
      remarks: record.remarks || '',
    }])));
  }, [data?.selectedSessionId, data?.attendanceRecords]);

  useEffect(() => {
    rosterGuard.current = createRosterRequestGuard();
    setRecords({});
  }, [offeringId, sessionId, user?.id]);

  const setRecord = (studentId, key, value) => setRecords((current) => ({
    ...current,
    [studentId]: { ...current[studentId], [key]: value },
  }));
  const selectedSession = data?.sessions?.find((session) => session.id === data.selectedSessionId);
  const canManageSession = selectedSession?.created_by === user?.id;

  const createSession = async (event) => {
    event.preventDefault();
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const id = await getFacultyApi().createAttendanceSession({
        ...sessionForm,
        offeringId: data.selectedOfferingId,
      });
      setSessionForm({ sessionDate: '', startTime: '', endTime: '', topic: '' });
      setSessionId(id);
      setActionMessage('Draft attendance session created.');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Attendance session was not created.');
    } finally {
      setBusy(false);
    }
  };

  const saveAttendance = async () => {
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const submitted = data.roster.map((student) => ({
        student_id: student.student_id,
        status: records[student.student_id]?.status || '',
        remarks: records[student.student_id]?.remarks || '',
      }));
      await getFacultyApi().markAttendance(data.selectedSessionId, data.roster, submitted);
      setActionMessage('Attendance entries saved. Unrecorded students were not marked absent.');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Attendance was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const finalize = async () => {
    if (!window.confirm('Finalize this attendance session? Finalization locks ordinary editing.')) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      await getFacultyApi().finalizeAttendance(data.selectedSessionId);
      setActionMessage('Attendance session finalized.');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Attendance session could not be finalized.');
    } finally {
      setBusy(false);
    }
  };

  const correct = async (record) => {
    const newStatus = window.prompt(`New status (${ATTENDANCE_STATUSES.join(', ')}):`, record.status)?.toUpperCase();
    if (!newStatus || !ATTENDANCE_STATUSES.includes(newStatus)) return;
    const reason = window.prompt('Reason for correcting finalized attendance:');
    if (!reason?.trim() || !window.confirm(`Change attendance to ${newStatus}?`)) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      await getFacultyApi().correctAttendance(record.id, newStatus, reason);
      setActionMessage('Attendance correction recorded.');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Attendance correction failed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading attendance sessions..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Attendance" description="Draft sessions support partial recording. Unmarked students are not automatically set absent.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => { setTermId(event.target.value); setOfferingId(''); setSessionId(''); }} aria-label="Academic term">
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={offeringId || data?.selectedOfferingId || ''} onChange={(event) => { setOfferingId(event.target.value); setSessionId(''); }} aria-label="Offering">
            {(data?.allocations || []).map((item) => <option key={item.offering_id} value={item.offering_id}>{item.subject_code} · {item.component_type} · {item.division}</option>)}
          </select>
          <select className="form-select" value={sessionId || data?.selectedSessionId || ''} onChange={(event) => setSessionId(event.target.value)} aria-label="Attendance session">
            {(data?.sessions || []).map((session) => <option key={session.id} value={session.id}>{session.session_date} · {session.topic || 'Session'} · {session.status}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {data?.rosterError && <div role="alert" className="alert alert-danger">{data.rosterError}</div>}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {actionMessage && <div role="status" className="alert alert-success">{actionMessage}</div>}
      {!data?.allocations?.length ? <FacultyEmpty>No active teaching allocations are available.</FacultyEmpty>
        : <>
          <form className="card" onSubmit={createSession} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
            <h3 style={{ gridColumn: '1 / -1' }}>Create draft session</h3>
            <label>Date<input className="form-input" type="date" required value={sessionForm.sessionDate} onChange={(event) => setSessionForm({ ...sessionForm, sessionDate: event.target.value })} /></label>
            <label>Start time<input className="form-input" type="time" required value={sessionForm.startTime} onChange={(event) => setSessionForm({ ...sessionForm, startTime: event.target.value })} /></label>
            <label>End time<input className="form-input" type="time" required value={sessionForm.endTime} onChange={(event) => setSessionForm({ ...sessionForm, endTime: event.target.value })} /></label>
            <label>Topic<input className="form-input" maxLength={500} value={sessionForm.topic} onChange={(event) => setSessionForm({ ...sessionForm, topic: event.target.value })} /></label>
            <button type="submit" className="btn btn-primary" disabled={busy || !data.selectedOfferingId}>Create session</button>
          </form>

          {data.sessions.length > 0 && selectedSession && (
            <section className="card">
              <FacultyHeader title={`${selectedSession.session_date} · ${selectedSession.topic || 'Attendance session'}`} description={`${selectedSession.start_time}–${selectedSession.end_time} · ${selectedSession.status}`} />
              {!data.roster.length ? <FacultyEmpty>No eligible students are enrolled in this offering.</FacultyEmpty>
                : <div style={{ overflowX: 'auto', marginTop: '12px' }}>
                  <table className="data-table">
                    <thead><tr><th>Roll</th><th>Student</th><th>Status</th><th>Remarks</th><th>Record ID</th></tr></thead>
                    <tbody>{data.roster.map((student) => {
                      const saved = data.attendanceRecords.find((record) => record.student_id === student.student_id);
                      return <tr key={student.enrollment_id}>
                        <td>{student.roll_number}</td><td>{student.full_name}</td>
                        <td>                        {selectedSession.status === 'DRAFT' && canManageSession ? <select className="form-select" value={records[student.student_id]?.status || ''} onChange={(event) => setRecord(student.student_id, 'status', event.target.value)}><option value="">Unrecorded</option>{ATTENDANCE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select> : saved?.status || 'Unrecorded'}</td>
                          <td>{selectedSession.status === 'DRAFT' && canManageSession ? <input className="form-input" value={records[student.student_id]?.remarks || ''} onChange={(event) => setRecord(student.student_id, 'remarks', event.target.value)} /> : saved?.remarks || '—'}</td>
                          <td>{saved?.id && selectedSession.status === 'FINALIZED' && canManageSession ? <button className="btn btn-sm btn-secondary" type="button" disabled={busy} onClick={() => correct(saved)}>Correct</button> : '—'}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                  {selectedSession.status === 'DRAFT' && canManageSession && (
                    <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                      <button type="button" className="btn btn-secondary" disabled={busy || Boolean(data.rosterError) || !data.roster.length} onClick={saveAttendance}>Save draft attendance</button>
                      <button type="button" className="btn btn-primary" disabled={busy || Boolean(data.rosterError) || !data.roster.length || !data.attendanceRecords.length} onClick={finalize}>Finalize session</button>
                    </div>
                  )}
                  {selectedSession.status === 'DRAFT' && !canManageSession && <p style={{ color: '#64748b' }}>This draft is managed by another faculty owner.</p>}
                </div>}
            </section>
          )}
          {data.sessions.length === 0 && <FacultyEmpty>No attendance sessions have been created for this offering.</FacultyEmpty>}
          <section className="card">
            <FacultyHeader title="Finalized offering summary" description="Summary is supplied by the authorized attendance RPC." />
            {!data.summary.length ? <FacultyEmpty>No finalized attendance summary is available.</FacultyEmpty>
              : data.summary.map((row) => <p key={row.student_id} style={{ marginTop: '8px' }}>
                {row.student_name} ({row.roll_number}) · {row.present_sessions} present · {row.absent_sessions} absent · {row.late_sessions} late · {row.excused_sessions} excused · {row.attendance_percentage ?? '—'}%
              </p>)}
          </section>
        </>}
    </div>
  );
}
