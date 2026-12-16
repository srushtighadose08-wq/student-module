import React, { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { getStudentApi } from '../../../api/student';
import { filterEligibleStudentSubjects, isUuid } from '../../../lib/studentCore';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function CurriculumPage() {
  const { subjectId: routeSubjectId } = useParams();
  const [search] = useSearchParams();
  const termId = search.get('term');
  const { currentEnrollment } = useStudentAcademic();
  const selectedTerm = termId || currentEnrollment?.academic_term_id || '';
  const [selectedSubjectId, setSelectedSubjectId] = useState(routeSubjectId || '');
  const subjectState = useStudentRequest(
    async () => filterEligibleStudentSubjects(await getStudentApi().getMySubjects(selectedTerm || null)),
    `curriculum-subjects:${selectedTerm}`
  );
  const activeSubjectId = routeSubjectId || selectedSubjectId;
  const curriculumState = useStudentRequest(
    () => activeSubjectId && isUuid(activeSubjectId)
      ? getStudentApi().getCurriculum(activeSubjectId)
      : Promise.resolve([]),
    `curriculum:${activeSubjectId}`
  );

  if (subjectState.loading) return <StudentLoading label="Loading eligible subjects..." />;
  if (subjectState.error) return <StudentError error={subjectState.error} retry={subjectState.retry} />;
  const subjects = subjectState.data;
  const selectedSubject = subjects.find((subject) => subject.subject_id === activeSubjectId);
  if (activeSubjectId && !selectedSubject) {
    return <StudentEmpty>This subject is not available in your authorized enrollment.</StudentEmpty>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title="Curriculum & Syllabus" description="Published curriculum units and topics for your enrolled subjects." />
      <select className="form-select" value={activeSubjectId} onChange={(event) => setSelectedSubjectId(event.target.value)} aria-label="Subject">
        <option value="">Select a subject</option>
        {subjects.map((subject) => (
          <option key={subject.offering_id} value={subject.subject_id}>{subject.subject_code} · {subject.subject_name} · {subject.component_type}</option>
        ))}
      </select>
      {curriculumState.loading ? <StudentLoading label="Loading published curriculum..." />
        : curriculumState.error ? <StudentError error={curriculumState.error} retry={curriculumState.retry} />
          : !activeSubjectId ? <StudentEmpty>Select a subject to view its published curriculum.</StudentEmpty>
            : !curriculumState.data.length ? <StudentEmpty>No published curriculum is available for this subject yet.</StudentEmpty>
              : curriculumState.data.map((unit) => (
                <section key={unit.id} className="card">
                  <h3>Unit {unit.unit_number}: {unit.title}</h3>
                  {unit.description && <p>{unit.description}</p>}
                  {unit.estimated_hours !== null && <small>{unit.estimated_hours} estimated hours</small>}
                  {unit.topics.length ? (
                    <ol style={{ marginTop: '12px' }}>
                      {unit.topics.map((topic) => <li key={topic.id}><strong>{topic.topic_number}. {topic.title}</strong>{topic.description && <div>{topic.description}</div>}</li>)}
                    </ol>
                  ) : <p style={{ color: '#64748b', marginTop: '10px' }}>No published topics are available in this unit.</p>}
                </section>
              ))}
    </div>
  );
}
