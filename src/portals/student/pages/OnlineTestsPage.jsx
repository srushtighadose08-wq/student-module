import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getStudentApi } from '../../../api/student';
import { isUuid } from '../../../lib/studentCore';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function OnlineTestsPage() {
  const { currentEnrollment, enrollments } = useStudentAcademic();
  const [termId, setTermId] = useState('');
  const [startingTestId, setStartingTestId] = useState('');
  const [startError, setStartError] = useState('');
  const selectedTermId = termId === 'ALL' ? null : termId || currentEnrollment?.academic_term_id || null;
  const { data, error, loading, retry } = useStudentRequest(
    () => getStudentApi().getMyOnlineTests(selectedTermId),
    `online-tests:${selectedTermId || 'all'}`
  );
  const navigate = useNavigate();

  const start = async (test) => {
    setStartError('');
    setStartingTestId(test.test_id);
    try {
      const attempt = await getStudentApi().startOnlineTest(test.test_id);
      if (!isUuid(attempt.attempt_id)) throw new Error('Supabase did not return a valid test attempt ID.');
      navigate(`/student/test-attempts/${attempt.attempt_id}`);
    } catch (requestError) {
      setStartError(requestError.message || 'Unable to start the test.');
    } finally {
      setStartingTestId('');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title="Online Tests" description="Test availability, attempts, and results come from authorized test RPCs.">
        <select className="form-select" value={termId === 'ALL' ? 'ALL' : termId || currentEnrollment?.academic_term_id || ''} onChange={(event) => setTermId(event.target.value)} aria-label="Academic term">
          <option value="ALL">All terms</option>
          {[...new Map(enrollments.map((enrollment) => [enrollment.academic_term_id, enrollment])).values()]
            .map((enrollment) => <option key={enrollment.academic_term_id} value={enrollment.academic_term_id}>{enrollment.academic_year} · {enrollment.academic_term}</option>)}
        </select>
      </StudentHeader>
      {startError && <div role="alert" className="alert alert-danger">{startError}</div>}
      {loading ? <StudentLoading label="Loading available tests..." />
        : error ? <StudentError error={error} retry={retry} />
          : !data.length ? <StudentEmpty>No online tests are available for this enrollment.</StudentEmpty>
            : <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {data.map((test) => {
                const activeAttempt = test.attempts.find((attempt) => attempt.status === 'IN_PROGRESS');
                return (
                  <article className="card" key={test.test_id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <h3>{test.title}</h3>
                        <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>{test.subject_code} · {test.subject_name} · {test.component_type}</p>
                      </div>
                      <span className="badge badge-info">{test.status}</span>
                    </div>
                    {test.description && <p style={{ marginTop: '10px' }}>{test.description}</p>}
                    <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', color: '#475569', fontSize: '12px', marginTop: '12px' }}>
                      <span>Duration: {test.duration_minutes} minutes</span>
                      <span>Available: {formatDate(test.available_from)} – {formatDate(test.available_until)}</span>
                      <span>Attempts: {test.attempts_used} / {test.maximum_attempts}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
                      {activeAttempt && (
                        <Link className="btn btn-primary" to={`/student/test-attempts/${activeAttempt.attempt_id}`}>
                          Resume attempt {activeAttempt.attempt_number}
                        </Link>
                      )}
                      {!activeAttempt && test.can_start && (
                        <button type="button" className="btn btn-primary" disabled={startingTestId === test.test_id} onClick={() => start(test)}>
                          {startingTestId === test.test_id ? 'Starting...' : 'Start test'}
                        </button>
                      )}
                    </div>
                    {test.attempts.map((attempt) => (
                      <div key={attempt.attempt_id} style={{ borderTop: '1px solid #e2e8f0', marginTop: '12px', paddingTop: '10px', fontSize: '12px' }}>
                        Attempt {attempt.attempt_number}: {attempt.status}
                        {attempt.started_at && ` · Started ${formatDate(attempt.started_at)}`}
                        {attempt.submitted_at && ` · Submitted ${formatDate(attempt.submitted_at)}`}
                        {attempt.marks_obtained !== null && attempt.marks_obtained !== undefined && ` · Marks ${attempt.marks_obtained} / ${attempt.maximum_marks}`}
                        {attempt.result && ` · ${attempt.result}`}
                      </div>
                    ))}
                  </article>
                );
              })}
            </div>}
    </div>
  );
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
