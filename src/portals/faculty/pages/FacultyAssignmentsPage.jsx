import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { ASSIGNMENT_TYPES } from '../../../lib/facultyCore';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';

const emptyAssignment = {
  title: '',
  description: '',
  instructions: '',
  assignmentType: 'ASSIGNMENT',
  maximumMarks: '',
  availableFrom: '',
  dueAt: '',
  allowLateSubmission: false,
  lateSubmissionUntil: '',
  allowResubmission: false,
  maximumAttempts: 1,
  file: null,
};

export function FacultyAssignmentsPage() {
  const { user } = useAuth();
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [form, setForm] = useState(emptyAssignment);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const terms = await api.getAcademicTerms();
    const selectedTermId = termId || terms.find((term) => term.status === 'ACTIVE')?.id || null;
    const allocations = await api.getMyFacultyAllocations(selectedTermId);
    const selectedOfferingId = allocations.some((item) => item.offering_id === offeringId)
      ? offeringId
      : allocations[0]?.offering_id || '';
    const assignments = selectedOfferingId ? await api.getAssignments([selectedOfferingId]) : [];
    return { terms, selectedTermId, allocations, selectedOfferingId, assignments };
  }, `faculty-assignments:${termId}:${offeringId}`);

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const create = async (event) => {
    event.preventDefault();
    if (!data?.selectedOfferingId) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const assignmentId = await getFacultyApi().createAssignment({
        ...form,
        offeringId: data.selectedOfferingId,
        maximumMarks: Number(form.maximumMarks),
        maximumAttempts: Number(form.maximumAttempts),
      });
      setForm(emptyAssignment);
      setActionMessage(`Draft assignment created (${assignmentId}).`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The assignment was not created.');
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (assignment, status) => {
    if (status === 'PUBLISHED' && !window.confirm('Publish this assignment to eligible students?')) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      await getFacultyApi().setAssignmentStatus(assignment.id, status);
      setActionMessage(`Assignment status changed to ${status}.`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Assignment status could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading assignments..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;
  const selectedOffering = data?.allocations?.find((item) => item.offering_id === data.selectedOfferingId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Assignments" description="Create drafts, attach private files, and publish or archive using authorized RPCs. Assignment editing and deletion are not present in the contract.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => { setTermId(event.target.value); setOfferingId(''); }} aria-label="Academic term">
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={offeringId || data?.selectedOfferingId || ''} onChange={(event) => setOfferingId(event.target.value)} aria-label="Teaching offering">
            {(data?.allocations || []).map((item) => <option key={item.offering_id} value={item.offering_id}>{item.subject_code} · {item.component_type} · {item.division}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {actionMessage && <div role="status" className="alert alert-success">{actionMessage}</div>}
      {!data?.allocations?.length ? <FacultyEmpty>No active teaching allocations are available.</FacultyEmpty>
        : <>
          <form className="card" onSubmit={create} style={{ display: 'grid', gap: '10px' }}>
            <h3>Create assignment · {selectedOffering?.subject_code} {selectedOffering?.component_type}</h3>
            <label>Title<input className="form-input" required maxLength={500} value={form.title} onChange={(event) => setField('title', event.target.value)} /></label>
            <label>Type<select className="form-select" value={form.assignmentType} onChange={(event) => setField('assignmentType', event.target.value)}>{ASSIGNMENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
            <label>Description<textarea className="form-textarea" value={form.description} onChange={(event) => setField('description', event.target.value)} /></label>
            <label>Instructions<textarea className="form-textarea" value={form.instructions} onChange={(event) => setField('instructions', event.target.value)} /></label>
            <label>Maximum marks<input className="form-input" type="number" min="0.01" step="0.01" required value={form.maximumMarks} onChange={(event) => setField('maximumMarks', event.target.value)} /></label>
            <label>Available from<input className="form-input" type="datetime-local" required value={form.availableFrom} onChange={(event) => setField('availableFrom', event.target.value)} /></label>
            <label>Due date<input className="form-input" type="datetime-local" required value={form.dueAt} onChange={(event) => setField('dueAt', event.target.value)} /></label>
            <label><input type="checkbox" checked={form.allowLateSubmission} onChange={(event) => setField('allowLateSubmission', event.target.checked)} /> Allow late submissions</label>
            {form.allowLateSubmission && <label>Late submission deadline<input className="form-input" type="datetime-local" required value={form.lateSubmissionUntil} onChange={(event) => setField('lateSubmissionUntil', event.target.value)} /></label>}
            <label><input type="checkbox" checked={form.allowResubmission} onChange={(event) => setField('allowResubmission', event.target.checked)} /> Allow resubmission</label>
            {form.allowResubmission && <label>Maximum attempts<input className="form-input" type="number" min="1" step="1" required value={form.maximumAttempts} onChange={(event) => setField('maximumAttempts', event.target.value)} /></label>}
            <label>Private attachment (optional)<input className="form-input" type="file" onChange={(event) => setField('file', event.target.files?.[0] || null)} /></label>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create draft assignment'}</button>
          </form>

          <section className="card">
            <FacultyHeader title="Assignments for this offering" />
            {!data.assignments.length ? <FacultyEmpty>No assignments are available for this offering.</FacultyEmpty>
              : <div style={{ display: 'grid', gap: '10px', marginTop: '12px' }}>
                {data.assignments.map((assignment) => (
                  <article key={assignment.id} style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
                    <strong>{assignment.title}</strong>
                    <p style={{ color: '#64748b', fontSize: '13px' }}>
                      {assignment.assignment_type} · {assignment.status} · {assignment.maximum_marks} marks · Due {formatDate(assignment.due_at)}
                    </p>
                    {assignment.description && <p>{assignment.description}</p>}
                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                      {assignment.created_by === user?.id && <Link className="btn btn-sm btn-secondary" to={`/faculty/assignments/${assignment.id}/evaluations`}>Review submissions</Link>}
                      {assignment.created_by === user?.id && assignment.attachment_path && <AttachmentButton path={assignment.attachment_path} />}
                      {assignment.created_by === user?.id && assignment.status === 'DRAFT' && <button className="btn btn-sm btn-primary" type="button" disabled={busy} onClick={() => updateStatus(assignment, 'PUBLISHED')}>Publish</button>}
                      {assignment.created_by === user?.id && assignment.status !== 'ARCHIVED' && <button className="btn btn-sm btn-secondary" type="button" disabled={busy} onClick={() => updateStatus(assignment, 'ARCHIVED')}>Archive</button>}
                    </div>
                  </article>
                ))}
              </div>}
          </section>
        </>}
    </div>
  );
}

function AttachmentButton({ path }) {
  const [error, setError] = useState('');
  const open = async () => {
    try {
      const url = await getFacultyApi().createSignedUrl('assignment-attachments', path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (requestError) {
      setError(requestError.message || 'Attachment could not be opened.');
    }
  };
  return <><button className="btn btn-sm btn-secondary" type="button" onClick={open}>Open private attachment</button>{error && <span role="alert">{error}</span>}</>;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
