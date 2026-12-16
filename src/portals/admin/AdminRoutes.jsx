import React from 'react';
import { Navigate } from 'react-router-dom';
import { RequireRole } from '../shared/RequireRole';
import { PortalPage } from '../shared/PortalPage';
import { lazyNamedPage } from '../shared/lazyNamedPage';
import { AdminLayout } from './AdminLayout';

const AdminDashboard = lazyNamedPage(() => import('./AdminDashboard'), 'AdminDashboard');
const AdminAcademicYearsPage = lazyNamedPage(() => import('./pages/AdminAcademicPages'), 'AdminAcademicYearsPage');
const AdminAcademicTermsPage = lazyNamedPage(() => import('./pages/AdminAcademicPages'), 'AdminAcademicTermsPage');
const AdminSelectionWindowsPage = lazyNamedPage(() => import('./pages/AdminAcademicPages'), 'AdminSelectionWindowsPage');
const AdminDepartmentsPage = lazyNamedPage(() => import('./pages/AdminDirectoryPages'), 'AdminDepartmentsPage');
const AdminProgramsPage = lazyNamedPage(() => import('./pages/AdminDirectoryPages'), 'AdminProgramsPage');
const AdminUsersPage = lazyNamedPage(() => import('./pages/AdminDirectoryPages'), 'AdminUsersPage');
const AdminAcademicOversightPage = lazyNamedPage(() => import('./pages/AdminOversightPages'), 'AdminAcademicOversightPage');
const AdminActivityMonitoringPage = lazyNamedPage(() => import('./pages/AdminOversightPages'), 'AdminActivityMonitoringPage');
const AdminAuditLogsPage = lazyNamedPage(() => import('./pages/AdminAuditLogsPage'), 'AdminAuditLogsPage');
const SharedAnnouncementsPage = lazyNamedPage(() => import('../shared/pages/SharedAnnouncementsPage'), 'SharedAnnouncementsPage');
const SharedCalendarPage = lazyNamedPage(() => import('../shared/pages/SharedCalendarPage'), 'SharedCalendarPage');
const SharedNotificationsPage = lazyNamedPage(() => import('../shared/pages/SharedNotificationsPage'), 'SharedNotificationsPage');
const SharedLibraryPage = lazyNamedPage(() => import('../shared/pages/SharedLibraryPage'), 'SharedLibraryPage');
const SharedProfilePage = lazyNamedPage(() => import('../shared/pages/SharedProfilePage'), 'SharedProfilePage');
const SharedSettingsPage = lazyNamedPage(() => import('../shared/pages/SharedSettingsPage'), 'SharedSettingsPage');
const SharedModulesPage = lazyNamedPage(() => import('../shared/pages/SharedModulesPage'), 'SharedModulesPage');

export const adminRoutes = [{
  path: '/admin',
  element: <RequireRole role="ROLE_ADMIN" />,
  children: [{
    element: <AdminLayout />,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: 'dashboard', element: <PortalPage Component={AdminDashboard} /> },
      { path: 'academic-years', element: <PortalPage Component={AdminAcademicYearsPage} /> },
      { path: 'academic-terms', element: <PortalPage Component={AdminAcademicTermsPage} /> },
      { path: 'selection-windows', element: <PortalPage Component={AdminSelectionWindowsPage} /> },
      { path: 'departments', element: <PortalPage Component={AdminDepartmentsPage} /> },
      { path: 'programs', element: <PortalPage Component={AdminProgramsPage} /> },
      { path: 'users', element: <PortalPage Component={AdminUsersPage} /> },
      { path: 'registrations', element: <PortalPage Component={AdminUsersPage} /> },
      { path: 'oversight', element: <PortalPage Component={AdminAcademicOversightPage} /> },
      { path: 'activity', element: <PortalPage Component={AdminActivityMonitoringPage} /> },
      { path: 'audit-logs', element: <PortalPage Component={AdminAuditLogsPage} /> },
      { path: 'shared', element: <PortalPage Component={SharedModulesPage} /> },
      { path: 'library', element: <PortalPage Component={SharedLibraryPage} /> },
      { path: 'announcements', element: <PortalPage Component={SharedAnnouncementsPage} /> },
      { path: 'calendar', element: <PortalPage Component={SharedCalendarPage} /> },
      { path: 'notifications', element: <PortalPage Component={SharedNotificationsPage} /> },
      { path: 'profile', element: <PortalPage Component={SharedProfilePage} /> },
      { path: 'settings', element: <PortalPage Component={SharedSettingsPage} /> },
      { path: '*', element: <Navigate to="/admin/dashboard" replace /> },
    ],
  }],
}];
