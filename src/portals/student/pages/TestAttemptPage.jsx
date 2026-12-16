import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getStudentApi } from '../../../api/student';
import { getTestRemainingMs, isUuid } from '../../../lib/studentCore';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function TestAttemptPage() {
  const { attemptId } = useParams();
  const { data, error, loading, retry } = useStudentRequest(
    () => isUuid(attemptId) ? getStudentApi().getTestAttempt(attemptId) : Promise.resolve(null),
    `test-attempt:${attemptId}`
  );
  const [receivedAt, setReceivedAt] = useState(null);
  const [now, setNow] = useState(Date.now());
  const expirationRefreshStarted = useRef(false);

  useEffect(() => {
    if (data?.server_time) {
      setReceivedAt(Date.now());
      expirationRefreshStarted.current = false;
    }
  }, [data?.server_time]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const remainingMs = useMemo(() => {
    if (!data || !receivedAt || data.status !== 'IN_PROGRESS') return null;
    return getTestRemainingMs(data, now, receivedAt);
  }, [data, now, receivedAt]);

  useEffect(() => {
    if (remainingMs === 0 && data?.status === 'IN_PROGRESS' && !expirationRefreshStarted.current) {
      expirationRefreshStarted.current = true;
      retry();
    }
  }, [remainingMs, data?.status]);

  if (loading) return <StudentLoading label="Loading your secured test attempt..." />;
  if (error) return <StudentError error={error} retry={retry} />;
  if (!data) return <StudentEmpty>This test attempt is invalid or unavailable to your account.</StudentEmpty>;

  return (
    <TestAttempt
      attempt={data}
      remainingMs={remainingMs}
      refresh={retry}
    />
  );
}

function TestAttempt({ attempt, remainingMs, refresh }) {
  const questions = attempt.questions;
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [savingQuestion, setSavingQuestion] = useState('');
  const [unsavedQuestions, setUnsavedQuestions] = useState({});
  const [error, setError] = useState('');
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitMessage, setSubmitMessage] = useState('');
  const inFlightQuestionRef = useRef(new Set());
  const savingRef = useRef(false);

  useEffect(() => {
    setAnswers(Object.fromEntries(questions.map((question) => [question.attempt_question_id, {
      selectedOptionIds: question.selected_option_ids || [],
      descriptiveAnswer: question.descriptive_answer || '',
    }])));
  }, [attempt.server_time]);

  const question = questions[questionIndex];
  const answer = answers[question?.attempt_question_id] || { selectedOptionIds: [], descriptiveAnswer: '' };
  const editable = attempt.status === 'IN_PROGRESS' && remainingMs > 0;
  const submit = async () => {
    if (!confirmSubmit || submitting) return;
    setSubmitError('');
    setSubmitMessage('');
    setSubmitting(true);
    try {
      const result = await getStudentApi().submitOnlineTest(attempt.attempt_id);
      if (!result.status || !result.submitted_at) throw new Error('Supabase did not confirm test submission.');
      setSubmitMessage(`The server recorded this attempt as ${result.status}.`);
      refresh();
    } catch (requestError) {
      setSubmitError(requestError.message || 'The test was not submitted.');
    } finally {
      setSubmitting(false);
    }
  };

  const save = async (targetQuestion, nextAnswer) => {
    const id = targetQuestion.attempt_question_id;
    if (!editable || savingRef.current || inFlightQuestionRef.current.has(id)) return;
    savingRef.current = true;
    inFlightQuestionRef.current.add(id);
    setSavingQuestion(id);
    setError('');
    setUnsavedQuestions((current) => ({ ...current, [id]: true }));
    try {
      const result = await getStudentApi().saveTestAnswer(targetQuestion, nextAnswer);
      if (!result.saved) {
        setError(result.reason === 'TIME_EXPIRED'
          ? 'The server deadline has passed; the answer was not saved.'
          : 'The server did not save this answer.');
      } else {
        setUnsavedQuestions((current) => ({ ...current, [id]: false }));
      }
    } catch (requestError) {
      setError(requestError.message || 'The answer was not saved. Retry before leaving this attempt.');
    } finally {
      inFlightQuestionRef.current.delete(id);
      savingRef.current = false;
      setSavingQuestion('');
    }
  };

  const updateAnswer = (nextAnswer) => {
    if (!question || !editable) return;
    setAnswers((current) => ({ ...current, [question.attempt_question_id]: nextAnswer }));
    save(question, nextAnswer);
  };

  if (!questions.length) return <StudentEmpty>This attempt contains no questions.</StudentEmpty>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title={attempt.title} description={attempt.instructions || undefined}>
        {remainingMs !== null && <strong role="timer" aria-live="polite">Time remaining: {formatRemaining(remainingMs)}</strong>}
      </StudentHeader>

      {attempt.status === 'IN_PROGRESS' && remainingMs === 0 && <div role="status" className="alert alert-warning">Time expired. Refreshing the attempt state from the server.</div>}
      {error && <div role="alert" className="alert alert-danger">{error}</div>}
      {submitError && <div role="alert" className="alert alert-danger">{submitError}</div>}
      {submitMessage && <div role="status" className="alert alert-success">{submitMessage}</div>}
      {attempt.status !== 'IN_PROGRESS' && <div role="status" className="alert alert-info">Attempt status: {attempt.status}</div>}

      <nav className="card" aria-label="Question navigation" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {questions.map((item, index) => (
          <button type="button" key={item.attempt_question_id} className={`btn btn-sm ${index === questionIndex ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setQuestionIndex(index)}>
            {index + 1}{unsavedQuestions[item.attempt_question_id] ? ' *' : ''}
          </button>
        ))}
      </nav>

      <QuestionEditor
        question={question}
        answer={answer}
        editable={editable && savingQuestion === ''}
        released={attempt.results_released}
        onChange={updateAnswer}
        unsaved={unsavedQuestions[question.attempt_question_id] === true}
        onRetrySave={() => save(question, answer)}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
        <button type="button" className="btn btn-secondary" disabled={questionIndex === 0} onClick={() => setQuestionIndex((index) => index - 1)}>Previous</button>
        <button type="button" className="btn btn-secondary" disabled={questionIndex === questions.length - 1} onClick={() => setQuestionIndex((index) => index + 1)}>Next</button>
      </div>

      {attempt.results_released && (
        <section className="card">
          <h3>Released result</h3>
          <p>Marks: {attempt.marks_obtained ?? 'Pending'} / {attempt.maximum_marks}</p>
          {question.feedback && <p>{question.feedback}</p>}
          {question.marks_awarded !== null && question.marks_awarded !== undefined && <p>Current question marks: {question.marks_awarded}</p>}
        </section>
      )}

      {attempt.status === 'IN_PROGRESS' && remainingMs > 0 && (
        <section className="card">
          <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input type="checkbox" checked={confirmSubmit} onChange={(event) => setConfirmSubmit(event.target.checked)} />
            I confirm that I want to submit this test attempt.
          </label>
          <button type="button" className="btn btn-primary" style={{ marginTop: '12px' }} disabled={!confirmSubmit || submitting || savingQuestion !== '' || Object.values(unsavedQuestions).some(Boolean)} onClick={submit}>
            {submitting ? 'Submitting...' : 'Submit test'}
          </button>
        </section>
      )}
      <Link to="/student/tests" className="btn btn-secondary">Back to online tests</Link>
    </div>
  );
}

function QuestionEditor({ question, answer, editable, released, onChange, unsaved, onRetrySave }) {
  return (
    <section className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
        <h3>Question {question.question_number}</h3>
        <span>{question.question_type} · {question.maximum_marks} marks</span>
      </div>
      <p style={{ whiteSpace: 'pre-wrap', margin: '14px 0' }}>{question.question_text}</p>
      {question.question_type === 'DESCRIPTIVE' ? (
        <textarea className="form-input" rows="8" maxLength="50000" value={answer.descriptiveAnswer || ''} disabled={!editable} onChange={(event) => onChange({ selectedOptionIds: [], descriptiveAnswer: event.target.value })} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {(question.options || []).map((option) => {
            const checked = answer.selectedOptionIds.includes(option.option_id);
            return (
              <label key={option.option_id} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <input
                  type={question.question_type === 'MULTIPLE_CHOICE' ? 'checkbox' : 'radio'}
                  name={question.attempt_question_id}
                  checked={checked}
                  disabled={!editable}
                  onChange={() => {
                    const selectedOptionIds = question.question_type === 'MULTIPLE_CHOICE'
                      ? checked
                        ? answer.selectedOptionIds.filter((id) => id !== option.option_id)
                        : [...answer.selectedOptionIds, option.option_id]
                      : [option.option_id];
                    onChange({ selectedOptionIds, descriptiveAnswer: null });
                  }}
                />
                <span>{option.option_text}</span>
              </label>
            );
          })}
        </div>
      )}
      {released && question.feedback && <p style={{ marginTop: '14px' }}>{question.feedback}</p>}
      {unsaved && (
        <div role="alert" style={{ marginTop: '12px' }}>
          This answer is not confirmed as saved.
          <button type="button" className="btn btn-sm btn-secondary" disabled={!editable} onClick={onRetrySave}>Retry save</button>
        </div>
      )}
    </section>
  );
}

function formatRemaining(milliseconds) {
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
