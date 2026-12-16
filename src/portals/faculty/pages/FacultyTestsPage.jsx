import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';

const blankTest = {
  title: '',
  description: '',
  instructions: '',
  durationMinutes: 30,
  availableFrom: '',
  availableUntil: '',
  maximumAttempts: 1,
  passingPercentage: 40,
  shuffleQuestions: false,
};

export function FacultyTestsPage() {
  const { user } = useAuth();
  const { testId: routeTestId } = useParams();
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [testId, setTestId] = useState(routeTestId || '');
  const [form, setForm] = useState(blankTest);
  const [questionId, setQuestionId] = useState('');
  const [questionMarks, setQuestionMarks] = useState('1');
  const [negativeMarks, setNegativeMarks] = useState('0');
  const [evaluationForms, setEvaluationForms] = useState({});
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
    const [tests, questionBank] = selectedOfferingId
      ? await Promise.all([
        api.getOnlineTests([selectedOfferingId]),
        api.getQuestionBank(selectedOfferingId),
      ])
      : [[], []];
    const selectedTestId = tests.some((test) => test.id === testId) ? testId : tests[0]?.id || '';
    const selectedTest = tests.find((test) => test.id === selectedTestId);
    const [questions, results, responses] = selectedTest
      ? await Promise.all([
        api.getTestQuestions(selectedTestId),
        api.getOnlineTestResults(selectedTestId),
        selectedTest.created_by === user?.id ? api.getTestAttemptResponses(selectedTestId) : Promise.resolve([]),
      ])
      : [[], [], []];
    return { terms, selectedTermId, allocations, selectedOfferingId, tests, questionBank, selectedTestId, selectedTest, questions, results, responses };
  }, `faculty-tests:${termId}:${offeringId}:${testId}`);

  const create = async (event) => {
    event.preventDefault();
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const id = await getFacultyApi().createOnlineTest({
        ...form,
        offeringId: data.selectedOfferingId,
        durationMinutes: Number(form.durationMinutes),
        maximumAttempts: Number(form.maximumAttempts),
        passingPercentage: Number(form.passingPercentage),
      });
      setTestId(id);
      setForm(blankTest);
      setActionMessage('Draft online test created.');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Online test was not created.');
    } finally {
      setBusy(false);
    }
  };

  const mutate = async (operation, successMessage, confirmation) => {
    if (confirmation && !window.confirm(confirmation)) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      await operation();
      setActionMessage(successMessage);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The test operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const addQuestion = async (event) => {
    event.preventDefault();
    const question = data?.questionBank?.find((item) => item.id === questionId);
    if (!question || !data?.selectedTest) return;
    await mutate(
      () => getFacultyApi().addQuestionToTest({
        testId: data.selectedTest.id,
        questionId,
        questionNumber: data.questions.length + 1,
        maximumMarks: Number(questionMarks),
        negativeMarks: Number(negativeMarks),
      }),
      'Question added to the draft test.',
      'Add this question to the selected test?'
    );
  };

  const evaluateAnswer = async (question) => {
    const form = evaluationForms[question.id] || {};
    if (!window.confirm('Save this descriptive-answer evaluation? The database will recalculate the attempt result.')) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      await getFacultyApi().evaluateDescriptiveAnswer(
        data.selectedTest.id,
        question.id,
        Number(form.marks),
        form.feedback || null
      );
      setActionMessage('Descriptive answer evaluated; the database recalculated the attempt result.');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The descriptive answer was not evaluated.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading online tests..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;
  const ownedTest = data?.selectedTest?.created_by === user?.id;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Online tests" description="Test and question changes use authorized RPCs; student answer keys are never shared through Student APIs.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => { setTermId(event.target.value); setOfferingId(''); setTestId(''); }} aria-label="Academic term">
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={offeringId || data?.selectedOfferingId || ''} onChange={(event) => { setOfferingId(event.target.value); setTestId(''); }} aria-label="Offering">
            {(data?.allocations || []).map((item) => <option key={item.offering_id} value={item.offering_id}>{item.subject_code} · {item.component_type} · {item.division}</option>)}
          </select>
          <select className="form-select" value={testId || data?.selectedTestId || ''} onChange={(event) => setTestId(event.target.value)} aria-label="Online test">
            {(data?.tests || []).map((test) => <option key={test.id} value={test.id}>{test.title} · {test.status}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {actionMessage && <div role="status" className="alert alert-success">{actionMessage}</div>}
      {!data?.allocations?.length ? <FacultyEmpty>No active teaching allocations are available.</FacultyEmpty>
        : <>
          <form className="card" onSubmit={create} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
            <h3 style={{ gridColumn: '1 / -1' }}>Create draft test</h3>
            <label>Title<input className="form-input" required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
            <label>Duration (minutes)<input className="form-input" type="number" min="1" step="1" required value={form.durationMinutes} onChange={(event) => setForm({ ...form, durationMinutes: event.target.value })} /></label>
            <label>Available from<input className="form-input" type="datetime-local" required value={form.availableFrom} onChange={(event) => setForm({ ...form, availableFrom: event.target.value })} /></label>
            <label>Available until<input className="form-input" type="datetime-local" required value={form.availableUntil} onChange={(event) => setForm({ ...form, availableUntil: event.target.value })} /></label>
            <label>Maximum attempts<input className="form-input" type="number" min="1" step="1" value={form.maximumAttempts} onChange={(event) => setForm({ ...form, maximumAttempts: event.target.value })} /></label>
            <label>Passing percentage<input className="form-input" type="number" min="0" max="100" step="0.01" value={form.passingPercentage} onChange={(event) => setForm({ ...form, passingPercentage: event.target.value })} /></label>
            <label>Description<textarea className="form-textarea" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
            <label>Instructions<textarea className="form-textarea" value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} /></label>
            <label><input type="checkbox" checked={form.shuffleQuestions} onChange={(event) => setForm({ ...form, shuffleQuestions: event.target.checked })} /> Shuffle questions</label>
            <button type="submit" className="btn btn-primary" disabled={busy}>Create draft test</button>
          </form>

          {data.tests.length > 0 && data.selectedTest && (
            <section className="card">
              <FacultyHeader title={data.selectedTest.title} description={`${data.selectedTest.status} · ${data.selectedTest.duration_minutes} minutes · ${data.selectedTest.maximum_attempts} attempts · ${data.selectedTest.results_released ? 'Results released' : 'Results not released'}`} />
              {data.selectedTest.description && <p>{data.selectedTest.description}</p>}
              {data.selectedTest.instructions && <p style={{ whiteSpace: 'pre-wrap' }}>{data.selectedTest.instructions}</p>}
              {ownedTest && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' }}>
                {data.selectedTest.status === 'DRAFT' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => mutate(() => getFacultyApi().publishOnlineTest(data.selectedTest.id), 'Test published.', 'Publish this test to eligible students?')}>Publish test</button>}
                {data.selectedTest.status === 'PUBLISHED' && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => mutate(() => getFacultyApi().closeOnlineTest(data.selectedTest.id), 'Test closed.', 'Close this online test?')}>Close test</button>}
                {data.selectedTest.status === 'CLOSED' && !data.selectedTest.results_released && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => mutate(() => getFacultyApi().releaseTestResults(data.selectedTest.id), 'Test results released.', 'Release results for this test?')}>Release results</button>}
              </div>}
              <h4>Question order</h4>
              {!data.questions.length ? <FacultyEmpty>No questions have been added to this test.</FacultyEmpty>
                : data.questions.map((question) => <p key={question.id}>{question.question_number}. {question.question?.question_text || question.question_id} · {question.maximum_marks} marks · −{question.negative_marks}</p>)}
              {ownedTest && data.selectedTest.status === 'DRAFT' && data.questionBank.length > 0 && (
                <form onSubmit={addQuestion} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                  <select className="form-select" required value={questionId} onChange={(event) => setQuestionId(event.target.value)} aria-label="Question bank item">
                    <option value="">Choose one of your questions</option>
                    {data.questionBank.map((question) => <option key={question.id} value={question.id}>{question.question_type} · {question.question_text.slice(0, 100)}</option>)}
                  </select>
                  <input className="form-input" type="number" min="0.01" step="0.01" required value={questionMarks} onChange={(event) => setQuestionMarks(event.target.value)} aria-label="Maximum question marks" />
                  <input className="form-input" type="number" min="0" step="0.01" value={negativeMarks} onChange={(event) => setNegativeMarks(event.target.value)} aria-label="Negative marks" />
                  <button className="btn btn-secondary" type="submit" disabled={busy}>Add question</button>
                </form>
              )}
              <h4 style={{ marginTop: '16px' }}>Student attempts</h4>
              {!data.results.length ? <FacultyEmpty>No attempts are available for this test.</FacultyEmpty>
                : <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Roll</th><th>Student</th><th>Attempt</th><th>Status</th><th>Marks</th><th>Percentage</th></tr></thead><tbody>
                  {data.results.map((attempt) => <tr key={attempt.attempt_id}><td>{attempt.roll_number}</td><td>{attempt.student_name}</td><td>{attempt.attempt_number}</td><td>{attempt.status}</td><td>{attempt.marks_obtained ?? '—'} / {attempt.maximum_marks}</td><td>{attempt.percentage ?? '—'}</td></tr>)}
                </tbody></table></div>}
              <p style={{ color: '#64748b', fontSize: '13px', marginTop: '10px' }}>Response reads use staff-authorized RLS; descriptive marks are saved and recalculated by the database RPC.</p>
              {ownedTest && (
                <section style={{ marginTop: '18px' }}>
                  <h4>Student responses and descriptive evaluation</h4>
                  {!data.responses.length ? <FacultyEmpty>No submitted test responses are available.</FacultyEmpty>
                    : data.responses.map((attempt) => {
                      const result = data.results.find((row) => row.attempt_id === attempt.id);
                      const canEvaluate = !data.selectedTest.results_released
                        && ['PENDING_EVALUATION', 'EVALUATED'].includes(attempt.status);
                      return (
                        <article key={attempt.id} style={{ borderTop: '1px solid #e2e8f0', padding: '12px 0' }}>
                          <FacultyHeader
                            title={`${result?.student_name || attempt.student_id} · ${result?.roll_number || ''}`}
                            description={`Attempt ${attempt.attempt_number} · ${attempt.status} · ${attempt.marks_obtained ?? '—'} / ${attempt.maximum_marks}`}
                          />
                          {attempt.questions.map((question) => {
                            const answer = question.answer;
                            const form = evaluationForms[question.id] || {};
                            const evaluationMarks = form.marks ?? answer?.marks_awarded;
                            const selectedOptionIds = new Set(answer?.selected_option_ids || []);
                            const options = Array.isArray(question.options) ? question.options : [];
                            return (
                              <div key={question.id} style={{ borderTop: '1px solid #f1f5f9', padding: '10px 0' }}>
                                <strong>{question.display_order}. {question.question_type}: {question.question_text}</strong>
                                {question.question_type === 'DESCRIPTIVE'
                                  ? <p style={{ whiteSpace: 'pre-wrap' }}>{answer?.descriptive_answer || 'No answer submitted.'}</p>
                                  : <ul>{options.map((option) => (
                                    <li key={option.option_id}>
                                      {selectedOptionIds.has(option.option_id) ? 'Selected: ' : ''}{option.option_text}
                                    </li>
                                  ))}</ul>}
                                <p>Marks awarded: {answer?.marks_awarded ?? '—'} / {question.maximum_marks}{answer?.feedback ? ` · ${answer.feedback}` : ''}</p>
                                {canEvaluate && question.question_type === 'DESCRIPTIVE' && answer && (
                                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'end' }}>
                                    <label>Marks<input
                                      className="form-input"
                                      type="number"
                                      min="0"
                                      max={question.maximum_marks}
                                      step="0.01"
                                      value={evaluationMarks ?? ''}
                                      onChange={(event) => setEvaluationForms((current) => ({
                                        ...current,
                                        [question.id]: { ...current[question.id], marks: event.target.value },
                                      }))}
                                    /></label>
                                    <label>Feedback<textarea
                                      className="form-textarea"
                                      value={form.feedback ?? answer.feedback ?? ''}
                                      onChange={(event) => setEvaluationForms((current) => ({
                                        ...current,
                                        [question.id]: { ...current[question.id], feedback: event.target.value },
                                      }))}
                                    /></label>
                                    <button
                                      className="btn btn-primary"
                                      type="button"
                                      disabled={busy || evaluationMarks === '' || evaluationMarks === null || evaluationMarks === undefined}
                                      onClick={() => evaluateAnswer(question)}
                                    >Save evaluation</button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </article>
                      );
                    })}
                </section>
              )}
            </section>
          )}
        </>}
    </div>
  );
}
