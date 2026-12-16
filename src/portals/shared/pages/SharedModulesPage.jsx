import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, BookOpen, CalendarDays, Megaphone, Settings, UserRound } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';

const modules = [
  { path: 'library', label: 'Library', description: 'Browse books, check availability, and view borrowing history.', icon: BookOpen },
  { path: 'announcements', label: 'Announcements', description: 'Read authorized notices and manage announcements where permitted.', icon: Megaphone },
  { path: 'calendar', label: 'Calendar', description: 'View and manage audience-authorized calendar events.', icon: CalendarDays },
  { path: 'notifications', label: 'Notifications', description: 'Review alerts and manage their read status.', icon: Bell },
  { path: 'profile', label: 'Profile', description: 'Update personal details and private profile photo.', icon: UserRound },
  { path: 'settings', label: 'Settings', description: 'Configure notification preferences and password security.', icon: Settings },
];

export function SharedModulesPage() {
  const { user } = useAuth();
  const basePath = `/${String(user?.role || '').replace(/^ROLE_/, '').toLowerCase()}`;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
    <header className="shared-page-header"><div><h2>Shared modules</h2><p>Common services available across the institutional portals.</p></div></header>
    <div className="grid-2">
      {modules.map(({ path, label, description, icon: Icon }) => <Link className="card" to={`${basePath}/${path}`} key={path} style={{ textDecoration: 'none', color: 'inherit' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Icon size={18} color="#059669" />{label}</h3>
        <p style={{ color: '#64748b', marginTop: '8px' }}>{description}</p>
      </Link>)}
    </div>
  </div>;
}
