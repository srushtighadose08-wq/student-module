import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { getStudentApi } from '../../../api/student';
import { useStudentAcademic } from '../StudentAcademicContext';
import { useStudentRequest } from '../useStudentRequest';
import { StudentEmpty, StudentError, StudentHeader, StudentLoading } from './StudentPageStates';

function totalAttendance(summary) {
  const totals = summary.reduce((result, item) => ({
    present: result.present + Number(item.present_sessions || 0),
    absent: result.absent + Number(item.absent_sessions || 0),
    late: result.late + Number(item.late_sessions || 0),
  }), { present: 0, absent: 0, late: 0 });
  const denominator = totals.present + totals.absent + totals.late;
  return denominator
    ? Number((((totals.present + totals.late) / denominator) * 100).toFixed(2))
    : null;
}

export function StudentDashboardPage() {
  const { user } = useAuth();
  const academic = useStudentAcademic();

  if (academic.loading) return <StudentLoading label="Loading your enrollment..." />;
  if (academic.error) return <StudentError error={academic.error} retry={academic.refresh} />;

  return <StudentDashboardData user={user} enrollments={academic.enrollments} currentEnrollment={academic.currentEnrollment} />;
}

function StudentDashboardData({ user, enrollments, currentEnrollment }) {
  const termId = currentEnrollment?.academic_term_id || null;
  const cacheKey = `student-dashboard:${termId || 'none'}:${enrollments.length}`;
  const { data, error, loading, retry } = useStudentRequest(
    () => getStudentApi().getMyDashboard(enrollments),
    cacheKey
  );

  if (loading) return <StudentLoading label="Loading your academic workspace..." />;
  if (error) return <StudentError error={error} retry={retry} />;

  const attendancePercentage = totalAttendance(data.attendance.summary);
  const pendingAssignments = data.assignments.filter((item) => item.can_submit === true).length;
  const exams = data.examinations.filter((item) => item.exam_date >= new Date().toISOString().slice(0, 10));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{
        background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
        borderRadius: '16px',
        padding: '24px 28px',
        color: '#ffffff',
        boxShadow: '0 10px 20px -5px rgba(16, 185, 129, 0.3)',
      }}>
        <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px' }}>Welcome back</div>
        <h2 style={{ fontSize: '24px', fontWeight: 800, marginTop: '4px' }}>{user?.fullName || 'Student'}</h2>
        <p style={{ fontSize: '13px', opacity: 0.9, marginTop: '4px' }}>
          {currentEnrollment
            ? `${currentEnrollment.department} · ${currentEnrollment.program} · Semester ${currentEnrollment.semester} · ${currentEnrollment.division} · Roll ${currentEnrollment.roll_number}`
            : 'No active enrollment is available.'}
        </p>
        {currentEnrollment && (
          <p style={{ fontSize: '12px', opacity: 0.9, marginTop: '4px' }}>
            {currentEnrollment.academic_year} · {currentEnrollment.academic_term} · {currentEnrollment.status}
          </p>
        )}
      </div>

      <div className="grid-3">
        <SummaryCard label="Enrolled subjects" value={data.subjects.length} href="/student/subjects" />
        <SummaryCard label="Assignments available to submit" value={pendingAssignments} href="/student/assignments" />
        <SummaryCard label="Overall finalized attendance" value={attendancePercentage === null ? '—' : `${attendancePercentage}%`} href="/student/attendance" />
        <SummaryCard label="Upcoming published examinations" value={exams.length} href="/student/exams" />
        <SummaryCard label="Online tests available" value={data.tests.length} href="/student/tests" />
        <SummaryCard label="Enrollment history" value={enrollments.length} href="/student/subjects" />
      </div>

      <section className="card">
        <StudentHeader title="My Subjects" description="Subjects authorized for your enrollment." />
        {data.subjects.length ? (
          <div className="grid-3" style={{ marginTop: '14px' }}>
            {data.subjects.slice(0, 6).map((subject) => (
              <Link key={subject.offering_id} to={`/student/subjects/${subject.subject_id}?term=${subject.academic_term_id}`} className="card" style={{ textDecoration: 'none' }}>
                <strong>{subject.subject_code} · {subject.subject_name}</strong>
                <div style={{ color: '#64748b', fontSize: '12px', marginTop: '6px' }}>
                  {subject.component_type} · {subject.credits} credits
                </div>
              </Link>
            ))}
          </div>
        ) : <StudentEmpty>No subjects are configured for this enrollment yet.</StudentEmpty>}
      </section>

      <div className="grid-2">
        <section className="card">
          <StudentHeader title="Assignments requiring attention" />
          {data.assignments.filter((item) => item.can_submit === true).length ? data.assignments
            .filter((item) => item.can_submit === true)
            .slice(0, 5)
            .map((item) => (
              <article key={item.assignment_id} style={{ borderTop: '1px solid #f1f5f9', padding: '12px 0' }}>
                <Link to={`/student/assignments/${item.assignment_id}`}><strong>{item.title}</strong></Link>
                <div style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>
                  {item.subject_code} · Due {formatDate(item.due_at)}
                </div>
              </article>
            )) : <StudentEmpty>No assignments are currently available to submit.</StudentEmpty>}
        </section>
        <section className="card">
          <StudentHeader title="Upcoming examinations" />
          {exams.length ? exams.slice(0, 5).map((exam) => (
            <article key={exam.id} style={{ borderTop: '1px solid #f1f5f9', padding: '12px 0' }}>
              <strong>{exam.title}</strong>
              <div style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>
                {exam.subject?.subject_code} · {formatDate(exam.exam_date)}
              </div>
            </article>
          )) : <StudentEmpty>No published examinations are scheduled.</StudentEmpty>}
        </section>
      </div>

      <section className="card">
        <StudentHeader title="Attendance by subject and component" />
        {data.attendance.summary.length ? (
          <div className="grid-3" style={{ marginTop: '12px' }}>
            {data.attendance.summary.map((item) => (
              <div key={`${item.offering_id}:${item.component_type}`} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
                <strong>{item.subject_code} · {item.subject_name}</strong>
                <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>{item.component_type}</p>
                <p style={{ marginTop: '6px' }}>{item.attendance_percentage === null ? '—' : `${item.attendance_percentage}%`}</p>
              </div>
            ))}
          </div>
        ) : <StudentEmpty>No finalized attendance sessions have been recorded.</StudentEmpty>}
      </section>

      <div className="grid-2">
        <section className="card">
          <StudentHeader title="Recent announcements" />
          {data.announcements.length ? data.announcements.slice(0, 5).map((item) => (
            <article key={item.id} style={{ borderTop: '1px solid #f1f5f9', padding: '12px 0' }}>
              <strong>{item.title}</strong>
              <p style={{ fontSize: '13px', color: '#475569', marginTop: '4px' }}>{item.message}</p>
              <small style={{ color: '#64748b' }}>{item.author_name} · {formatDate(item.published_at)}</small>
            </article>
          )) : <StudentEmpty>No announcements are currently published for your account.</StudentEmpty>}
        </section>

        <section className="card">
          <StudentHeader title="Upcoming calendar events" />
          {data.calendar.filter((event) => !event.is_cancelled).length ? data.calendar.filter((event) => !event.is_cancelled).slice(0, 5).map((event) => (
            <article key={event.event_id} style={{ borderTop: '1px solid #f1f5f9', padding: '12px 0' }}>
              <strong>{event.title}</strong>
              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                {formatDate(event.starts_at)} · {event.event_type}{event.location ? ` · ${event.location}` : ''}
              </div>
            </article>
          )) : <StudentEmpty>No events are scheduled in the next 30 days.</StudentEmpty>}
        </section>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, href }) {
  return (
    <Link to={href} className="card" style={{ textDecoration: 'none' }}>
      <div style={{ color: '#64748b', fontSize: '12px' }}>{label}</div>
      <div style={{ color: '#0f172a', fontSize: '24px', fontWeight: 800, marginTop: '6px' }}>{value}</div>
    </Link>
  );
}

function formatDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}
