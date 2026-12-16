import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export function AdminHeader({ title, description, children }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
      <div>
        <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0f172a' }}>{title}</h2>
        {description && <p style={{ fontSize: '13px', color: '#64748b', marginTop: '4px' }}>{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function AdminLoading({ label = 'Loading authorized institutional data...' }) {
  return <div role="status" className="card" style={{ padding: '24px', color: '#64748b' }}>{label}</div>;
}

export function AdminError({ error, retry }) {
  return (
    <div role="alert" className="alert alert-danger" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <AlertCircle size={18} />
      <span style={{ flex: 1 }}>{error?.message || 'Unable to load this information.'}</span>
      {retry && <button type="button" className="btn btn-sm btn-secondary" onClick={retry}><RefreshCw size={14} /> Retry</button>}
    </div>
  );
}

export function AdminEmpty({ children = 'No authorized records are available.' }) {
  return <div className="card" style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>{children}</div>;
}

export function AdminRecords({ title, items, render, emptyText = 'No records are available.' }) {
  return (
    <section className="card">
      {title && <h3 style={{ fontSize: '16px', marginBottom: '10px' }}>{title}</h3>}
      {!items?.length ? <AdminEmpty>{emptyText}</AdminEmpty>
        : <div style={{ display: 'grid', gap: '8px' }}>{items.map((item, index) => (
          <div key={item.id || item.academic_year_id || item.academic_term_id || item.program_id || index}
            style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
            {render(item)}
          </div>
        ))}</div>}
    </section>
  );
}

export function AdminMetric({ label, value, note }) {
  return (
    <div className="card">
      <div style={{ color: '#64748b', fontSize: '12px' }}>{label}</div>
      <strong style={{ display: 'block', fontSize: '24px', marginTop: '6px' }}>{value}</strong>
      {note && <small style={{ color: '#64748b' }}>{note}</small>}
    </div>
  );
}

export const formGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
  gap: '10px',
  marginTop: '12px',
  alignItems: 'end',
};
