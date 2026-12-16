import React from 'react';

export function PortalLoading({ label = 'Loading College Student Portal...' }) {
  return (
    <div role="status" style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#f8fafc',
      color: '#64748b',
      fontSize: '15px',
      fontWeight: 600,
    }}>
      {label}
    </div>
  );
}
