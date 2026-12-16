import React, { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { getStudentApi } from '../../../api/student';
import { filterEligibleStudentSubjects, normalizeExternalUrl } from '../../../lib/studentCore';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function StudyMaterialsPage() {
  const { currentEnrollment } = useStudentAcademic();
  const { subjectId: routeSubjectId } = useParams();
  const [search] = useSearchParams();
  const [selectedSubjectId, setSelectedSubjectId] = useState(routeSubjectId || '');
  const [componentFilter, setComponentFilter] = useState('ALL');
  const termId = search.get('term') || currentEnrollment?.academic_term_id || '';
  const subjectsState = useStudentRequest(
    async () => filterEligibleStudentSubjects(await getStudentApi().getMySubjects(termId || null)),
    `materials-subjects:${termId}`
  );
  const allSelectedOfferings = (subjectsState.data || []).filter((subject) => subject.subject_id === selectedSubjectId);
  const selectedOfferings = allSelectedOfferings.filter((subject) => componentFilter === 'ALL' || subject.component_type === componentFilter);
  const materialsState = useStudentRequest(
    () => selectedOfferings.length ? getStudentApi().getStudyMaterials(selectedOfferings) : Promise.resolve([]),
    `materials:${selectedSubjectId}:${termId}`
  );

  if (subjectsState.loading) return <StudentLoading label="Loading enrolled subjects..." />;
  if (subjectsState.error) return <StudentError error={subjectsState.error} retry={subjectsState.retry} />;
  if (routeSubjectId && !subjectsState.data.some((subject) => subject.subject_id === routeSubjectId)) {
    return <StudentEmpty>This subject is not available in your authorized enrollment.</StudentEmpty>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title="Study Materials" description="Published subject resources, accessed through authorized RLS and private storage." />
      <select className="form-select" value={selectedSubjectId} onChange={(event) => setSelectedSubjectId(event.target.value)} aria-label="Subject">
        <option value="">Select a subject</option>
        {subjectsState.data.map((subject) => (
          <option key={subject.offering_id} value={subject.subject_id}>{subject.subject_code} · {subject.subject_name} · {subject.component_type}</option>
        ))}
      </select>
      {selectedSubjectId && (
        <select className="form-select" value={componentFilter} onChange={(event) => setComponentFilter(event.target.value)} aria-label="Subject component">
          <option value="ALL">All components</option>
          {[...new Set(allSelectedOfferings.map((subject) => subject.component_type))].map((component) => (
            <option key={component} value={component}>{component}</option>
          ))}
        </select>
      )}
      {materialsState.loading ? <StudentLoading label="Loading published materials..." />
        : materialsState.error ? <StudentError error={materialsState.error} retry={materialsState.retry} />
          : !selectedSubjectId ? <StudentEmpty>Select a subject to browse its materials.</StudentEmpty>
            : !materialsState.data.length ? <StudentEmpty>No published materials are available for this subject yet.</StudentEmpty>
              : materialsState.data.map((material) => (
                <MaterialCard key={material.id} material={material} />
              ))}
    </div>
  );
}

function MaterialCard({ material }) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const openMaterial = async () => {
    setError('');
    try {
      setLoading(true);
      let resourceUrl = material.external_url ? normalizeExternalUrl(material.external_url) : null;
      if (!resourceUrl && material.storage_path) {
        resourceUrl = await getStudentApi().createSignedUrl('study-materials', material.storage_path);
      }
      if (!resourceUrl) throw new Error('No file or external resource is attached.');
      window.open(resourceUrl, '_blank', 'noopener,noreferrer');
    } catch (requestError) {
      setError(requestError.message || 'Unable to open this resource.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <article className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'flex-start' }}>
        <div>
          <h3>{material.title}</h3>
          <p style={{ color: '#64748b', fontSize: '12px' }}>{material.material_type} · {formatPublicationDate(material.published_at)}</p>
        </div>
        <button type="button" className="btn btn-sm btn-primary" disabled={loading} onClick={openMaterial}>
          {loading ? 'Preparing...' : 'Open resource'}
        </button>
      </div>
      {material.description && <p style={{ marginTop: '8px' }}>{material.description}</p>}
      {material.content_text && <p style={{ marginTop: '8px', whiteSpace: 'pre-wrap' }}>{material.content_text}</p>}
      {error && <div role="alert" className="alert alert-danger" style={{ marginTop: '10px' }}>{error}</div>}
    </article>
  );
}

function formatPublicationDate(value) {
  if (!value) return 'Publication date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Publication date unavailable' : date.toLocaleDateString();
}
