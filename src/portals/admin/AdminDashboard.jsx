import React from 'react';
import { Link } from 'react-router-dom';
import { getAdminApi } from '../../api/admin';
import { useAuth } from '../../context/AuthContext';
import { formatInstitutionalDateTime } from '../../lib/adminCore';
import { AdminError, AdminHeader, AdminLoading, AdminMetric, AdminRecords } from './pages/AdminPageStates';
import { useAdminRequest } from './useAdminRequest';

export function AdminDashboard() {
  const { account, user } = useAuth();
  const { data, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getDashboardOverview(),
    'admin-dashboard'
  );

  if (loading && !data) return <AdminLoading label="Loading the institution-wide Admin overview..." />;
  if (error && !data) return <AdminError error={error} retry={retry} />;

  const activeYear = data?.academicManagement?.find((year) => year.is_active);
  const currentTerms = activeYear?.terms?.filter((term) => ['SELECTION_OPEN', 'ACTIVE'].includes(term.status)) || [];
  const displayName = account?.full_name || user?.fullName || 'Administrator';

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader
        title={`Institutional overview · ${displayName}`}
        description="Live summaries from Admin-authorized Supabase RPCs and RLS-protected reads."
      />
      {error && <AdminError error={error} retry={retry} />}
      <p style={{ color: '#64748b', fontSize: '12px' }}>
        Counts reflect records visible to this account under database RLS. Institution-wide user counts are not exposed by the current public database contract.
      </p>
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
        <AdminMetric label="Active departments" value={data?.departments?.filter((item) => item.is_active).length ?? 0} />
        <AdminMetric label="Active programs" value={data?.programs?.filter((item) => item.is_active).length ?? 0} />
        <AdminMetric label="Active class divisions" value={data?.counts?.divisions ?? 0} />
        <AdminMetric label="Active subject offerings" value={data?.counts?.offerings ?? 0} />
        <AdminMetric label="Active faculty allocations" value={data?.counts?.activeAllocations ?? 0} />
        <AdminMetric label="Active student enrollments" value={data?.counts?.activeEnrollments ?? 0} />
      </section>
      <section className="card">
        <AdminHeader
          title="Academic lifecycle"
          description={activeYear ? `${activeYear.name} · ${activeYear.start_date} to ${activeYear.end_date}` : 'No academic year is currently active.'}
        />
        {!currentTerms.length
          ? <p style={{ marginTop: '12px', color: '#64748b' }}>No active or selection-open terms are configured.</p>
          : <ul style={{ margin: '12px 0 0 20px' }}>{currentTerms.map((term) => (
            <li key={term.academic_term_id}>{term.name} ({term.term_type}) · {term.status}</li>
          ))}</ul>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '14px' }}>
          <Link className="btn btn-primary" to="/admin/academic-years">Manage academic years</Link>
          <Link className="btn btn-secondary" to="/admin/academic-terms">Manage terms</Link>
          <Link className="btn btn-secondary" to="/admin/selection-windows">Selection windows</Link>
        </div>
      </section>
      <section className="card">
        <AdminHeader title="Administration workspaces" description="Mutations use the authorized lifecycle RPCs. Read-only views remain subject to RLS." />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
          <Link className="btn btn-secondary" to="/admin/departments">Departments</Link>
          <Link className="btn btn-secondary" to="/admin/programs">Programs & semesters</Link>
          <Link className="btn btn-secondary" to="/admin/oversight">Academic oversight</Link>
          <Link className="btn btn-secondary" to="/admin/activity">Academic activity</Link>
          <Link className="btn btn-secondary" to="/admin/users">User & registration access</Link>
          <Link className="btn btn-secondary" to="/admin/audit-logs">Audit logs</Link>
          <Link className="btn btn-secondary" to="/admin/shared">Shared modules</Link>
        </div>
      </section>
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
        <AdminRecords title="Recent audit activity" items={data?.recentAuditLogs || []} emptyText="No authorized audit events are available."
          render={(entry) => (
            <>
              <strong>{entry.action} · {entry.entity_type}</strong>
              <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>
              {entry.actor_name || entry.actor_id || 'Unknown actor'} · {formatInstitutionalDateTime(entry.created_at)}
              </p>
            </>
          )} />
        <AdminRecords title="Upcoming events" items={data?.events || []} emptyText="No authorized upcoming events are available."
          render={(event) => (
            <>
              <strong>{event.title}</strong>
              <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>{formatInstitutionalDateTime(event.starts_at)} · {event.event_type}</p>
            </>
          )} />
      </section>
      <AdminRecords title="Published announcements" items={data?.announcements || []} emptyText="No announcements are visible to this Admin account."
        render={(item) => (
          <>
            <strong>{item.title}</strong>
            {item.message && <p style={{ color: '#64748b', marginTop: '4px' }}>{item.message}</p>}
            <small style={{ color: '#64748b' }}>{formatInstitutionalDateTime(item.published_at)}</small>
          </>
        )} />
    </div>
  );
}
