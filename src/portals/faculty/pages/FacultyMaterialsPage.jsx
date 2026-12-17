import React, { useState } from 'react';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { MATERIAL_TYPES } from '../../../lib/facultyCore';
import { getSafeExternalUrl } from '../../../lib/studentCore';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';

const initialForm = {
  title: '',
  materialType: 'NOTE',
  description: '',
  contentText: '',
  externalUrl: '',
  unitId: '',
  topicId: '',
  file: null,
};

export function FacultyMaterialsPage() {
  const { user } = useAuth();
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [form, setForm] = useState(initialForm);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const terms = await api.getAcademicTerms();
    const selectedTermId = termId || terms.find((term) => term.status === 'ACTIVE')?.id || null;
    const allocations = await api.getMyFacultyAllocations(selectedTermId);
    const selectedOfferingId = allocations.some((item) => item.offering_id === offeringId)
      ? offeringId
      : allocations[0]?.offering_id || '';
    const [materials, curriculum] = selectedOfferingId
      ? await Promise.all([
        api.getStudyMaterials([selectedOfferingId]),
        api.getCurriculum(allocations.find((item) => item.offering_id === selectedOfferingId)?.subject_id),
      ])
      : [[], []];
    return { terms, selectedTermId, allocations, selectedOfferingId, materials, curriculum };
  }, `faculty-materials:${termId}:${offeringId}`);

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const create = async (event) => {
    event.preventDefault();
    if (!data?.selectedOfferingId) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const id = await getFacultyApi().createStudyMaterial({
        ...form,
        offeringId: data.selectedOfferingId,
        unitId: form.unitId || null,
        topicId: form.topicId || null,
      });
      setForm(initialForm);
      setActionMessage(`Draft material created (${id}).`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The material was not created.');
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (material, status) => {
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      await getFacultyApi().setStudyMaterialStatus(material.id, status);
      setActionMessage(`Material status changed to ${status}.`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Material status could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (material) => {
    setActionError('');
    try {
      const url = await getFacultyApi().createSignedUrl('study-materials', material.storage_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (requestError) {
      setActionError(requestError.message || 'The private file could not be opened.');
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading study materials..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;

  const selectedOffering = data?.allocations?.find((item) => item.offering_id === data.selectedOfferingId);
  const topics = data?.curriculum?.flatMap((unit) => unit.topics.map((topic) => ({ ...topic, unit_id: unit.id, unit_title: unit.title }))) || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <FacultyHeader title="Study materials" description="Create and publish materials only for your authorized teaching allocations. Editing and deletion are not provided by the current RPC contract.">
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
            <h3>Create material · {selectedOffering?.subject_code} {selectedOffering?.component_type}</h3>
            <label>Title<input className="form-input" required maxLength={500} value={form.title} onChange={(event) => updateForm('title', event.target.value)} /></label>
            <label>Material type<select className="form-select" value={form.materialType} onChange={(event) => updateForm('materialType', event.target.value)}>{MATERIAL_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
            <label>Description<textarea className="form-textarea" maxLength={4000} value={form.description} onChange={(event) => updateForm('description', event.target.value)} /></label>
            <label>Text content (optional)<textarea className="form-textarea" value={form.contentText} onChange={(event) => updateForm('contentText', event.target.value)} /></label>
            <label>External link (optional)<input className="form-input" type="url" value={form.externalUrl} onChange={(event) => updateForm('externalUrl', event.target.value)} /></label>
            <label>Private attachment (optional)<input className="form-input" type="file" onChange={(event) => updateForm('file', event.target.files?.[0] || null)} /></label>
            {data.curriculum.length > 0 && (
              <>
                <label>Published unit (optional)<select className="form-select" value={form.unitId} onChange={(event) => { updateForm('unitId', event.target.value); updateForm('topicId', ''); }}><option value="">No unit</option>{data.curriculum.map((unit) => <option key={unit.id} value={unit.id}>{unit.unit_number}. {unit.title}</option>)}</select></label>
                {form.unitId && <label>Published topic (optional)<select className="form-select" value={form.topicId} onChange={(event) => updateForm('topicId', event.target.value)}><option value="">No topic</option>{topics.filter((topic) => topic.unit_id === form.unitId).map((topic) => <option key={topic.id} value={topic.id}>{topic.topic_number}. {topic.title}</option>)}</select></label>}
              </>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create draft'}</button>
          </form>
          <section className="card">
            <FacultyHeader title="Authorized materials" description="Private files open through short-lived signed URLs." />
            {!data.materials.length ? <FacultyEmpty>No materials are available for this offering.</FacultyEmpty>
              : <div style={{ display: 'grid', gap: '10px', marginTop: '12px' }}>
                {data.materials.map((material) => (
                  <article key={material.id} style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
                    <strong>{material.title}</strong>
                    <p style={{ color: '#64748b', fontSize: '13px' }}>{material.material_type} · {material.status}</p>
                    {material.description && <p>{material.description}</p>}
                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                      {material.storage_path && <button className="btn btn-sm btn-secondary" type="button" onClick={() => openFile(material)}>Open private file</button>}
                      {material.external_url && <SafeMaterialLink value={material.external_url} />}
                      {material.created_by === user?.id && material.status === 'DRAFT' && <button className="btn btn-sm btn-primary" type="button" disabled={busy} onClick={() => updateStatus(material, 'PUBLISHED')}>Publish</button>}
                      {material.created_by === user?.id && material.status !== 'ARCHIVED' && <button className="btn btn-sm btn-secondary" type="button" disabled={busy} onClick={() => updateStatus(material, 'ARCHIVED')}>Archive</button>}
                    </div>
                  </article>
                ))}
              </div>}
          </section>
        </>}
    </div>
  );
}

function SafeMaterialLink({ value }) {
  const url = getSafeExternalUrl(value);
  return url
    ? <a className="btn btn-sm btn-secondary" href={url} target="_blank" rel="noopener noreferrer">Open link</a>
    : <span role="alert">External link unavailable.</span>;
}
