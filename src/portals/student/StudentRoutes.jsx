import React from 'react';
import { Navigate } from 'react-router-dom';
import { RequireRole } from '../shared/RequireRole';
import { PortalPage } from '../shared/PortalPage';
import { lazyNamedPage } from '../shared/lazyNamedPage';
import { StudentLayout } from './StudentLayout';

const StudentDashboardPage = lazyNamedPage(() => import('./pages/StudentDashboardPage'), 'StudentDashboardPage');
const SubjectsPage = lazyNamedPage(() => import('./pages/SubjectsPage'), 'SubjectsPage');
const SubjectDetailPage = lazyNamedPage(() => import('./pages/SubjectDetailPage'), 'SubjectDetailPage');
const CurriculumPage = lazyNamedPage(() => import('./pages/CurriculumPage'), 'CurriculumPage');
const StudyMaterialsPage = lazyNamedPage(() => import('./pages/StudyMaterialsPage'), 'StudyMaterialsPage');
const AssignmentsPage = lazyNamedPage(() => import('./pages/AssignmentsPage'), 'AssignmentsPage');
const AssignmentDetailPage = lazyNamedPage(() => import('./pages/AssignmentDetailPage'), 'AssignmentDetailPage');
const AttendancePage = lazyNamedPage(() => import('./pages/AttendancePage'), 'AttendancePage');
const ExaminationsPage = lazyNamedPage(() => import('./pages/ExaminationsPage'), 'ExaminationsPage');
const OnlineTestsPage = lazyNamedPage(() => import('./pages/OnlineTestsPage'), 'OnlineTestsPage');
const TestAttemptPage = lazyNamedPage(() => import('./pages/TestAttemptPage'), 'TestAttemptPage');
const SharedAnnouncementsPage = lazyNamedPage(() => import('../shared/pages/SharedAnnouncementsPage'), 'SharedAnnouncementsPage');
const SharedCalendarPage = lazyNamedPage(() => import('../shared/pages/SharedCalendarPage'), 'SharedCalendarPage');
const SharedNotificationsPage = lazyNamedPage(() => import('../shared/pages/SharedNotificationsPage'), 'SharedNotificationsPage');
const SharedLibraryPage = lazyNamedPage(() => import('../shared/pages/SharedLibraryPage'), 'SharedLibraryPage');
const SharedProfilePage = lazyNamedPage(() => import('../shared/pages/SharedProfilePage'), 'SharedProfilePage');
const SharedSettingsPage = lazyNamedPage(() => import('../shared/pages/SharedSettingsPage'), 'SharedSettingsPage');

export const studentRoutes = [{
  path: '/student',
  element: <RequireRole role="ROLE_STUDENT" />,
  children: [{
    element: <StudentLayout />,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: 'dashboard', element: <PortalPage Component={StudentDashboardPage} /> },
      { path: 'courses', element: <Navigate to="/student/subjects" replace /> },
      { path: 'subjects', element: <PortalPage Component={SubjectsPage} /> },
      { path: 'subjects/:subjectId', element: <PortalPage Component={SubjectDetailPage} /> },
      { path: 'curriculum', element: <PortalPage Component={CurriculumPage} /> },
      { path: 'curriculum/:subjectId', element: <PortalPage Component={CurriculumPage} /> },
      { path: 'materials', element: <PortalPage Component={StudyMaterialsPage} /> },
      { path: 'materials/:subjectId', element: <PortalPage Component={StudyMaterialsPage} /> },
      { path: 'assignments', element: <PortalPage Component={AssignmentsPage} /> },
      { path: 'assignments/:assignmentId', element: <PortalPage Component={AssignmentDetailPage} /> },
      { path: 'attendance', element: <PortalPage Component={AttendancePage} /> },
      { path: 'exams', element: <PortalPage Component={ExaminationsPage} /> },
      { path: 'tests', element: <PortalPage Component={OnlineTestsPage} /> },
      { path: 'test-attempts/:attemptId', element: <PortalPage Component={TestAttemptPage} /> },
      { path: 'calendar', element: <PortalPage Component={SharedCalendarPage} /> },
      { path: 'announcements', element: <PortalPage Component={SharedAnnouncementsPage} /> },
      { path: 'notifications', element: <PortalPage Component={SharedNotificationsPage} /> },
      { path: 'library', element: <PortalPage Component={SharedLibraryPage} /> },
      { path: 'profile', element: <PortalPage Component={SharedProfilePage} /> },
      { path: 'settings', element: <PortalPage Component={SharedSettingsPage} /> },
      { path: '*', element: <Navigate to="/student/dashboard" replace /> },
    ],
  }],
}];
