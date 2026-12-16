import React from 'react';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Sidebar = ({
  activePage,
  setActivePage,
  isMobileOpen,
  closeMobileSidebar,
  navItems,
  portalLabel,
}) => {
  const { user } = useAuth();
  if (!user) return null;

  const handleNavClick = (id) => {
    setActivePage(id);
    if (closeMobileSidebar) closeMobileSidebar();
  };

  return (
    <aside className={`sidebar ${isMobileOpen ? 'mobile-open' : ''}`}>
      <div className="sidebar-brand">
        <div className="brand-icon">
          <GraduationCap size={24} />
        </div>
        <div className="brand-text">
          <h2>College LMS</h2>
          <span>{portalLabel} Portal</span>
        </div>
      </div>

      <div className="sidebar-menu">
        <div className="sidebar-category">Main Navigation</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              className={`nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <div className="user-snippet">
          <div className="user-avatar">
            {user.fullName ? user.fullName.charAt(0).toUpperCase() : 'U'}
          </div>
          <div className="user-meta">
            <div className="user-name" title={user.fullName}>{user.fullName}</div>
            <span className="user-role-badge">{portalLabel}</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
