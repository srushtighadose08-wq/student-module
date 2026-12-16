import React from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { getStudentApi } from '../../../api/student';
import { filterEligibleStudentSubjects, isUuid } from '../../../lib/studentCore';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function SubjectDetailPage() {
  const { subjectId } = useParams();
  const [search] = useSearchParams();
  const termId = search.get('term');
  const { data, error, loading, retry } = useStudentRequest(async () => {
    if (!isUuid(subjectId) || (termId && !isUuid(termId))) return null;
    const subjects = filterEligibleStudentSubjects(await getStudentApi().getMySubjects(termId || null));
    return subjects.filter((item) => item.subject_id === subjectId);
  }, `subject-detail:${subjectId}:${termId || ''}`);

  if (loading) return <StudentLoading label="Loading subject details..." />;
  if (error) return <StudentError error={error} retry={retry} />;
  if (!data?.length) return <StudentEmpty>This subject is not available in your authorized enrollment.</StudentEmpty>;

  const subject = data[0];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title={`${subject.subject_code} · ${subject.subject_name}`} description={subject.description || 'Subject details supplied by the academic catalogue.'} />
      <div className="grid-3">
        {data.map((component) => (
          <section className="card" key={component.offering_id}>
            <strong>{component.component_type}</strong>
            <p>{component.credits ?? 'Credits not specified'} credits · {component.weekly_hours ?? 'Hours not specified'} weekly hours</p>
            {component.faculty?.length
              ? <p style={{ marginTop: '8px' }}>Faculty: {component.faculty.map((person) => person.full_name).join(', ')}</p>
              : <p style={{ color: '#64748b', marginTop: '8px' }}>Faculty information is not available for this offering.</p>}
          </section>
        ))}
      </div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <Link className="btn btn-primary" to={`/student/curriculum/${subject.subject_id}?term=${subject.academic_term_id}`}>View curriculum</Link>
        <Link className="btn btn-secondary" to={`/student/materials/${subject.subject_id}?term=${subject.academic_term_id}`}>Study materials</Link>
      </div>
    </div>
  );
}
