import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  getPortalLoginPath,
  getSafePortalReturnPath,
  normalizePortalRole,
  validateRegistration,
} from '../src/lib/authCore.js';

test('portal login paths cover all four authoritative roles', () => {
  assert.equal(getPortalLoginPath('ROLE_STUDENT'), '/student/login');
  assert.equal(getPortalLoginPath('ROLE_FACULTY'), '/faculty/login');
  assert.equal(getPortalLoginPath('ROLE_HOD'), '/hod/login');
  assert.equal(getPortalLoginPath('ROLE_ADMIN'), '/admin/login');
  assert.equal(normalizePortalRole('ROLE_STUDENT'), 'STUDENT');
});

test('safe internal return paths stay inside the authorized portal', () => {
  assert.equal(getSafePortalReturnPath('/student/subjects', 'ROLE_STUDENT'), '/student/subjects');
  assert.equal(getSafePortalReturnPath('/faculty/dashboard', 'ROLE_FACULTY'), '/faculty/dashboard');
  assert.equal(getSafePortalReturnPath('//evil.example', 'ROLE_STUDENT'), null);
  assert.equal(getSafePortalReturnPath('https://evil.example', 'ROLE_STUDENT'), null);
  assert.equal(getSafePortalReturnPath('/admin/dashboard', 'ROLE_STUDENT'), null);
  assert.equal(getSafePortalReturnPath('/student/dashboard', 'ROLE_STUDENT'), '/student/dashboard');
});

test('generic and role-specific registration remains limited to student and faculty', () => {
  const base = { email: 'person@example.edu', password: 'long-password', confirmPassword: 'long-password', admissionType: 'REGULAR' };
  assert.equal(validateRegistration({ ...base, role: 'STUDENT' }), null);
  assert.equal(validateRegistration({ ...base, role: 'FACULTY' }), null);
  assert.match(validateRegistration({ ...base, role: 'HOD' }), /Only student and faculty/);
  assert.match(validateRegistration({ ...base, role: 'ADMIN' }), /Only student and faculty/);
});

test('portal selection and public route declarations preserve required destinations', () => {
  const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const selection = fs.readFileSync(new URL('../src/pages/PortalSelection.jsx', import.meta.url), 'utf8');

  assert.match(selection, /destination: '\/student\/login'/);
  assert.match(selection, /destination: '\/faculty\/login'/);
  assert.match(selection, /destination: '\/hod\/login'/);
  assert.match(selection, /destination: '\/admin\/login'/);
  assert.match(app, /path: '\/student\/register'/);
  assert.match(app, /path: '\/faculty\/register'/);
  assert.doesNotMatch(app, /path: '\/hod\/register'/);
  assert.doesNotMatch(app, /path: '\/admin\/register'/);
});
