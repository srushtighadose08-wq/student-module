import React from 'react';
import { Navigate } from 'react-router-dom';
import { getPortalPathForRole } from '../lib/accessControl';
import { useAuth } from '../context/AuthContext';
import { AuthPage } from '../pages/AuthPage';
import { PortalLoading } from '../portals/shared/PortalLoading';
import { PortalSelection } from '../pages/PortalSelection';

function roleHome(user) {
  const portalPath = getPortalPathForRole(user?.role);
  return portalPath ? `${portalPath}/dashboard` : '/account-status';
}

export function RootRedirect() {
  const { authState, loading, passwordRecovery, session, user } = useAuth();
  if (loading || authState === 'initial_loading' || authState === 'loading_account') {
    return <PortalLoading />;
  }
  if (passwordRecovery) return <Navigate to="/auth/reset-password" replace />;
  if (authState === 'approved' && user) return <PortalSelection />;
  if (session || authState !== 'unauthenticated') return <Navigate to="/account-status" replace />;
  return <PortalSelection />;
}

export function PublicAuthRoute({ expectedRole = null, registration = false }) {
  const { authState, loading, passwordRecovery, user } = useAuth();
  if (loading || authState === 'initial_loading' || authState === 'loading_account') {
    return <PortalLoading />;
  }
  if (passwordRecovery) return <Navigate to="/auth/reset-password" replace />;
  if (authState === 'approved' && user) {
    if (expectedRole && user.role !== expectedRole) return <AuthPage />;
    if (expectedRole) return <Navigate to={roleHome(user)} replace />;
    return <Navigate to={roleHome(user)} replace />;
  }
  if (authState !== 'unauthenticated' && authState !== 'email_verification_required') {
    return <Navigate to="/account-status" replace />;
  }
  return <AuthPage />;
}

export function AccountStatusRoute() {
  const { authState, loading, passwordRecovery, session, user } = useAuth();
  if (loading || authState === 'initial_loading' || authState === 'loading_account') {
    return <PortalLoading label="Checking institutional account status..." />;
  }
  if (passwordRecovery) return <Navigate to="/auth/reset-password" replace />;
  if (authState === 'approved' && user) return <Navigate to={roleHome(user)} replace />;
  if (!session && authState === 'unauthenticated') return <Navigate to="/" replace />;
  return <AuthPage />;
}

export function AuthCallbackRoute() {
  const { authState, loading, passwordRecovery, session, user } = useAuth();
  if (loading || authState === 'initial_loading' || authState === 'loading_account') {
    return <PortalLoading label="Completing secure sign-in..." />;
  }
  if (passwordRecovery) return <Navigate to="/auth/reset-password" replace />;
  if (authState === 'approved' && user) return <Navigate to={roleHome(user)} replace />;
  if (!session && authState === 'unauthenticated') return <Navigate to="/login" replace />;
  return <Navigate to="/account-status" replace />;
}

export function ResetPasswordRoute() {
  const { authState, loading, passwordRecovery, user } = useAuth();
  if (loading || authState === 'initial_loading' || authState === 'loading_account') {
    return <PortalLoading label="Loading password recovery..." />;
  }
  if (passwordRecovery || authState === 'unauthenticated') return <AuthPage />;
  if (authState === 'approved' && user) return <Navigate to={roleHome(user)} replace />;
  return <Navigate to="/account-status" replace />;
}
