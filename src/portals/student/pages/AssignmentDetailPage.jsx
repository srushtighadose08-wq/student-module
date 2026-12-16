import React, { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { getStudentApi, SubmissionAfterUploadError } from '../../../api/student';
import { isUuid } from '../../../lib/studentCore';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function AssignmentDetailPage() {
  const { assignmentId } = useParams();
  const [search] = useSearchParams();
  const { currentEnrollment } = useStudentAcademic();
  const termId = search.get('term') || currentEnrollment?.academic_term_id || null;
  const { data, error, loading, retry } = useStudentRequest(async () => {
    if (!isUuid(assignmentId) || (termId && !isUuid(termId))) return null;
    const assignments = await getStudentApi().getMyAssignments(termId);
    const assignment = assignments.find((item) => item.assignment_id === assignmentId);
    if (!assignment) return null;
    const history = assignment.submission_id
      ? await getStudentApi().getAssignmentHistory(assignment.submission_id)
      : { attempts: [], evaluations: [] };
    return { assignment, history };
  }, `assignment:${assignmentId}:${termId || ''}`);

  if (loading) return <StudentLoading label="Loading assignment details..." />;
  if (error) return <StudentError error={error} retry={retry} />;
  if (!data) return <StudentEmpty>This assignment is unavailable for your authorized enrollment.</StudentEmpty>;

  return <AssignmentSubmission assignment={data.assignment} history={data.history} onSubmitted={retry} />;
}

function AssignmentSubmission({ assignment, history, onSubmitted }) {
  const [submissionText, setSubmissionText] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const result = await getStudentApi().submitAssignment(assignment, {
        submissionText,
        externalUrl,
        file,
      });
      setMessage(`Submission attempt ${result.attempt_number} was accepted by the server.`);
      setSubmissionText('');
      setExternalUrl('');
      setFile(null);
      onSubmitted();
    } catch (requestError) {
      setError(requestError instanceof SubmissionAfterUploadError
        ? `${requestError.message} Contact support for orphan-file cleanup.`
        : requestError.message || 'The submission was not accepted.');
    } finally {
      setSubmitting(false);
    }
  };

  const openPrivateFile = async (bucket, path) => {
    setError('');
    try {
      const signedUrl = await getStudentApi().createSignedUrl(bucket, path);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (requestError) {
      setError(requestError.message || 'Unable to access the private file.');
    }
  };

  const latest = assignment.latest_attempt;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title={assignment.title} description={`${assignment.subject_code} · ${assignment.subject_name} · ${assignment.component_type}`} />
      <section className="card">
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', color: '#475569', fontSize: '13px' }}>
          <span>Type: {assignment.assignment_type}</span>
          <span>Maximum marks: {assignment.maximum_marks}</span>
          <span>Due: {formatDate(assignment.due_at)}</span>
          <span>Available from: {formatDate(assignment.available_from)}</span>
          <span>Late submission: {assignment.allow_late_submission ? `Allowed until ${formatDate(assignment.late_submission_until || assignment.due_at)}` : 'Not allowed'}</span>
          <span>Resubmission: {assignment.allow_resubmission ? 'Allowed when backend permits' : 'Not allowed'}</span>
          <span>Status: {assignment.submission_status || 'Not submitted'}</span>
          <span>Attempts: {assignment.attempt_count} / {assignment.maximum_attempts}</span>
        </div>
        {assignment.description && <p style={{ marginTop: '14px' }}>{assignment.description}</p>}
        {assignment.instructions && <div style={{ marginTop: '12px', whiteSpace: 'pre-wrap' }}>{assignment.instructions}</div>}
        {assignment.faculty_name && <p style={{ marginTop: '12px', color: '#64748b' }}>Faculty: {assignment.faculty_name}</p>}
        {assignment.attachment_path && (
          <button type="button" className="btn btn-sm btn-secondary" style={{ marginTop: '12px' }} onClick={() => openPrivateFile('assignment-attachments', assignment.attachment_path)}>
            Open assignment attachment
          </button>
        )}
      </section>

      {(assignment.marks_awarded !== null || assignment.feedback) && (
        <section className="card">
          <h3>Evaluation</h3>
          {assignment.marks_awarded !== null && <p>Marks awarded: {assignment.marks_awarded} / {assignment.maximum_marks}</p>}
          {assignment.feedback && <p style={{ whiteSpace: 'pre-wrap' }}>Faculty feedback: {assignment.feedback}</p>}
        </section>
      )}

      <section className="card">
        <h3>Submission attempt history</h3>
        {history.attempts.length ? history.attempts.map((attempt) => {
          const evaluation = history.evaluations.find((item) => item.attempt_number === attempt.attempt_number);
          return (
            <article key={attempt.id} style={{ borderTop: '1px solid #e2e8f0', padding: '12px 0' }}>
              <strong>Attempt {attempt.attempt_number}</strong>
              <div style={{ color: '#64748b', fontSize: '12px' }}>{formatDate(attempt.submitted_at)}{attempt.is_late ? ' · Late submission' : ''}</div>
              {attempt.submission_text && <p style={{ whiteSpace: 'pre-wrap', marginTop: '8px' }}>{attempt.submission_text}</p>}
              {attempt.external_url && <SafeExternalLink value={attempt.external_url} />}
              {attempt.attachment_path && (
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => openPrivateFile('student-submissions', attempt.attachment_path)}>
                  Open submitted file
                </button>
              )}
              {evaluation?.marks_awarded !== null && evaluation?.marks_awarded !== undefined && <p>Marks: {evaluation.marks_awarded}</p>}
              {evaluation?.feedback && <p style={{ whiteSpace: 'pre-wrap' }}>{evaluation.feedback}</p>}
            </article>
          );
        }) : <StudentEmpty>No submissions have been recorded.</StudentEmpty>}
      </section>

      {assignment.can_submit && (
        <section className="card">
          <h3>{assignment.submission_id ? 'Resubmit assignment' : 'Submit assignment'}</h3>
          <p style={{ color: '#64748b', fontSize: '12px', margin: '6px 0 12px' }}>
            Provide text, a permitted file, or an HTTP(S) resource link. Only the server can accept the attempt.
          </p>
          <form onSubmit={submit}>
            <div className="form-group">
              <label className="form-label" htmlFor="submission-text">Text response (optional when another submission type is used)</label>
              <textarea id="submission-text" className="form-input" rows="5" maxLength="50000" value={submissionText} onChange={(event) => setSubmissionText(event.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="submission-file">File (optional)</label>
              <input id="submission-file" type="file" className="form-input" onChange={(event) => setFile(event.target.files?.[0] || null)} />
              {file && <small>{file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB</small>}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="submission-url">External resource URL (optional)</label>
              <input id="submission-url" className="form-input" type="url" inputMode="url" value={externalUrl} onChange={(event) => setExternalUrl(event.target.value)} placeholder="https://" />
            </div>
            {error && <div role="alert" className="alert alert-danger">{error}</div>}
            {message && <div role="status" className="alert alert-success">{message}</div>}
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit assignment'}
            </button>
          </form>
        </section>
      )}
      {!assignment.can_submit && <div role="status" className="alert alert-info">Submissions are not currently available. Availability, deadlines, attempt limits, and resubmission rules are enforced by the backend.</div>}
      <Link to="/student/assignments" className="btn btn-secondary">Back to assignments</Link>
    </div>
  );
}

function SafeExternalLink({ value }) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return <p role="alert">An invalid external submission URL was returned.</p>;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return <p role="alert">An unsafe external URL was blocked.</p>;
  return <a href={url.href} target="_blank" rel="noopener noreferrer">{url.href}</a>;
}

function formatDate(value) {
  if (!value) return 'Not specified';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}
