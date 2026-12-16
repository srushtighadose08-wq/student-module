import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { isStaleEvaluationError } from '../../../lib/facultyCore';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';

export function FacultyEvaluationsPage() {
  const { user } = useAuth();
  const { assignmentId: routeAssignmentId } = useParams();
  const [termId, setTermId] = useState('');
  const [assignmentId, setAssignmentId] = useState(routeAssignmentId || '');
  const [formState, setFormState] = useState({});
  const [busySubmissionId, setBusySubmissionId] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const terms = await api.getAcademicTerms();
    const selectedTermId = termId || terms.find((term) => term.status === 'ACTIVE')?.id || null;
    const allocations = await api.getMyFacultyAllocations(selectedTermId);
    const offeringIds = allocations.map((item) => item.offering_id);
    const assignments = (await api.getAssignments(offeringIds))
      .filter((assignment) => assignment.created_by === user?.id);
    const selectedAssignmentId = assignments.some((item) => item.id === assignmentId)
      ? assignmentId
      : assignments[0]?.id || '';
    const submissions = selectedAssignmentId ? await api.getAssignmentSubmissions(selectedAssignmentId) : [];
    const histories = await Promise.all(submissions.map((submission) => api.getSubmissionHistory(submission.submission_id)));
    return {
      terms,
      selectedTermId,
      assignments,
      selectedAssignmentId,
      submissions: submissions.map((submission, index) => ({ ...submission, history: histories[index] })),
    };
  }, `faculty-evaluations:${termId}:${assignmentId}`);

  const selectedAssignment = data?.assignments?.find((item) => item.id === data.selectedAssignmentId);
  const updateForm = (submissionId, key, value) => {
    setFormState((current) => ({
      ...current,
      [submissionId]: {
        decision: 'EVALUATED',
        marks: '',
        feedback: '',
        ...current[submissionId],
        [key]: value,
      },
    }));
  };

  const evaluate = async (submission) => {
    const current = formState[submission.submission_id] || {};
    const decision = current.decision || 'EVALUATED';
    const prompt = decision === 'RETURNED'
      ? 'Return this submission to the student for resubmission?'
      : 'Save the final evaluation for this submission attempt?';
    if (!window.confirm(prompt)) return;
    setBusySubmissionId(submission.submission_id);
    setActionError('');
    setActionMessage('');
    try {
      await getFacultyApi().evaluateAssignmentSubmission(
        submission,
        decision,
        decision === 'RETURNED' ? null : current.marks,
        current.feedback
      );
      setActionMessage('The reviewed attempt was evaluated successfully.');
      retry();
    } catch (requestError) {
      const stale = isStaleEvaluationError(requestError);
      setActionError(stale
        ? 'The submission changed after this attempt was loaded. The latest submission has been refreshed; review it before evaluating again.'
        : requestError.message || 'The evaluation was not saved.');
      if (stale) {
        setFormState((current) => {
          const next = { ...current };
          delete next[submission.submission_id];
          return next;
        });
        retry();
      }
    } finally {
      setBusySubmissionId('');
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading assignment submissions..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Assignment evaluations" description="Evaluation sends the attempt count from the displayed latest submission to the hardened RPC.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => { setTermId(event.target.value); setAssignmentId(''); }} aria-label="Academic term">
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={assignmentId || data?.selectedAssignmentId || ''} onChange={(event) => setAssignmentId(event.target.value)} aria-label="Assignment">
            {(data?.assignments || []).map((assignment) => <option key={assignment.id} value={assignment.id}>{assignment.title} · {assignment.assignment_type}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {actionMessage && <div role="status" className="alert alert-success">{actionMessage}</div>}
      {!data?.assignments?.length ? <FacultyEmpty>No assignments are available for your active allocations.</FacultyEmpty>
        : !data.submissions.length ? <FacultyEmpty>No student submissions are available for this assignment.</FacultyEmpty>
          : data.submissions.map((submission) => {
            const current = formState[submission.submission_id] || {};
            const latestAttempt = submission.latest_attempt;
            const canReview = ['SUBMITTED', 'RESUBMITTED', 'RETURNED'].includes(submission.status);
            return (
              <article className="card" key={submission.submission_id}>
                <FacultyHeader title={`${submission.student_name} · ${submission.roll_number}`} description={`Status: ${submission.status} · ${submission.attempt_count} attempt(s) · ${selectedAssignment?.title}`} />
                <p style={{ color: '#64748b', fontSize: '13px' }}>Latest submitted: {formatDate(submission.submitted_at)}{submission.is_late ? ' · Late' : ''}</p>
                {latestAttempt?.submission_text && <blockquote style={{ whiteSpace: 'pre-wrap', borderLeft: '3px solid #cbd5e1', paddingLeft: '12px', margin: '12px 0' }}>{latestAttempt.submission_text}</blockquote>}
                {latestAttempt?.external_url && <SafeExternalLink url={latestAttempt.external_url} />}
                {latestAttempt?.attachment_path && <PrivateSubmissionButton path={latestAttempt.attachment_path} />}

                <details style={{ marginTop: '12px' }}>
                  <summary>Attempt and evaluation history</summary>
                  {submission.history.attempts.map((attempt) => (
                    <div key={attempt.id} style={{ borderTop: '1px solid #e2e8f0', padding: '10px 0' }}>
                      <strong>Attempt {attempt.attempt_number}</strong> · {formatDate(attempt.submitted_at)}{attempt.is_late ? ' · Late' : ''}
                      {attempt.submission_text && <p style={{ whiteSpace: 'pre-wrap' }}>{attempt.submission_text}</p>}
                      {attempt.external_url && <SafeExternalLink url={attempt.external_url} />}
                      {attempt.attachment_path && <PrivateSubmissionButton path={attempt.attachment_path} />}
                    </div>
                  ))}
                  {submission.history.evaluations.map((evaluation) => (
                    <p key={evaluation.id} style={{ borderTop: '1px solid #e2e8f0', padding: '8px 0' }}>
                      Attempt {evaluation.attempt_number}: {evaluation.decision} · {evaluation.marks_awarded ?? 'No marks'} · {evaluation.feedback || 'No feedback'} · {formatDate(evaluation.evaluated_at)}
                    </p>
                  ))}
                </details>

                {canReview && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', marginTop: '14px' }}>
                    <p>Attempt reviewed: {submission.attempt_count} (latest submission)</p>
                    <label>Decision<select className="form-select" value={current.decision || 'EVALUATED'} onChange={(event) => updateForm(submission.submission_id, 'decision', event.target.value)}>
                      <option value="EVALUATED">Evaluate</option><option value="RETURNED">Return for resubmission</option>
                    </select></label>
                    {(current.decision || 'EVALUATED') === 'EVALUATED' && <label>Marks<input className="form-input" type="number" min="0" max={submission.maximum_marks} step="0.01" value={current.marks ?? ''} onChange={(event) => updateForm(submission.submission_id, 'marks', event.target.value)} /></label>}
                    <label>Feedback<textarea className="form-textarea" value={current.feedback || ''} onChange={(event) => updateForm(submission.submission_id, 'feedback', event.target.value)} /></label>
                    <button className="btn btn-primary" type="button" disabled={busySubmissionId === submission.submission_id} onClick={() => evaluate(submission)}>
                      {busySubmissionId === submission.submission_id ? 'Saving…' : 'Save evaluation'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
    </div>
  );
}

function PrivateSubmissionButton({ path }) {
  const [error, setError] = useState('');
  const open = async () => {
    try {
      const url = await getFacultyApi().createSignedUrl('student-submissions', path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (requestError) {
      setError(requestError.message || 'Private submission could not be opened.');
    }
  };
  return <div><button type="button" className="btn btn-sm btn-secondary" onClick={open}>Open private submission</button>{error && <p role="alert">{error}</p>}</div>;
}

function SafeExternalLink({ url }) {
  let validUrl = '';
  try {
    const parsed = new URL(url);
    if (['http:', 'https:'].includes(parsed.protocol)) validUrl = parsed.href;
  } catch {
    return <p role="alert">Submission contains an invalid external link.</p>;
  }
  return validUrl ? <p><a href={validUrl} target="_blank" rel="noreferrer">Open external submission</a></p> : <p role="alert">Submission contains an unsupported external link.</p>;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
