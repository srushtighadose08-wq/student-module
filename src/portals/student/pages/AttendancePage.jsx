import React, { useMemo, useState } from 'react';
import { getStudentApi } from '../../../api/student';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

const COMPONENTS = ['THEORY', 'PRACTICAL', 'TUTORIAL'];

export function AttendancePage() {
  const { currentEnrollment, enrollments } = useStudentAcademic();
  const [termId, setTermId] = useState('');
  const [componentFilter, setComponentFilter] = useState('ALL');
  const selectedTermId = termId === 'ALL' ? null : termId || currentEnrollment?.academic_term_id || null;
  const { data, error, loading, retry } = useStudentRequest(
    () => getStudentApi().getMyAttendance(selectedTermId, enrollments),
    `attendance:${selectedTermId || 'all'}`
  );
  const sessions = useMemo(() => (data?.sessions || []).filter(
    (session) => componentFilter === 'ALL' || session.component_type === componentFilter
  ), [data, componentFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <StudentHeader title="Attendance" description="Only finalized sessions and attendance records visible under your enrollment are shown.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId === 'ALL' ? 'ALL' : termId || currentEnrollment?.academic_term_id || ''} onChange={(event) => setTermId(event.target.value)} aria-label="Academic term">
            <option value="ALL">All enrollments</option>
            {uniqueTerms(enrollments).map((enrollment) => <option key={enrollment.academic_term_id} value={enrollment.academic_term_id}>{enrollment.academic_year} · {enrollment.academic_term}</option>)}
          </select>
          <select className="form-select" value={componentFilter} onChange={(event) => setComponentFilter(event.target.value)} aria-label="Attendance component">
            <option value="ALL">All components</option>
            {COMPONENTS.map((component) => <option key={component} value={component}>{component}</option>)}
          </select>
        </div>
      </StudentHeader>

      {loading ? <StudentLoading label="Loading finalized attendance..." />
        : error ? <StudentError error={error} retry={retry} />
          : <AttendanceResults summary={data.summary.filter((item) => componentFilter === 'ALL' || item.component_type === componentFilter)} sessions={sessions} />}
    </div>
  );
}

function AttendanceResults({ summary, sessions }) {
  const visibleSummary = summary;
  return (
    <>
      {visibleSummary.length ? <div className="grid-3">{visibleSummary.map((item) => (
        <article className="card" key={`${item.offering_id}:${item.component_type}`}>
          <strong>{item.subject_code} · {item.subject_name}</strong>
          <p style={{ color: '#64748b', marginTop: '6px' }}>{item.component_type}</p>
          <p style={{ marginTop: '10px' }}>Attendance: {item.attendance_percentage === null ? '—' : `${item.attendance_percentage}%`}</p>
          <small>{item.present_sessions} present · {item.absent_sessions} absent · {item.late_sessions} late · {item.excused_sessions} excused</small>
        </article>
      ))}</div> : <StudentEmpty>No finalized attendance sessions have been recorded for these enrollments.</StudentEmpty>}

      {sessions.length > 0 && (
        <section className="card">
          <h3>Finalized session records</h3>
          <div className="table-container">
            <table className="custom-table">
              <thead><tr><th>Date</th><th>Subject</th><th>Component</th><th>Session</th><th>Status</th><th>Recorded at</th><th>Remarks</th></tr></thead>
              <tbody>{sessions.map((record) => (
                <tr key={record.id}>
                  <td>{formatDate(record.session_date)}</td>
                  <td>{record.subject_name || 'Subject details unavailable'}</td>
                  <td>{record.component_type || '—'}</td>
                  <td>{record.topic || '—'}{record.start_time ? ` · ${record.start_time}` : ''}</td>
                  <td>{record.status}</td>
                  <td>{formatDate(record.marked_at)}</td>
                  <td>{record.remarks || '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function uniqueTerms(enrollments) {
  return [...new Map(enrollments.map((enrollment) => [enrollment.academic_term_id, enrollment])).values()];
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
