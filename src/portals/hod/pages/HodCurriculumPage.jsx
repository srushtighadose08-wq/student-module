import React, { useState } from 'react';
import { getHodApi } from '../../../api/hod';
import { useAuth } from '../../../context/AuthContext';
import { useHodRequest } from '../useHodRequest';
import { HodEmpty, HodError, HodHeader, HodLoading } from './HodPageStates';

export function HodCurriculumPage() {
  const { account } = useAuth();
  const [subjectId, setSubjectId] = useState('');
  const [unitForm, setUnitForm] = useState({ number: '', title: '', description: '', hours: '' });
  const [topicForms, setTopicForms] = useState({});
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const { data, error, loading, retry } = useHodRequest(async () => {
    const api = getHodApi();
    const subjects = await api.getDepartmentSubjects();
    const uniqueSubjects = subjects.filter((item, index, list) => (
      list.findIndex((entry) => entry.subject_id === item.subject_id) === index
    ));
    const selectedSubjectId = subjectId || uniqueSubjects.find((item) => item.is_active)?.subject_id || '';
    const curriculum = selectedSubjectId ? await api.getCurriculum(selectedSubjectId) : [];
    return { subjects: uniqueSubjects, selectedSubjectId, curriculum };
  }, `hod-curriculum:${account?.department_id}:${subjectId}`);

  const mutate = async (label, operation) => {
    setBusy(label);
    setActionError('');
    try {
      await operation(getHodApi());
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Curriculum update failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <HodLoading label="Loading subject-level curriculum..." />;
  if (error && !data) return <HodError error={error} retry={retry} />;
  const subjects = data?.subjects || [];
  const curriculum = data?.curriculum || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <HodHeader title="Curriculum management" description="Curriculum is subject-level. Units, topics and publication use only the authorized curriculum RPCs." >
        <select className="form-select" value={subjectId || data?.selectedSubjectId || ''} onChange={(event) => setSubjectId(event.target.value)} aria-label="Subject">
          <option value="">Select a subject</option>
          {subjects.map((subject) => <option key={subject.subject_id} value={subject.subject_id}>{subject.subject_code} · {subject.subject_name}</option>)}
        </select>
      </HodHeader>
      {error && <HodError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {!subjects.length ? <HodEmpty>No department subjects are available for curriculum management.</HodEmpty>
        : <section className="card">
          <HodHeader title="Add curriculum unit" description="Unit numbers and fields are validated by create_curriculum_unit." />
          <form onSubmit={(event) => {
            event.preventDefault();
            mutate('unit', () => getHodApi().createCurriculumUnit({
              subjectId: subjectId || data.selectedSubjectId,
              unitNumber: unitForm.number,
              title: unitForm.title.trim(),
              description: unitForm.description.trim(),
              estimatedHours: unitForm.hours,
            }));
          }} style={formGrid}>
            <label>Unit number<input className="form-input" required type="number" min="1" step="1" value={unitForm.number} onChange={(event) => setUnitForm({ ...unitForm, number: event.target.value })} /></label>
            <label>Title<input className="form-input" required maxLength={255} value={unitForm.title} onChange={(event) => setUnitForm({ ...unitForm, title: event.target.value })} /></label>
            <label>Description<textarea className="form-textarea" value={unitForm.description} onChange={(event) => setUnitForm({ ...unitForm, description: event.target.value })} /></label>
            <label>Estimated hours (optional)<input className="form-input" type="number" min="0" step="0.25" value={unitForm.hours} onChange={(event) => setUnitForm({ ...unitForm, hours: event.target.value })} /></label>
            <button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !(subjectId || data?.selectedSubjectId)}>Add unit</button>
          </form>
        </section>}
      {subjects.length > 0 && !curriculum.length ? <HodEmpty>No curriculum units exist for this subject yet.</HodEmpty>
        : curriculum.map((unit) => {
          const form = topicForms[unit.id] || { number: '', title: '', description: '' };
          return <section className="card" key={unit.id}>
            <HodHeader title={`Unit ${unit.unit_number}: ${unit.title}`} description={`${unit.status}${unit.estimated_hours == null ? '' : ` · ${unit.estimated_hours} estimated hours`}`}>
              {unit.status !== 'PUBLISHED' && <button type="button" className="btn btn-sm btn-secondary" disabled={Boolean(busy)} onClick={() => {
                if (!window.confirm(`Publish curriculum unit ${unit.unit_number}? The database may publish its draft topics with the unit.`)) return;
                mutate(`publish:${unit.id}`, (api) => api.publishCurriculumUnit(unit.id));
              }}>Publish unit</button>}
            </HodHeader>
            {unit.description && <p style={{ marginTop: '6px' }}>{unit.description}</p>}
            {!unit.topics.length ? <p style={{ color: '#64748b', margin: '10px 0' }}>No topics are available in this unit.</p>
              : <ol style={{ marginTop: '10px' }}>{unit.topics.map((topic) => <li key={topic.id} style={{ padding: '4px 0' }}><strong>{topic.topic_number}. {topic.title}</strong> · {topic.status}{topic.description && <p>{topic.description}</p>}</li>)}</ol>}
            <form onSubmit={(event) => {
              event.preventDefault();
              mutate(`topic:${unit.id}`, (api) => api.createCurriculumTopic({
                unitId: unit.id,
                topicNumber: form.number,
                title: form.title.trim(),
                description: form.description.trim(),
              }));
            }} style={formGrid}>
              <label>Topic number<input className="form-input" required type="number" min="1" step="1" value={form.number} onChange={(event) => setTopicForms({ ...topicForms, [unit.id]: { ...form, number: event.target.value } })} /></label>
              <label>Topic title<input className="form-input" required maxLength={255} value={form.title} onChange={(event) => setTopicForms({ ...topicForms, [unit.id]: { ...form, title: event.target.value } })} /></label>
              <label>Description<textarea className="form-textarea" value={form.description} onChange={(event) => setTopicForms({ ...topicForms, [unit.id]: { ...form, description: event.target.value } })} /></label>
              <button type="submit" className="btn btn-secondary" disabled={Boolean(busy) || unit.status === 'ARCHIVED'}>Add topic</button>
            </form>
          </section>;
        })}
    </div>
  );
}

const formGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px', marginTop: '12px', alignItems: 'end' };
