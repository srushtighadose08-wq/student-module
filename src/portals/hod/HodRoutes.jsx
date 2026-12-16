import React from 'react';
import { Navigate } from 'react-router-dom';
import { RequireRole } from '../shared/RequireRole';
import { PortalPage } from '../shared/PortalPage';
import { lazyNamedPage } from '../shared/lazyNamedPage';
import { HodLayout } from './HodLayout';

const HodDashboardPage = lazyNamedPage(() => import('./pages/HodDashboardPage'), 'HodDashboardPage');
const HodFacultyPage = lazyNamedPage(() => import('./pages/HodFacultyPage'), 'HodFacultyPage');
const HodAcademicPage = lazyNamedPage(() => import('./pages/HodAcademicPage'), 'HodAcademicPage');
const HodAllocationsPage = lazyNamedPage(() => import('./pages/HodAllocationsPage'), 'HodAllocationsPage');
const HodStudentsPage = lazyNamedPage(() => import('./pages/HodStudentsPage'), 'HodStudentsPage');
const HodCurriculumPage = lazyNamedPage(() => import('./pages/HodCurriculumPage'), 'HodCurriculumPage');
const HodMonitoringPage = lazyNamedPage(() => import('./pages/HodMonitoringPage'), 'HodMonitoringPage');
const SharedAnnouncementsPage = lazyNamedPage(() => import('../shared/pages/SharedAnnouncementsPage'), 'SharedAnnouncementsPage');
const SharedCalendarPage = lazyNamedPage(() => import('../shared/pages/SharedCalendarPage'), 'SharedCalendarPage');
const SharedNotificationsPage = lazyNamedPage(() => import('../shared/pages/SharedNotificationsPage'), 'SharedNotificationsPage');
const SharedLibraryPage = lazyNamedPage(() => import('../shared/pages/SharedLibraryPage'), 'SharedLibraryPage');
const SharedProfilePage = lazyNamedPage(() => import('../shared/pages/SharedProfilePage'), 'SharedProfilePage');
const SharedSettingsPage = lazyNamedPage(() => import('../shared/pages/SharedSettingsPage'), 'SharedSettingsPage');

export const hodRoutes = [{
  path: '/hod',
  element: <RequireRole role="ROLE_HOD" />,
  children: [{
    element: <HodLayout />,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: 'dashboard', element: <PortalPage Component={HodDashboardPage} /> },
      { path: 'faculty', element: <PortalPage Component={HodFacultyPage} /> },
      { path: 'academics', element: <PortalPage Component={HodAcademicPage} /> },
      { path: 'allocations', element: <PortalPage Component={HodAllocationsPage} /> },
      { path: 'students', element: <PortalPage Component={HodStudentsPage} /> },
      { path: 'curriculum', element: <PortalPage Component={HodCurriculumPage} /> },
      { path: 'monitoring', element: <PortalPage Component={HodMonitoringPage} /> },
      { path: 'courses', element: <Navigate to="/hod/academics" replace /> },
      { path: 'assignments', element: <Navigate to="/hod/monitoring" replace /> },
      { path: 'calendar', element: <PortalPage Component={SharedCalendarPage} /> },
      { path: 'announcements', element: <PortalPage Component={SharedAnnouncementsPage} /> },
      { path: 'notifications', element: <PortalPage Component={SharedNotificationsPage} /> },
      { path: 'library', element: <PortalPage Component={SharedLibraryPage} /> },
      { path: 'profile', element: <PortalPage Component={SharedProfilePage} /> },
      { path: 'settings', element: <PortalPage Component={SharedSettingsPage} /> },
      { path: '*', element: <Navigate to="/hod/dashboard" replace /> },
    ],
  }],
}];
