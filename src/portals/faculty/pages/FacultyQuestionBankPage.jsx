import React, { useState } from 'react';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { QUESTION_TYPES } from '../../../lib/facultyCore';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';

const initialForm = {
  questionType: 'SINGLE_CHOICE',
  questionText: '',
  difficulty: 'MEDIUM',
  explanation: '',
  options: [
    { option_text: '', is_correct: true },
    { option_text: '', is_correct: false },
  ],
};

export function FacultyQuestionBankPage() {
  const { user } = useAuth();
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [form, setForm] = useState(initialForm);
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
    const questions = selectedOfferingId ? await api.getQuestionBank(selectedOfferingId) : [];
    const ownedQuestions = questions.filter((question) => question.created_by === user?.id);
    const options = ownedQuestions.length
      ? await api.getQuestionOptions(ownedQuestions.map((question) => question.id))
      : [];
    const optionsByQuestionId = new Map();
    for (const option of options) {
      const current = optionsByQuestionId.get(option.question_id) || [];
      current.push(option);
      optionsByQuestionId.set(option.question_id, current);
    }
    return { terms, selectedTermId, allocations, selectedOfferingId, questions: ownedQuestions, optionsByQuestionId };
  }, `faculty-question-bank:${termId}:${offeringId}`);

  const selectQuestionType = (questionType) => {
    let options = form.options;
    if (questionType === 'DESCRIPTIVE') options = [];
    else if (questionType === 'TRUE_FALSE') options = [
      { option_text: 'True', is_correct: true },
      { option_text: 'False', is_correct: false },
    ];
    else if (!options.length || form.questionType === 'DESCRIPTIVE' || form.questionType === 'TRUE_FALSE') {
      options = [{ option_text: '', is_correct: true }, { option_text: '', is_correct: false }];
    }
    setForm({ ...form, questionType, options });
  };

  const updateOption = (index, key, value) => setForm((current) => ({
    ...current,
    options: current.options.map((option, i) => i === index ? { ...option, [key]: value } : option),
  }));
  const addOption = () => {
    if (form.options.length >= 10) return;
    setForm((current) => ({ ...current, options: [...current.options, { option_text: '', is_correct: false }] }));
  };
  const removeOption = (index) => setForm((current) => ({ ...current, options: current.options.filter((_, i) => i !== index) }));

  const create = async (event) => {
    event.preventDefault();
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const id = await getFacultyApi().createTestQuestion({ ...form, offeringId: data.selectedOfferingId });
      setForm(initialForm);
      setActionMessage(`Question created in your authorized offering question bank (${id}).`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Question was not created.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading the faculty question bank..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Question bank" description="Correct answers are submitted only through the faculty RPC. This page does not share answer keys with Student components.">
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
            <h3>Create question</h3>
            <label>Question type<select className="form-select" value={form.questionType} onChange={(event) => selectQuestionType(event.target.value)}>{QUESTION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
            <label>Question text<textarea className="form-textarea" required maxLength={5000} value={form.questionText} onChange={(event) => setForm({ ...form, questionText: event.target.value })} /></label>
            <label>Difficulty<input className="form-input" value={form.difficulty} onChange={(event) => setForm({ ...form, difficulty: event.target.value })} /></label>
            {form.questionType !== 'DESCRIPTIVE' && (
              <fieldset style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
                <legend>Options and correct answers</legend>
                {form.options.map((option, index) => (
                  <div key={index} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '8px', marginBottom: '8px' }}>
                    <input className="form-input" required value={option.option_text} onChange={(event) => updateOption(index, 'option_text', event.target.value)} aria-label={`Option ${index + 1}`} />
                    <label><input type="checkbox" checked={option.is_correct} onChange={(event) => updateOption(index, 'is_correct', event.target.checked)} /> Correct</label>
                    {form.questionType !== 'TRUE_FALSE' && <button type="button" className="btn btn-sm btn-secondary" disabled={form.options.length <= 2} onClick={() => removeOption(index)}>Remove</button>}
                  </div>
                ))}
                {form.questionType !== 'TRUE_FALSE' && <button type="button" className="btn btn-sm btn-secondary" disabled={form.options.length >= 10} onClick={addOption}>Add option</button>}
              </fieldset>
            )}
            <label>Explanation (optional)<textarea className="form-textarea" value={form.explanation} onChange={(event) => setForm({ ...form, explanation: event.target.value })} /></label>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create question'}</button>
          </form>

          <section className="card">
            <FacultyHeader title="Questions for this offering" description="Question options and answer keys are visible only in this Faculty portal." />
            {!data.questions.length ? <FacultyEmpty>No question-bank records are available for this offering.</FacultyEmpty>
              : data.questions.map((question) => (
                <article key={question.id} style={{ borderBottom: '1px solid #e2e8f0', padding: '10px 0' }}>
                  <strong>{question.question_type} · {question.difficulty}</strong>
                  <p>{question.question_text}</p>
                  {(data.optionsByQuestionId.get(question.id) || []).map((option) => (
                    <p key={option.id} style={{ color: '#64748b', margin: '4px 0' }}>
                      {option.option_number}. {option.option_text}{option.is_correct ? ' · Correct answer' : ''}
                    </p>
                  ))}
                  {question.explanation && <p style={{ color: '#64748b' }}>{question.explanation}</p>}
                  <small>{question.id}</small>
                </article>
              ))}
          </section>
        </>}
    </div>
  );
}
