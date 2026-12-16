import React from 'react';
import { PortalLayout } from '../shared/PortalLayout';
import { PORTAL_CONFIGS } from '../shared/portalNavigation';
import { StudentAcademicProvider } from './StudentAcademicContext';

export function StudentLayout() {
  return (
    <StudentAcademicProvider>
      <PortalLayout {...PORTAL_CONFIGS.student} />
    </StudentAcademicProvider>
  );
}
