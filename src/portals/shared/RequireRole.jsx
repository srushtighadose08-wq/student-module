import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { canAccessPortal, getPortalPathForRole } from '../../lib/accessControl';
import { useAuth } from '../../context/AuthContext';
import { PortalLoading } from './PortalLoading';

export function RequireRole({ role }) {
  const { authState, loading, session, user } = useAuth();
  const location = useLocation();

  if (loading || authState === 'initial_loading' || authState === 'loading_account') {
    return <PortalLoading />;
  }
  if (!session) {
    const loginPaths = {
      ROLE_STUDENT: '/student/login',
      ROLE_FACULTY: '/faculty/login',
      ROLE_HOD: '/hod/login',
      ROLE_ADMIN: '/admin/login',
    };
    return <Navigate to={loginPaths[role] || '/'} replace state={{ from: location.pathname }} />;
  }
  if (authState !== 'approved' || user?.accountStatus !== 'APPROVED') {
    return <Navigate to="/account-status" replace />;
  }
  if (!canAccessPortal(user, role)) {
    return <Navigate to={getPortalPathForRole(user.role) || '/account-status'} replace />;
  }
  return <Outlet />;
}
