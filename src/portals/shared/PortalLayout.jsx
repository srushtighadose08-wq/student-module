import React from 'react';
import { MainLayout } from '../../layouts/MainLayout';

export function PortalLayout({ basePath, label, navigationItems, mobileNavItems, children }) {
  return (
    <MainLayout
      portalBase={basePath}
      portalLabel={label}
      navigationItems={navigationItems}
      mobileNavItems={mobileNavItems}
    >
      {children}
    </MainLayout>
  );
}
