import React, { useState } from 'react';
import { getAdminApi } from '../../../api/admin';
import { formatInstitutionalDateTime, toInstitutionalTimestamp } from '../../../lib/adminCore';
import { useAdminRequest } from '../useAdminRequest';
import { AdminError, AdminHeader, AdminLoading, AdminRecords, formGrid } from './AdminPageStates';

const PAGE_SIZE = 100;
const EMPTY_QUERY = { entityType: '', actorId: '', action: '', from: '', until: '', offset: 0 };

export function AdminAuditLogsPage() {
  const [form, setForm] = useState(EMPTY_QUERY);
  const [query, setQuery] = useState({ entityType: null, actorId: null, action: null, from: null, until: null, limit: PAGE_SIZE, offset: 0 });
  const [validationError, setValidationError] = useState('');
  const cacheKey = JSON.stringify(query);
  const { data: logs, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getAuditLogs(query),
    `admin-audit:${cacheKey}`
  );

  const applyFilters = (event) => {
    event.preventDefault();
    setValidationError('');
    try {
      setQuery({
        entityType: form.entityType.trim() || null,
        actorId: form.actorId.trim() || null,
        action: form.action.trim() || null,
        from: form.from ? toInstitutionalTimestamp(form.from) : null,
        until: form.until ? toInstitutionalTimestamp(form.until) : null,
        limit: PAGE_SIZE,
        offset: 0,
      });
    } catch (requestError) {
      setValidationError(requestError.message || 'Audit filters are invalid.');
    }
  };

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Audit logs" description="Read-only audit history from get_audit_logs. The database enforces authorization and supports server-side filters and pagination." />
      {validationError && <div role="alert" className="alert alert-danger">{validationError}</div>}
      <section className="card">
        <form onSubmit={applyFilters} style={formGrid}>
          <label>Entity type<input className="form-input" value={form.entityType} onChange={(event) => setForm({ ...form, entityType: event.target.value })} /></label>
          <label>Actor UUID<input className="form-input" value={form.actorId} onChange={(event) => setForm({ ...form, actorId: event.target.value })} /></label>
          <label>Action<input className="form-input" value={form.action} onChange={(event) => setForm({ ...form, action: event.target.value })} /></label>
          <label>From (Asia/Kolkata)<input className="form-input" type="datetime-local" value={form.from} onChange={(event) => setForm({ ...form, from: event.target.value })} /></label>
          <label>Until (Asia/Kolkata, exclusive)<input className="form-input" type="datetime-local" value={form.until} onChange={(event) => setForm({ ...form, until: event.target.value })} /></label>
          <button type="submit" className="btn btn-primary" disabled={loading}>Apply filters</button>
          <button type="button" className="btn btn-secondary" disabled={loading} onClick={() => { setForm(EMPTY_QUERY); setQuery({ entityType: null, actorId: null, action: null, from: null, until: null, limit: PAGE_SIZE, offset: 0 }); }}>Clear filters</button>
        </form>
      </section>
      {loading && !logs ? <AdminLoading label="Loading audit events..." />
        : error && !logs ? <AdminError error={error} retry={retry} />
          : <AdminRecords title={`Audit events · page ${Math.floor(query.offset / PAGE_SIZE) + 1}`} items={logs || []} emptyText="No audit events match the active filters."
            render={(entry) => (
              <>
                <strong>{entry.action} · {entry.entity_type}</strong>
                <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>
                  {formatInstitutionalDateTime(entry.created_at)} · {entry.actor_name || 'Unknown actor'} ({entry.actor_role || 'role not recorded'})
                </p>
                <p style={{ color: '#64748b', fontSize: '12px' }}>
                  Resource: {entry.entity_schema ? `${entry.entity_schema}.` : ''}{entry.entity_type} · ID {entry.entity_id || 'not recorded'} · Actor {entry.actor_id || 'not recorded'}
                </p>
                <details style={{ marginTop: '8px' }}>
                  <summary>View previous and new values</summary>
                  <pre style={{ marginTop: '8px', padding: '10px', maxHeight: '360px', overflow: 'auto', background: '#f8fafc', borderRadius: '6px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {JSON.stringify({ old_data: entry.old_data, new_data: entry.new_data }, null, 2)}
                  </pre>
                </details>
              </>
            )} />}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
        <button type="button" className="btn btn-secondary" disabled={loading || query.offset === 0} onClick={() => setQuery({ ...query, offset: Math.max(0, query.offset - PAGE_SIZE) })}>Previous page</button>
        <button type="button" className="btn btn-secondary" disabled={loading || (logs?.length || 0) < PAGE_SIZE} onClick={() => setQuery({ ...query, offset: query.offset + PAGE_SIZE })}>Next page</button>
        <button type="button" className="btn btn-secondary" disabled={loading} onClick={retry}>Refresh</button>
      </div>
      <p style={{ color: '#64748b', fontSize: '12px' }}>Pagination is limited to 100 records per request. No total count is provided by the contract. Audit data is immutable in this interface.</p>
    </div>
  );
}
