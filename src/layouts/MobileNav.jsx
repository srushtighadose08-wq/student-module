import React from 'react';
import { useAuth } from '../context/AuthContext';

export const MobileNav = ({ activePage, setActivePage, items = [] }) => {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <nav className="bottom-nav">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activePage === item.id;
        return (
          <button
            key={item.id}
            onClick={() => setActivePage(item.id)}
            className={`bottom-nav-item ${isActive ? 'active' : ''}`}
          >
            <Icon size={20} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
