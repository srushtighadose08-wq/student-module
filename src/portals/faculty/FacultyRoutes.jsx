import React from 'react';
import { Navigate } from 'react-router-dom';
import { RequireRole } from '../shared/RequireRole';
import { PortalPage } from '../shared/PortalPage';
import { lazyNamedPage } from '../shared/lazyNamedPage';
import { FacultyLayout } from './FacultyLayout';

const FacultyDashboardPage = lazyNamedPage(() => import('./pages/FacultyDashboardPage'), 'FacultyDashboardPage');
const FacultySelectionPage = lazyNamedPage(() => import('./pages/FacultySelectionPage'), 'FacultySelectionPage');
const FacultyAllocationsPage = lazyNamedPage(() => import('./pages/FacultyTeachingPages'), 'FacultyAllocationsPage');
const FacultySubjectsPage = lazyNamedPage(() => import('./pages/FacultyTeachingPages'), 'FacultySubjectsPage');
const FacultyClassTeacherPage = lazyNamedPage(() => import('./pages/FacultyTeachingPages'), 'FacultyClassTeacherPage');
const FacultyCurriculumPage = lazyNamedPage(() => import('./pages/FacultyTeachingPages'), 'FacultyCurriculumPage');
const FacultyMaterialsPage = lazyNamedPage(() => import('./pages/FacultyMaterialsPage'), 'FacultyMaterialsPage');
const FacultyAssignmentsPage = lazyNamedPage(() => import('./pages/FacultyAssignmentsPage'), 'FacultyAssignmentsPage');
const FacultyEvaluationsPage = lazyNamedPage(() => import('./pages/FacultyEvaluationsPage'), 'FacultyEvaluationsPage');
const FacultyAttendancePage = lazyNamedPage(() => import('./pages/FacultyAttendancePage'), 'FacultyAttendancePage');
const FacultyExaminationsPage = lazyNamedPage(() => import('./pages/FacultyExaminationsPage'), 'FacultyExaminationsPage');
const FacultyTestsPage = lazyNamedPage(() => import('./pages/FacultyTestsPage'), 'FacultyTestsPage');
const FacultyQuestionBankPage = lazyNamedPage(() => import('./pages/FacultyQuestionBankPage'), 'FacultyQuestionBankPage');
const SharedAnnouncementsPage = lazyNamedPage(() => import('../shared/pages/SharedAnnouncementsPage'), 'SharedAnnouncementsPage');
const SharedCalendarPage = lazyNamedPage(() => import('../shared/pages/SharedCalendarPage'), 'SharedCalendarPage');
const SharedNotificationsPage = lazyNamedPage(() => import('../shared/pages/SharedNotificationsPage'), 'SharedNotificationsPage');
const SharedLibraryPage = lazyNamedPage(() => import('../shared/pages/SharedLibraryPage'), 'SharedLibraryPage');
const SharedProfilePage = lazyNamedPage(() => import('../shared/pages/SharedProfilePage'), 'SharedProfilePage');
const SharedSettingsPage = lazyNamedPage(() => import('../shared/pages/SharedSettingsPage'), 'SharedSettingsPage');

export const facultyRoutes = [{
  path: '/faculty',
  element: <RequireRole role="ROLE_FACULTY" />,
  children: [{
    element: <FacultyLayout />,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: 'dashboard', element: <PortalPage Component={FacultyDashboardPage} /> },
      { path: 'subject-selection', element: <PortalPage Component={FacultySelectionPage} /> },
      { path: 'allocations', element: <PortalPage Component={FacultyAllocationsPage} /> },
      { path: 'courses', element: <PortalPage Component={FacultySubjectsPage} /> },
      { path: 'subjects', element: <PortalPage Component={FacultySubjectsPage} /> },
      { path: 'rosters', element: <PortalPage Component={FacultySubjectsPage} /> },
      { path: 'class-teacher', element: <PortalPage Component={FacultyClassTeacherPage} /> },
      { path: 'approvals', element: <PortalPage Component={FacultyClassTeacherPage} /> },
      { path: 'curriculum', element: <PortalPage Component={FacultyCurriculumPage} /> },
      { path: 'materials', element: <PortalPage Component={FacultyMaterialsPage} /> },
      { path: 'assignments', element: <PortalPage Component={FacultyAssignmentsPage} /> },
      { path: 'assignments/:assignmentId/evaluations', element: <PortalPage Component={FacultyEvaluationsPage} /> },
      { path: 'evaluations', element: <PortalPage Component={FacultyEvaluationsPage} /> },
      { path: 'attendance', element: <PortalPage Component={FacultyAttendancePage} /> },
      { path: 'examinations', element: <PortalPage Component={FacultyExaminationsPage} /> },
      { path: 'tests', element: <PortalPage Component={FacultyTestsPage} /> },
      { path: 'tests/:testId/results', element: <PortalPage Component={FacultyTestsPage} /> },
      { path: 'question-bank', element: <PortalPage Component={FacultyQuestionBankPage} /> },
      { path: 'calendar', element: <PortalPage Component={SharedCalendarPage} /> },
      { path: 'announcements', element: <PortalPage Component={SharedAnnouncementsPage} /> },
      { path: 'notifications', element: <PortalPage Component={SharedNotificationsPage} /> },
      { path: 'library', element: <PortalPage Component={SharedLibraryPage} /> },
      { path: 'profile', element: <PortalPage Component={SharedProfilePage} /> },
      { path: 'settings', element: <PortalPage Component={SharedSettingsPage} /> },
      { path: '*', element: <Navigate to="/faculty/dashboard" replace /> },
    ],
  }],
}];
