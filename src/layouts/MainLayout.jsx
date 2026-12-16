import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { MobileNav } from './MobileNav';

export const MainLayout = ({
  children,
  portalBase,
  portalLabel,
  navigationItems,
  mobileNavItems,
}) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const activePage = location.pathname.slice(portalBase.length).split('/').filter(Boolean)[0] || 'dashboard';
  const currentPage = navigationItems.find((item) => item.id === activePage);
  const pageTitle = currentPage ? currentPage.label : `${portalLabel} Portal`;
  const setActivePage = (page) => {
    const target = String(page).replace(/^\/+/, '');
    const portalPrefix = `${portalBase.slice(1)}/`;
    navigate(target.startsWith(portalPrefix) ? `/${target}` : `${portalBase}/${target}`);
  };

  const toggleSidebar = () => {
    // If screen is mobile/tablet, toggle mobile drawer
    if (window.innerWidth < 1024) {
      setIsMobileDrawerOpen(!isMobileDrawerOpen);
    } else {
      setIsSidebarOpen(!isSidebarOpen);
    }
  };

  const closeMobileSidebar = () => {
    setIsMobileDrawerOpen(false);
  };

  return (
    <div className="app-container">
      {/* Mobile Backdrop */}
      {isMobileDrawerOpen && (
        <div className="sidebar-backdrop" onClick={closeMobileSidebar} />
      )}

      {/* Sidebar Navigation */}
      <Sidebar 
        activePage={activePage} 
        setActivePage={setActivePage} 
        isMobileOpen={isMobileDrawerOpen} 
        closeMobileSidebar={closeMobileSidebar} 
        navItems={navigationItems}
        portalLabel={portalLabel}
      />

      {/* Main Wrapper */}
      <div className={`main-wrapper ${isSidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
        <Navbar 
          pageTitle={pageTitle} 
          toggleSidebar={toggleSidebar} 
          setActivePage={setActivePage} 
        />

        <main className="content-area">
          {children || <Outlet context={{ activePage, setActivePage }} />}
        </main>

        {/* Mobile Bottom Navigation */}
        <MobileNav activePage={activePage} setActivePage={setActivePage} items={mobileNavItems} />
      </div>
    </div>
  );
};
