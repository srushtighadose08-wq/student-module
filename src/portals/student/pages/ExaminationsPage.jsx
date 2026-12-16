import React, { useState } from 'react';
import { getStudentApi } from '../../../api/student';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

export function ExaminationsPage() {
  const { currentEnrollment, enrollments } = useStudentAcademic();
  const [termId, setTermId] = useState('');
  const selectedTermId = termId === 'ALL' ? null : termId || currentEnrollment?.academic_term_id || null;
  const { data, error, loading, retry } = useStudentRequest(async () => {
    const api = getStudentApi();
    const [examinations, results] = await Promise.all([
      api.getUpcomingExaminations(selectedTermId),
      api.getMyExamResults(selectedTermId),
    ]);
    return { examinations, results };
  }, `exams:${selectedTermId || 'all'}`);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title="Examinations & Published Results" description="Schedules and results are restricted to backend-published records. No unofficial GPA is calculated.">
        <select className="form-select" value={termId === 'ALL' ? 'ALL' : termId || currentEnrollment?.academic_term_id || ''} onChange={(event) => setTermId(event.target.value)} aria-label="Academic term">
          <option value="ALL">All published results</option>
          {[...new Map(enrollments.map((enrollment) => [enrollment.academic_term_id, enrollment])).values()]
            .map((enrollment) => <option key={enrollment.academic_term_id} value={enrollment.academic_term_id}>{enrollment.academic_year} · {enrollment.academic_term}</option>)}
        </select>
      </StudentHeader>

      {loading ? <StudentLoading label="Loading published examination records..." />
        : error ? <StudentError error={error} retry={retry} />
          : <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <ExaminationList title="Upcoming published examination schedule" rows={data.examinations} />
            <ResultList rows={data.results} />
          </div>}
    </div>
  );
}

function ExaminationList({ title, rows }) {
  return (
    <section className="card">
      <h3>{title}</h3>
      {!rows.length ? <StudentEmpty>No published examinations are scheduled for this enrollment.</StudentEmpty>
        : <div className="table-container"><table className="custom-table">
          <thead><tr><th>Date</th><th>Subject</th><th>Exam</th><th>Type</th><th>Time</th><th>Venue</th><th>Maximum</th><th>Passing</th></tr></thead>
          <tbody>{rows.map((exam) => (
            <tr key={exam.id}>
              <td>{formatDate(exam.exam_date)}</td>
              <td>{exam.subject?.subject_code} · {exam.subject?.subject_name}</td>
              <td>{exam.title}</td>
              <td>{exam.exam_type}</td>
              <td>{exam.start_time || '—'}{exam.end_time ? `–${exam.end_time}` : ''}</td>
              <td>{exam.venue || '—'}</td>
              <td>{exam.maximum_marks}</td>
              <td>{exam.passing_marks}</td>
            </tr>
          ))}</tbody>
        </table></div>}
    </section>
  );
}

function ResultList({ rows }) {
  return (
    <section className="card">
      <h3>Published marks and results</h3>
      {!rows.length ? <StudentEmpty>No examination marks have been published for this enrollment.</StudentEmpty>
        : <div className="table-container"><table className="custom-table">
          <thead><tr><th>Date</th><th>Subject</th><th>Examination</th><th>Type</th><th>Marks</th><th>Maximum</th><th>Passing</th><th>Result</th><th>Remarks</th></tr></thead>
          <tbody>{rows.map((result) => (
            <tr key={result.examination_id}>
              <td>{formatDate(result.exam_date)}</td>
              <td>{result.subject_code} · {result.subject_name}</td>
              <td>{result.title}</td>
              <td>{result.exam_type}</td>
              <td>{result.is_absent ? 'Absent' : result.marks_obtained}</td>
              <td>{result.maximum_marks}</td>
              <td>{result.passing_marks}</td>
              <td>{result.result}</td>
              <td>{result.remarks || '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>}
    </section>
  );
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}
