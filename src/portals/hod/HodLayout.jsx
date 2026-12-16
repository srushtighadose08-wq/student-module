import React from 'react';
import { PortalLayout } from '../shared/PortalLayout';
import { PORTAL_CONFIGS } from '../shared/portalNavigation';

export function HodLayout() {
  return <PortalLayout {...PORTAL_CONFIGS.hod} />;
}
