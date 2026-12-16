const ROLE_PAGES = {
  STUDENT: ['dashboard', 'courses', 'assignments', 'exams', 'calendar', 'announcements', 'notifications', 'library', 'profile', 'settings'],
  FACULTY: ['dashboard', 'courses', 'assignments', 'calendar', 'announcements', 'notifications', 'library', 'profile', 'settings'],
  HOD: ['dashboard', 'courses', 'assignments', 'calendar', 'announcements', 'notifications', 'library', 'profile', 'settings'],
  ADMIN: ['dashboard', 'announcements', 'notifications', 'library', 'profile', 'settings'],
};

export const PORTAL_PATHS = Object.freeze({
  ROLE_STUDENT: '/student',
  ROLE_FACULTY: '/faculty',
  ROLE_HOD: '/hod',
  ROLE_ADMIN: '/admin',
});

export function normalizeRole(role) {
  return typeof role === 'string' ? role.replace(/^ROLE_/, '') : '';
}

export function getPortalPathForRole(role) {
  return PORTAL_PATHS[role] || null;
}

export function canAccessPortal(user, requiredRole) {
  return user?.role === requiredRole && user?.accountStatus === 'APPROVED';
}

export function canAccessPage(role, page) {
  return ROLE_PAGES[normalizeRole(role)]?.includes(page) === true;
}

export function getRolePages(role) {
  return ROLE_PAGES[normalizeRole(role)] || [];
}
