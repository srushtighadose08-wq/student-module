import React, { useEffect, useRef, useState } from 'react';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { EXAM_STATUSES, EXAM_TYPES } from '../../../lib/facultyCore';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';
import { createRosterRequestGuard, loadRosterSafely } from '../../../lib/rosterSecurity';

const blankExam = {
  title: '',
  examType: 'UNIT_TEST',
  examDate: '',
  startTime: '',
  endTime: '',
  maximumMarks: '',
  passingMarks: '',
  venue: '',
  description: '',
};

export function FacultyExaminationsPage() {
  const { user } = useAuth();
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [examinationId, setExaminationId] = useState('');
  const [form, setForm] = useState(blankExam);
  const [marks, setMarks] = useState({});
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
    const examinations = selectedOfferingId ? await api.getExaminations([selectedOfferingId]) : [];
    const selectedExaminationId = examinations.some((exam) => exam.id === examinationId)
      ? examinationId
      : examinations[0]?.id || '';
    const exam = examinations.find((item) => item.id === selectedExaminationId);
    const canManageExam = exam?.created_by === user?.id;
    const isCurrentRoster = rosterGuard.current.begin();
    const rosterResult = selectedOfferingId && exam
      ? await loadRosterSafely((offeringId) => api.getOfferingStudents(offeringId), selectedOfferingId, 'offering')
      : { roster: [], rosterError: null };
    if (!isCurrentRoster()) return null;
    const existingMarks = exam && canManageExam
      ? await api.getExaminationMarks(selectedExaminationId)
      : [];
    return { terms, selectedTermId, allocations, selectedOfferingId, examinations, selectedExaminationId, exam, canManageExam, ...rosterResult, existingMarks };
  }, `faculty-examinations:${user?.id || ''}:${termId}:${offeringId}:${examinationId}`);

  useEffect(() => {
    if (!data) return;
    setMarks(Object.fromEntries(data.existingMarks.map((row) => [row.student_id, {
      marks_obtained: row.is_absent ? '' : row.marks_obtained ?? '',
      is_absent: row.is_absent,
      remarks: row.remarks || '',
    }])));
  }, [data?.selectedExaminationId, data?.existingMarks]);

  useEffect(() => {
    rosterGuard.current = createRosterRequestGuard();
    setMarks({});
  }, [offeringId, examinationId, user?.id]);

  const updateMarks = (studentId, key, value) => setMarks((current) => ({
    ...current,
    [studentId]: { ...current[studentId], [key]: value },
  }));
  const selectedExam = data?.exam;

  const create = async (event) => {
    event.preventDefault();
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const id = await getFacultyApi().createExamination({
        ...form,
        offeringId: data.selectedOfferingId,
        maximumMarks: Number(form.maximumMarks),
        passingMarks: Number(form.passingMarks),
      });
      setForm(blankExam);
      setExaminationId(id);
      setActionMessage('Draft examination created.');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Examination was not created.');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (status) => {
    if (['PUBLISHED', 'CANCELLED'].includes(status)
      && !window.confirm(`${status === 'PUBLISHED' ? 'Publish results for' : 'Cancel'} this examination?`)) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      await getFacultyApi().setExaminationStatus(selectedExam.id, status);
      setActionMessage(`Examination status changed to ${status}.`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Examination status could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  const saveMarks = async () => {
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const rows = data.roster.map((student) => ({
        student_id: student.student_id,
        marks_obtained: marks[student.student_id]?.marks_obtained ?? '',
        is_absent: marks[student.student_id]?.is_absent === true,
        remarks: marks[student.student_id]?.remarks || '',
      }));
      const result = await getFacultyApi().enterExaminationMarks(selectedExam, data.roster, rows);
      setActionMessage(`Saved marks for ${result.records_saved} student record(s).`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Examination marks were not saved.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading examinations..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Examinations and marks" description="Marks are entered only for completed examinations; publishing and final authorization remain server-enforced.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => { setTermId(event.target.value); setOfferingId(''); setExaminationId(''); }} aria-label="Academic term">
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={offeringId || data?.selectedOfferingId || ''} onChange={(event) => { setOfferingId(event.target.value); setExaminationId(''); }} aria-label="Offering">
            {(data?.allocations || []).map((item) => <option key={item.offering_id} value={item.offering_id}>{item.subject_code} · {item.component_type} · {item.division}</option>)}
          </select>
          <select className="form-select" value={examinationId || data?.selectedExaminationId || ''} onChange={(event) => setExaminationId(event.target.value)} aria-label="Examination">
            {(data?.examinations || []).map((exam) => <option key={exam.id} value={exam.id}>{exam.title} · {exam.exam_type} · {exam.status}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {data?.rosterError && <div role="alert" className="alert alert-danger">{data.rosterError}</div>}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {actionMessage && <div role="status" className="alert alert-success">{actionMessage}</div>}
      {!data?.allocations?.length ? <FacultyEmpty>No active teaching allocations are available.</FacultyEmpty>
        : <>
          <form className="card" onSubmit={create} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
            <h3 style={{ gridColumn: '1 / -1' }}>Create examination</h3>
            <label>Title<input className="form-input" required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
            <label>Type<select className="form-select" value={form.examType} onChange={(event) => setForm({ ...form, examType: event.target.value })}>{EXAM_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
            <label>Date<input className="form-input" type="date" required value={form.examDate} onChange={(event) => setForm({ ...form, examDate: event.target.value })} /></label>
            <label>Start time<input className="form-input" type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></label>
            <label>End time<input className="form-input" type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} /></label>
            <label>Maximum marks<input className="form-input" type="number" min="0.01" step="0.01" required value={form.maximumMarks} onChange={(event) => setForm({ ...form, maximumMarks: event.target.value })} /></label>
            <label>Passing marks<input className="form-input" type="number" min="0" step="0.01" required value={form.passingMarks} onChange={(event) => setForm({ ...form, passingMarks: event.target.value })} /></label>
            <label>Venue<input className="form-input" value={form.venue} onChange={(event) => setForm({ ...form, venue: event.target.value })} /></label>
            <label>Description<textarea className="form-textarea" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
            <button type="submit" className="btn btn-primary" disabled={busy}>Create draft examination</button>
          </form>

          {data.examinations.length > 0 && selectedExam && (
            <section className="card">
              <FacultyHeader title={selectedExam.title} description={`${selectedExam.exam_type} · ${selectedExam.exam_date} · ${selectedExam.maximum_marks} marks · ${selectedExam.status}`} />
              {data.canManageExam && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' }}>
                {EXAM_STATUSES.filter((status) => status !== selectedExam.status).map((status) => <button key={status} className="btn btn-sm btn-secondary" type="button" disabled={busy} onClick={() => changeStatus(status)}>{status}</button>)}
              </div>}
              {data.canManageExam && selectedExam.status === 'COMPLETED' && (
                <div style={{ overflowX: 'auto' }}>
                  {!data.roster.length ? <FacultyEmpty>No eligible students in this offering.</FacultyEmpty>
                    : <>
                      <table className="data-table"><thead><tr><th>Roll</th><th>Student</th><th>Marks / absent</th><th>Remarks</th><th>Stored result</th></tr></thead>
                        <tbody>{data.roster.map((student) => {
                          const existing = data.existingMarks.find((mark) => mark.student_id === student.student_id);
                          return <tr key={student.enrollment_id}>
                            <td>{student.roll_number}</td><td>{student.full_name}</td>
                            <td>
                              <label><input type="checkbox" checked={marks[student.student_id]?.is_absent || false} onChange={(event) => {
                                updateMarks(student.student_id, 'is_absent', event.target.checked);
                                if (event.target.checked) updateMarks(student.student_id, 'marks_obtained', '');
                              }} /> Absent</label>
                              {!marks[student.student_id]?.is_absent && <input className="form-input" type="number" min="0" max={selectedExam.maximum_marks} step="0.01" value={marks[student.student_id]?.marks_obtained ?? ''} onChange={(event) => updateMarks(student.student_id, 'marks_obtained', event.target.value)} />}
                            </td>
                            <td><input className="form-input" value={marks[student.student_id]?.remarks || ''} onChange={(event) => updateMarks(student.student_id, 'remarks', event.target.value)} /></td>
                            <td>{existing ? existing.result : 'Not entered'}</td>
                          </tr>;
                        })}</tbody>
                      </table>
                      <button type="button" className="btn btn-primary" disabled={busy || Boolean(data.rosterError) || !data.roster.length} onClick={saveMarks}>Save entered marks</button>
                    </>}
                </div>
              )}
              {!data.canManageExam && <p style={{ color: '#64748b' }}>Management and marks are restricted to the examination owner by the database contract.</p>}
              {data.canManageExam && selectedExam.status !== 'COMPLETED' && <p style={{ color: '#64748b' }}>Mark entry is enabled only after the backend marks the exam COMPLETED.</p>}
            </section>
          )}
          {!data.examinations.length && <FacultyEmpty>No examinations have been created for this offering.</FacultyEmpty>}
        </>}
    </div>
  );
}
