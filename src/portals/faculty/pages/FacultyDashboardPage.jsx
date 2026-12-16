import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { getFacultyApi } from '../../../api/faculty';
import { useAuth } from '../../../context/AuthContext';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';

export function FacultyDashboardPage() {
  const { user } = useAuth();
  const [termId, setTermId] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(
    () => getFacultyApi().getDashboard(termId || null),
    `faculty-dashboard:${termId}`
  );
  const [actionError, setActionError] = useState('');
  const [reviewing, setReviewing] = useState('');

  const review = async (request, decision) => {
    const reason = decision === 'REJECTED'
      ? window.prompt('Enter a rejection reason:')
      : '';
    if (decision === 'REJECTED' && !reason?.trim()) return;
    if (!window.confirm(`${decision === 'APPROVED' ? 'Approve' : 'Reject'} this student registration?`)) return;
    setActionError('');
    setReviewing(request.request_id);
    try {
      await getFacultyApi().reviewRegistration(request.request_id, decision, reason || '');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The registration review failed.');
    } finally {
      setReviewing('');
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading your Faculty dashboard..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;

  const allocations = data?.allocations || [];
  const pendingEvaluations = (data?.assignmentSubmissions || []).reduce(
    (total, item) => total + item.submissions.filter((submission) => ['SUBMITTED', 'RESUBMITTED'].includes(submission.status)).length,
    0
  );
  const draftAttendance = (data?.attendanceSessions || []).filter((session) => session.status === 'DRAFT').length;
  const upcomingExaminations = (data?.examinations || []).filter(
    (exam) => exam.exam_date >= new Date().toISOString().slice(0, 10)
      && !['CANCELLED', 'PUBLISHED'].includes(exam.status)
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <FacultyHeader
        title={`Welcome, ${user?.fullName || 'Faculty member'}`}
        description={[user?.departmentName, data?.term && `${data.term.academic_year?.name || ''} ${data.term.name}`].filter(Boolean).join(' · ') || 'Your authorized academic activity'}
      >
        <select
          className="form-select"
          value={termId || data?.term?.id || ''}
          onChange={(event) => setTermId(event.target.value)}
          aria-label="Academic term"
        >
          <option value="">Current term</option>
          {(data?.terms || []).map((term) => (
            <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name} ({term.status})</option>
          ))}
        </select>
      </FacultyHeader>

      {error && <FacultyError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
        <Metric label="Active allocations" value={allocations.length} />
        <Metric label="Pending evaluations" value={pendingEvaluations} />
        <Metric label="Draft attendance sessions" value={draftAttendance} />
        <Metric label="Upcoming examinations" value={upcomingExaminations.length} />
        <Metric label="Online tests" value={(data?.onlineTests || []).length} />
        <Metric label="Class approvals" value={(data?.pendingRegistrations || []).length} />
      </section>

      <section className="card">
        <FacultyHeader title="Teaching allocations" description="Only active allocations returned by your authorized account RPC are shown.">
          <Link className="btn btn-sm btn-secondary" to="/faculty/allocations">View allocations</Link>
        </FacultyHeader>
        {!allocations.length ? <FacultyEmpty>No active teaching allocations are configured for this term.</FacultyEmpty>
          : <div style={{ display: 'grid', gap: '10px', marginTop: '14px' }}>
            {allocations.map((item) => (
              <div key={item.allocation_id} style={{ borderBottom: '1px solid #e2e8f0', padding: '10px 0' }}>
                <strong>{item.subject_code} · {item.subject_name}</strong>
                <div style={{ color: '#64748b', fontSize: '13px', marginTop: '4px' }}>
                  {item.component_type} · {item.department} · {item.program}, semester {item.semester} · {item.division}
                </div>
              </div>
            ))}
          </div>}
      </section>

      <section className="card">
        <FacultyHeader title="Class teacher approvals" description="The review RPC and assigned class divisions enforce approval authority." />
        {!data?.pendingRegistrations?.length ? <FacultyEmpty>No pending student requests are assigned to your classes.</FacultyEmpty>
          : <div style={{ display: 'grid', gap: '12px', marginTop: '12px' }}>
            {data.pendingRegistrations.map((request) => (
              <div key={request.request_id} style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
                <strong>{request.full_name}</strong>
                <div style={{ color: '#64748b', fontSize: '13px' }}>
                  {request.email} · {request.roll_or_employee_number} · {request.program || 'Program pending'} · {request.division || 'Division pending'}
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                  <button type="button" className="btn btn-sm btn-primary" disabled={reviewing === request.request_id} onClick={() => review(request, 'APPROVED')}>Approve</button>
                  <button type="button" className="btn btn-sm btn-secondary" disabled={reviewing === request.request_id} onClick={() => review(request, 'REJECTED')}>Reject</button>
                </div>
              </div>
            ))}
          </div>}
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
        <div className="card">
          <FacultyHeader title="Announcements" description="Authorized shared read data." />
          {!data?.announcements?.length ? <FacultyEmpty>No announcements are available.</FacultyEmpty>
            : data.announcements.slice(0, 4).map((item) => <p key={item.id} style={{ marginTop: '10px' }}><strong>{item.title}</strong><br />{item.message}</p>)}
        </div>
        <div className="card">
          <FacultyHeader title="Upcoming calendar events" description="Next 30 days." />
          {!data?.calendar?.length ? <FacultyEmpty>No upcoming events are available.</FacultyEmpty>
            : data.calendar.slice(0, 4).map((item) => <p key={item.event_id} style={{ marginTop: '10px' }}><strong>{item.title}</strong><br />{formatDate(item.starts_at)}</p>)}
        </div>
      </section>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <Link className="btn btn-secondary" to="/faculty/subject-selection">Request subjects</Link>
        <Link className="btn btn-secondary" to="/faculty/assignments">Assignments and evaluations</Link>
        <Link className="btn btn-secondary" to="/faculty/attendance">Attendance</Link>
        <Link className="btn btn-secondary" to="/faculty/examinations">Examinations</Link>
      </div>
    </div>
  );
}

function Metric({ label, value }) {
  return <div className="card"><div style={{ color: '#64748b', fontSize: '12px' }}>{label}</div><strong style={{ display: 'block', fontSize: '24px', marginTop: '6px' }}>{value}</strong></div>;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
