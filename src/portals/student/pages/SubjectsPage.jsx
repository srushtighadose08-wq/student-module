import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { filterEligibleStudentSubjects } from '../../../lib/studentCore';
import { getStudentApi } from '../../../api/student';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function SubjectsPage() {
  const { currentEnrollment, enrollments } = useStudentAcademic();
  const [termId, setTermId] = useState('');
  const selectedTermId = termId || currentEnrollment?.academic_term_id || '';
  const { data, error, loading, retry } = useStudentRequest(
    async () => filterEligibleStudentSubjects(await getStudentApi().getMySubjects(selectedTermId || null)),
    `subjects:${selectedTermId}`
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <StudentHeader title="My Subjects" description="Current and historical subject offerings from your authorized enrollments.">
        <select className="form-select" value={selectedTermId} onChange={(event) => setTermId(event.target.value)} aria-label="Academic term">
          <option value="">Current active enrollment</option>
          {uniqueTerms(enrollments).map((enrollment) => (
            <option key={enrollment.academic_term_id} value={enrollment.academic_term_id}>
              {enrollment.academic_year} · {enrollment.academic_term} · {enrollment.status}
            </option>
          ))}
        </select>
      </StudentHeader>

      {loading ? <StudentLoading /> : error ? <StudentError error={error} retry={retry} /> : !data.length
        ? <StudentEmpty>No subjects are available for this enrollment.</StudentEmpty>
        : <div className="grid-3">{data.map((subject) => (
          <Link
            key={`${subject.offering_id}:${subject.academic_term_id}`}
            to={`/student/subjects/${subject.subject_id}?term=${subject.academic_term_id}`}
            className="card"
            style={{ color: 'inherit', textDecoration: 'none' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <strong>{subject.subject_name}</strong>
              <span className="badge badge-info">{subject.subject_code}</span>
            </div>
            <p style={{ color: '#64748b', fontSize: '12px', marginTop: '8px' }}>
              {subject.component_type} · Semester {subject.semester} · {subject.credits} credits
            </p>
            {subject.faculty?.length > 0 && (
              <p style={{ color: '#64748b', fontSize: '12px', marginTop: '6px' }}>
                Faculty: {subject.faculty.map((person) => person.full_name).join(', ')}
              </p>
            )}
            {subject.is_elective && <small style={{ color: '#047857' }}>Backend-authorized elective</small>}
          </Link>
        ))}</div>}
    </div>
  );
}

function uniqueTerms(enrollments) {
  return [...new Map(enrollments.map((enrollment) => [enrollment.academic_term_id, enrollment])).values()];
}
