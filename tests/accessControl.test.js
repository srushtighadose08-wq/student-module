import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessPortal,
  getPortalPathForRole,
} from '../src/lib/accessControl.js';

const roles = [
  ['ROLE_STUDENT', '/student'],
  ['ROLE_FACULTY', '/faculty'],
  ['ROLE_HOD', '/hod'],
  ['ROLE_ADMIN', '/admin'],
];

test('each authoritative role maps to its own dedicated portal', () => {
  for (const [role, path] of roles) {
    assert.equal(getPortalPathForRole(role), path);
    assert.equal(canAccessPortal({ role, accountStatus: 'APPROVED' }, role), true);

    for (const [otherRole] of roles.filter(([candidate]) => candidate !== role)) {
      assert.equal(canAccessPortal({ role, accountStatus: 'APPROVED' }, otherRole), false);
    }
  }
});

test('unapproved accounts and unknown roles cannot access a portal', () => {
  assert.equal(canAccessPortal({ role: 'ROLE_STUDENT', accountStatus: 'PENDING' }, 'ROLE_STUDENT'), false);
  assert.equal(canAccessPortal({ role: 'ROLE_STUDENT', accountStatus: 'SUSPENDED' }, 'ROLE_STUDENT'), false);
  assert.equal(canAccessPortal({ role: 'ROLE_UNKNOWN', accountStatus: 'APPROVED' }, 'ROLE_STUDENT'), false);
  assert.equal(getPortalPathForRole('ROLE_UNKNOWN'), null);
});
