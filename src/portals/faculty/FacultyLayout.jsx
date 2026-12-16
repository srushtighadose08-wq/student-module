import React from 'react';
import { PortalLayout } from '../shared/PortalLayout';
import { PORTAL_CONFIGS } from '../shared/portalNavigation';

export function FacultyLayout() {
  return <PortalLayout {...PORTAL_CONFIGS.faculty} />;
}
