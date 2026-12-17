import React, { Suspense } from 'react';
import { Navigate, useRoutes } from 'react-router-dom';
import { Toast } from './components/Toast';
import { PortalLoading } from './portals/shared/PortalLoading';
import {
  AccountStatusRoute,
  AuthCallbackRoute,
  PublicAuthRoute,
  ResetPasswordRoute,
  RootRedirect,
} from './routes/AuthRouteGuards';
import { studentRoutes } from './portals/student/StudentRoutes';
import { facultyRoutes } from './portals/faculty/FacultyRoutes';
import { hodRoutes } from './portals/hod/HodRoutes';
import { adminRoutes } from './portals/admin/AdminRoutes';

const routes = [
  { path: '/', element: <RootRedirect /> },
  { path: '/login', element: <PublicAuthRoute /> },
  { path: '/register', element: <PublicAuthRoute /> },
  { path: '/auth/callback', element: <AuthCallbackRoute /> },
  { path: '/auth/reset-password', element: <ResetPasswordRoute /> },
  { path: '/account-status', element: <AccountStatusRoute /> },
  { path: '/student/login', element: <PublicAuthRoute expectedRole="ROLE_STUDENT" /> },
  { path: '/student/register', element: <PublicAuthRoute expectedRole="ROLE_STUDENT" registration /> },
  { path: '/faculty/login', element: <PublicAuthRoute expectedRole="ROLE_FACULTY" /> },
  { path: '/faculty/register', element: <PublicAuthRoute expectedRole="ROLE_FACULTY" registration /> },
  { path: '/hod/login', element: <PublicAuthRoute expectedRole="ROLE_HOD" /> },
  { path: '/admin/login', element: <PublicAuthRoute expectedRole="ROLE_ADMIN" /> },
  ...studentRoutes,
  ...facultyRoutes,
  ...hodRoutes,
  ...adminRoutes,
  { path: '*', element: <Navigate to="/" replace /> },
];

export function App() {
  const routeElement = useRoutes(routes);

  return (
    <>
      <Suspense fallback={<PortalLoading />}>{routeElement}</Suspense>
      <Toast />
    </>
  );
}

export default App;
