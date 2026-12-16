import React from 'react';
import { useOutletContext } from 'react-router-dom';

export function PortalPage({ Component }) {
  const { setActivePage } = useOutletContext();
  return <Component setActivePage={setActivePage} />;
}
