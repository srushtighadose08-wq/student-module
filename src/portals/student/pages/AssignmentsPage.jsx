import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getStudentApi } from '../../../api/student';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

const ASSIGNMENT_TYPES = ['ASSIGNMENT', 'CASE_STUDY', 'PRACTICAL', 'PROJECT', 'HOMEWORK'];

export function AssignmentsPage() {
  const { currentEnrollment } = useStudentAcademic();
  const termId = currentEnrollment?.academic_term_id || null;
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const { data, error, loading, retry } = useStudentRequest(
    () => getStudentApi().getMyAssignments(termId),
    `assignments:${termId || 'all'}`
  );
  const filtered = useMemo(() => (data || []).filter((assignment) => {
    if (typeFilter !== 'ALL' && assignment.assignment_type !== typeFilter) return false;
    if (subjectFilter !== 'ALL' && assignment.offering_id !== subjectFilter) return false;
    if (statusFilter === 'AVAILABLE') return assignment.can_submit === true;
    if (statusFilter === 'SUBMITTED') return Boolean(assignment.submission_id);
    return true;
  }), [data, statusFilter, subjectFilter, typeFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title="Assignments & Case Studies" description="Published work and submission status returned by the academic backend.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Assignment type">
            <option value="ALL">All types</option>
            {ASSIGNMENT_TYPES.map((type) => <option key={type} value={type}>{type.replace('_', ' ')}</option>)}
          </select>
          <select className="form-select" value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} aria-label="Subject">
            <option value="ALL">All subjects</option>
            {[...new Map((data || []).map((assignment) => [assignment.offering_id, assignment])).values()]
              .map((assignment) => <option key={assignment.offering_id} value={assignment.offering_id}>{assignment.subject_code} · {assignment.subject_name}</option>)}
          </select>
          <select className="form-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Submission status">
            <option value="ALL">All statuses</option>
            <option value="AVAILABLE">Can submit</option>
            <option value="SUBMITTED">Submitted</option>
          </select>
        </div>
      </StudentHeader>

      {loading ? <StudentLoading label="Loading published assignments..." />
        : error ? <StudentError error={error} retry={retry} />
          : !filtered.length ? <StudentEmpty>No published assignments are available for this enrollment.</StudentEmpty>
            : <div className="grid-2">{filtered.map((assignment) => (
              <article className="card" key={assignment.assignment_id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                  <span className="badge badge-info">{assignment.assignment_type.replace('_', ' ')}</span>
                  <span className={`badge ${assignment.submission_status === 'EVALUATED' ? 'badge-success' : assignment.submission_id ? 'badge-warning' : 'badge-info'}`}>
                    {assignment.submission_status || (assignment.can_submit ? 'OPEN' : 'NOT OPEN')}
                  </span>
                </div>
                <h3 style={{ marginTop: '12px' }}>{assignment.title}</h3>
                <p style={{ color: '#64748b', fontSize: '13px', marginTop: '6px' }}>
                  {assignment.subject_code} · {assignment.subject_name} · {assignment.component_type}
                </p>
                {assignment.description && <p style={{ marginTop: '10px' }}>{assignment.description}</p>}
                <div style={{ color: '#475569', fontSize: '12px', marginTop: '12px' }}>
                  Due: {formatDate(assignment.due_at)} · Maximum marks: {assignment.maximum_marks}
                </div>
                <Link className="btn btn-primary" style={{ display: 'inline-flex', marginTop: '14px' }} to={`/student/assignments/${assignment.assignment_id}?term=${assignment.academic_term_id || termId || ''}`}>
                  View assignment
                </Link>
              </article>
            ))}</div>}
    </div>
  );
}

function formatDate(value) {
  if (!value) return 'Not specified';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}
