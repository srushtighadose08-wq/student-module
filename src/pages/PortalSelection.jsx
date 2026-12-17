import React from 'react';
import { Building2, GraduationCap, Presentation, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { getPortalPathForRole } from '../lib/accessControl';
import { useAuth } from '../context/AuthContext';

const portals = [
  {
    role: 'STUDENT',
    title: 'Student Portal',
    description: 'Access subjects, study materials, assignments, attendance, examinations and online tests.',
    button: 'Student Login',
    destination: '/student/login',
    icon: GraduationCap,
  },
  {
    role: 'FACULTY',
    title: 'Faculty Portal',
    description: 'Manage teaching allocations, study materials, attendance, assignments, examinations and online tests.',
    button: 'Faculty Login',
    destination: '/faculty/login',
    icon: Presentation,
  },
  {
    role: 'HOD',
    title: 'HOD Portal',
    description: 'Manage departmental academics, faculty approvals, student allocations and curriculum.',
    button: 'HOD Login',
    destination: '/hod/login',
    icon: Building2,
  },
  {
    role: 'ADMIN',
    title: 'Admin Portal',
    description: 'Manage institutional academic configuration, administration and oversight.',
    button: 'Admin Login',
    destination: '/admin/login',
    icon: ShieldCheck,
  },
];

export function PortalSelection() {
  const { authState, loading, logout, user } = useAuth();
  const navigate = useNavigate();
  const authorizedPath = authState === 'approved' && user
    ? getPortalPathForRole(user.role)
    : null;

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <main className="portal-selection-wrapper">
      <div className="portal-selection-container">
        <header className="portal-selection-header">
          <p className="institution-name">TSSM&apos;s Padmabhooshan Vasantdada Patil Institute of Technology</p>
          <p className="application-name">College Learning Management System</p>
          <h1>Select Your Portal</h1>
          <p className="portal-selection-subtitle">Choose your role to access the Learning Management System.</p>
        </header>

        {authorizedPath && (
          <div className="authorized-session-panel" role="status">
            <span>You are signed in to an approved institutional account.</span>
            <div className="authorized-session-actions">
              <Link className="btn btn-primary" to={`${authorizedPath}/dashboard`}>Continue to your dashboard</Link>
              <button type="button" className="btn btn-secondary" onClick={handleLogout} disabled={loading}>Sign Out</button>
            </div>
          </div>
        )}

        <section className="portal-card-grid" aria-label="Available LMS portals">
          {portals.map(({ title, description, button, destination, icon: Icon }) => (
            <article className="portal-card" key={destination}>
              <div className="portal-card-icon" aria-hidden="true"><Icon size={30} /></div>
              <div className="portal-card-content">
                <h2>{title}</h2>
                <p>{description}</p>
              </div>
              <Link className="btn btn-primary portal-card-button" to={destination}>{button}</Link>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
