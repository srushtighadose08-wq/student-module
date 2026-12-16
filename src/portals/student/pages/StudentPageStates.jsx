import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export function StudentLoading({ label = 'Loading academic information...' }) {
  return <div role="status" className="card" style={{ padding: '24px', color: '#64748b' }}>{label}</div>;
}

export function StudentError({ error, retry }) {
  return (
    <div role="alert" className="alert alert-danger" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <AlertCircle size={18} />
      <span style={{ flex: 1 }}>{error?.message || 'Unable to load this information.'}</span>
      {retry && <button type="button" className="btn btn-sm btn-secondary" onClick={retry}><RefreshCw size={14} /> Retry</button>}
    </div>
  );
}

export function StudentEmpty({ children = 'No academic records are available yet.' }) {
  return <div className="card" style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>{children}</div>;
}

export function StudentHeader({ title, description, children }) {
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
