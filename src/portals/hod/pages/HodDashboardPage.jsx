import React from 'react';
import { Link } from 'react-router-dom';
import { getHodApi } from '../../../api/hod';
import { useAuth } from '../../../context/AuthContext';
import { useHodRequest } from '../useHodRequest';
import { HodEmpty, HodError, HodHeader, HodLoading } from './HodPageStates';

export function HodDashboardPage() {
  const { account } = useAuth();
  const departmentId = account?.department_id;
  const { data, error, loading, retry } = useHodRequest(async () => {
    const api = getHodApi();
    const [catalogue, faculty, registrations, announcements] = await Promise.all([
      api.getAcademicCatalogue(departmentId),
      api.getDepartmentFaculty(),
      api.getPendingRegistrations(departmentId),
      api.getAnnouncements(),
    ]);
    const from = new Date();
    const until = new Date(from.getTime() + 30 * 24 * 60 * 60 * 1000);
    const calendar = await api.getCalendar(from.toISOString(), until.toISOString());
    return { catalogue, faculty, registrations, announcements, calendar };
  }, `hod-dashboard:${departmentId}`);

  if (loading && !data) return <HodLoading label="Loading your department overview..." />;
  if (error && !data) return <HodError error={error} retry={retry} />;

  const registrations = data?.registrations || [];
  const pendingFaculty = registrations.filter((item) => item.requested_role === 'FACULTY').length;
  const pendingStudents = registrations.filter((item) => item.requested_role === 'STUDENT').length;
  const upcomingEvents = (data?.calendar || []).filter((event) => !event.is_cancelled);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <HodHeader
        title={`Department overview${account?.department ? ` · ${account.department}` : ''}`}
        description="Live summaries from HOD-authorized Supabase reads and RPCs."
      />
      {error && <HodError error={error} retry={retry} />}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
        <Metric label="Department faculty" value={data?.faculty?.length ?? 0} />
        <Metric label="Programs" value={data?.catalogue?.programs?.length ?? 0} />
        <Metric label="Class divisions" value={data?.catalogue?.divisions?.length ?? 0} />
        <Metric label="Pending faculty registrations" value={pendingFaculty} />
        <Metric label="Pending student registrations" value={pendingStudents} />
      </section>
      <section className="card">
        <HodHeader title="Department workspaces" description="Actions remain subject to the database's HOD, department and term authorization checks." />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
          <Link className="btn btn-secondary" to="/hod/faculty">Faculty & approvals</Link>
          <Link className="btn btn-secondary" to="/hod/academics">Academic setup</Link>
          <Link className="btn btn-secondary" to="/hod/allocations">Teaching allocations</Link>
          <Link className="btn btn-secondary" to="/hod/students">Students & promotions</Link>
          <Link className="btn btn-secondary" to="/hod/curriculum">Curriculum</Link>
          <Link className="btn btn-secondary" to="/hod/monitoring">Academic monitoring</Link>
        </div>
      </section>
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
        <div className="card">
          <HodHeader title="Announcements" description="Audience-filtered results from get_my_announcements." />
          {!data?.announcements?.length ? <HodEmpty>No announcements are available to this account.</HodEmpty>
            : data.announcements.map((item) => (
              <article key={item.id} style={{ borderBottom: '1px solid #e2e8f0', padding: '10px 0' }}>
                <strong>{item.title}</strong>
                {item.message && <p style={{ color: '#64748b', marginTop: '4px' }}>{item.message}</p>}
              </article>
            ))}
        </div>
        <div className="card">
          <HodHeader title="Upcoming events" description="Audience-filtered calendar events for the next 30 days." />
          {!upcomingEvents.length ? <HodEmpty>No upcoming events are available.</HodEmpty>
            : upcomingEvents.map((event) => (
              <article key={event.event_id} style={{ borderBottom: '1px solid #e2e8f0', padding: '10px 0' }}>
                <strong>{event.title}</strong>
                <p style={{ color: '#64748b', marginTop: '4px' }}>{formatDate(event.starts_at)} · {event.event_type}</p>
              </article>
            ))}
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value }) {
  return <div className="card"><div style={{ color: '#64748b', fontSize: '12px' }}>{label}</div><strong style={{ display: 'block', fontSize: '24px', marginTop: '6px' }}>{value}</strong></div>;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
