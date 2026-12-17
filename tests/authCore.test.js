import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuthService,
  fetchAuthoritativeInstitutionState,
  isSupabaseEmailVerified,
  mapSubmitRegistrationArgs,
  resolveInstitutionState,
  restoreSession,
  validateInstitutionRegistration,
  validateRegistration,
} from '../src/lib/authCore.js';
import {
  fetchDivisions,
  fetchProgramSemesters,
  fetchPrograms,
  fetchRegistrationCatalogue,
} from '../src/lib/academicCatalog.js';
import { createRpcInvoker, SupabaseRpcError } from '../src/lib/supabase.js';
import { canAccessPage } from '../src/lib/accessControl.js';

const ids = {
  department: '123e4567-e89b-42d3-a456-426614174000',
  program: '223e4567-e89b-42d3-a456-426614174001',
  semester: '323e4567-e89b-42d3-a456-426614174002',
  division: '423e4567-e89b-42d3-a456-426614174003',
  request: '523e4567-e89b-42d3-a456-426614174004',
};

const studentForm = (overrides = {}) => ({
  fullName: 'Alex Morgan',
  role: 'STUDENT',
  departmentId: ids.department,
  rollOrEmployeeNumber: '2026-CS-042',
  programId: ids.program,
  classDivisionId: ids.division,
  admissionYear: 2026,
  admissionType: 'REGULAR',
  semesterNumber: 1,
  allowsDsy: true,
  ...overrides,
});

class MockQuery {
  constructor(table, calls, rows, error) {
    this.table = table;
    this.calls = calls;
    this.rows = rows;
    this.error = error;
  }
  select(columns) { this.calls.push([this.table, 'select', columns]); return this; }
  eq(column, value) { this.calls.push([this.table, 'eq', column, value]); return this; }
  in(column, values) { this.calls.push([this.table, 'in', column, values]); return this; }
  order(column, options) { this.calls.push([this.table, 'order', column, options]); return this; }
  then(resolve, reject) {
    return Promise.resolve({ data: this.rows, error: this.error }).then(resolve, reject);
  }
}

function mockCatalogClient(rows = {}, errors = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push([table, 'from']);
      return new MockQuery(table, calls, rows[table] || [], errors[table] || null);
    },
  };
}

test('signup accepts verified-email-independent addresses and excludes privileged self-registration', () => {
  const valid = {
    email: 'person@any-domain.example',
    password: 'long-password',
    confirmPassword: 'long-password',
    role: 'STUDENT',
    admissionType: 'REGULAR',
  };
  assert.equal(validateRegistration(valid), null);
  assert.equal(validateRegistration({ ...valid, role: 'FACULTY' }), null);
  assert.match(validateRegistration({ ...valid, role: 'HOD' }), /Only student and faculty/);
  assert.match(validateRegistration({ ...valid, role: 'ADMIN' }), /Only student and faculty/);
});

test('student submit_registration mapping exactly uses the RPC argument contract', () => {
  assert.deepEqual(mapSubmitRegistrationArgs(studentForm()), {
    p_full_name: 'Alex Morgan',
    p_requested_role: 'STUDENT',
    p_department_id: ids.department,
    p_roll_or_employee_number: '2026-CS-042',
    p_program_id: ids.program,
    p_class_division_id: ids.division,
    p_admission_year: 2026,
    p_admission_type: 'REGULAR',
  });
});

test('faculty registration sends null student-only arguments', () => {
  assert.deepEqual(mapSubmitRegistrationArgs(studentForm({
    role: 'FACULTY',
    rollOrEmployeeNumber: 'FAC-204',
    programId: '',
    classDivisionId: '',
    admissionYear: '',
    admissionType: '',
    semesterNumber: undefined,
    allowsDsy: false,
  })), {
    p_full_name: 'Alex Morgan',
    p_requested_role: 'FACULTY',
    p_department_id: ids.department,
    p_roll_or_employee_number: 'FAC-204',
    p_program_id: null,
    p_class_division_id: null,
    p_admission_year: null,
    p_admission_type: null,
  });
});

test('DSY, semester, and admission-year constraints are validated', () => {
  const year = new Date().getFullYear();
  assert.equal(validateInstitutionRegistration(studentForm({
    admissionType: 'DSY',
    semesterNumber: 3,
    allowsDsy: true,
  }), 2026), null);
  assert.match(validateInstitutionRegistration(studentForm({
    admissionType: 'DSY',
    semesterNumber: 2,
    allowsDsy: true,
  }), 2026), /semester 3 or higher/);
  assert.match(validateInstitutionRegistration(studentForm({
    admissionType: 'DSY',
    semesterNumber: 3,
    allowsDsy: false,
  }), 2026), /not available for this program/);
  assert.match(validateInstitutionRegistration(studentForm({ admissionYear: 1999 }), year), new RegExp(`between 2000 and ${year}`));
  assert.match(validateInstitutionRegistration(studentForm({ admissionYear: year + 1 }), year), new RegExp(`between 2000 and ${year}`));
});

test('verified user without profile is incomplete; pending, rejected, and cancelled states stay gated', () => {
  assert.equal(isSupabaseEmailVerified({
    user: { email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: { role: 'ADMIN' } },
  }), true);
  assert.equal(isSupabaseEmailVerified({
    user: { email_confirmed_at: null, user_metadata: { role: 'ADMIN' } },
  }), false);
  assert.equal(resolveInstitutionState(null, null).state, 'registration_incomplete');
  assert.equal(resolveInstitutionState(
    { account_status: 'PENDING', role: null },
    { status: 'PENDING', requested_role: 'STUDENT' }
  ).state, 'registration_pending');
  const rejected = resolveInstitutionState(
    { account_status: 'REJECTED', role: null },
    { status: 'REJECTED', requested_role: 'STUDENT', rejection_reason: 'Missing transcript' }
  );
  assert.equal(rejected.state, 'registration_rejected');
  assert.equal(rejected.registration.rejection_reason, 'Missing transcript');
  assert.equal(resolveInstitutionState(
    { account_status: 'PENDING', role: null },
    { status: 'CANCELLED', requested_role: 'STUDENT' }
  ).state, 'registration_incomplete');
  assert.doesNotThrow(() => mapSubmitRegistrationArgs(studentForm()));
});

test('suspended accounts are blocked and all approved roles are authorized by account data', () => {
  assert.equal(resolveInstitutionState(
    { account_status: 'SUSPENDED', role: 'STUDENT' },
    { status: 'APPROVED' }
  ).state, 'account_suspended');

  for (const role of ['STUDENT', 'FACULTY', 'HOD', 'ADMIN']) {
    const registration = ['HOD', 'ADMIN'].includes(role) ? null : { status: 'APPROVED' };
    const result = resolveInstitutionState({
      id: ids.request,
      full_name: 'Authorized User',
      email: 'person@example.edu',
      role,
      account_status: 'APPROVED',
      department_id: ids.department,
      department: 'Engineering',
      phone: null,
      avatar_path: null,
      approved_at: '2026-01-01T00:00:00Z',
    }, registration);
    assert.equal(result.state, 'approved');
    assert.equal(result.user.role, `ROLE_${role}`);
  }
});

test('approved HOD and ADMIN without registration requests remain approved', () => {
  for (const role of ['HOD', 'ADMIN']) {
    assert.equal(resolveInstitutionState({ account_status: 'APPROVED', role }, null).state, 'approved');
  }
  assert.equal(resolveInstitutionState({ account_status: 'APPROVED', role: 'STUDENT' }, null).state, 'registration_incomplete');
});

test('protected route access is role-specific and unknown roles fail closed', () => {
  assert.equal(canAccessPage('ROLE_STUDENT', 'assignments'), true);
  assert.equal(canAccessPage('ROLE_FACULTY', 'exams'), false);
  assert.equal(canAccessPage('ROLE_HOD', 'exams'), false);
  assert.equal(canAccessPage('ROLE_ADMIN', 'assignments'), false);
  assert.equal(canAccessPage('ROLE_ADMIN', 'dashboard'), true);
  assert.equal(canAccessPage('ROLE_UNKNOWN', 'dashboard'), false);
});

test('catalogue uses active rows and eligible terms, and supports empty live configuration', async () => {
  const emptyClient = mockCatalogClient();
  const empty = await fetchRegistrationCatalogue(emptyClient);
  assert.deepEqual(empty, { departments: [], academicYears: [], eligibleTerms: [] });
  assert.equal(emptyClient.calls.some(([table]) => table === 'academic_terms'), true);
  assert.deepEqual(await fetchDivisions(emptyClient, [], []), []);

  const eligible = mockCatalogClient({
    departments: [{ id: ids.department, code: 'CSE', name: 'Computing', is_active: true }],
    academic_years: [{ id: ids.request, name: '2026-27', is_active: true }],
    academic_terms: [{ id: ids.semester, academic_year_id: ids.request, status: 'SELECTION_OPEN' }],
    programs: [{ id: ids.program, department_id: ids.department, allows_dsy: true, is_active: true }],
    program_semesters: [{ id: ids.semester, program_id: ids.program, semester_number: 3 }],
    class_divisions: [{ id: ids.division, program_semester_id: ids.semester, academic_term_id: ids.semester, is_active: true }],
  });
  const loaded = await fetchRegistrationCatalogue(eligible);
  assert.equal(loaded.departments.length, 1);
  assert.equal(loaded.eligibleTerms.length, 1);
  await fetchPrograms(eligible, ids.department);
  const semesters = await fetchProgramSemesters(eligible, ids.program);
  const divisions = await fetchDivisions(eligible, semesters, loaded.eligibleTerms);
  assert.equal(divisions.length, 1);
  assert.ok(eligible.calls.some((call) => call[0] === 'departments' && call[1] === 'eq' && call[2] === 'is_active' && call[3] === true));
  assert.ok(eligible.calls.some((call) => call[0] === 'programs' && call[1] === 'eq' && call[2] === 'is_active' && call[3] === true));
  assert.ok(eligible.calls.some((call) => call[0] === 'academic_terms' && call[1] === 'in' && call[2] === 'status' && call[3].join(',') === 'SELECTION_OPEN,ACTIVE'));
  assert.ok(eligible.calls.some((call) => call[0] === 'class_divisions' && call[1] === 'eq' && call[2] === 'is_active' && call[3] === true));
});

test('account RPC errors surface and no-argument contract RPCs are invoked without guessed arguments', async () => {
  const calls = [];
  const invoker = createRpcInvoker({
    rpc: async (...args) => {
      calls.push(args);
      if (args[0] === 'get_my_account') return { data: null, error: null };
      if (args[0] === 'get_my_registration') return { data: null, error: null };
      return { data: null, error: { message: 'permission denied', code: '42501' } };
    },
  });
  const state = await fetchAuthoritativeInstitutionState(invoker);
  assert.equal(state.state, 'registration_incomplete');
  assert.deepEqual(calls, [['get_my_account'], ['get_my_registration']]);
  const accountFailure = createRpcInvoker({
    rpc: async () => ({ data: null, error: { message: 'account lookup failed', code: 'XX000' } }),
  });
  await assert.rejects(fetchAuthoritativeInstitutionState(accountFailure), /requested operation could not be completed/i);
  await assert.rejects(invoker('submit_registration', {}), (error) => {
    assert.ok(error instanceof SupabaseRpcError);
    assert.match(error.message, /requested operation could not be completed/i);
    assert.equal(error.functionName, 'submit_registration');
    assert.equal(error.code, '42501');
    return true;
  });
});

test('only contract-defined zero-argument RPCs permit no argument object', async () => {
  const rpc = createRpcInvoker({ rpc: async (...args) => ({ data: args[0], error: null }) });
  assert.equal(await rpc('get_my_account'), 'get_my_account');
  assert.equal(await rpc('get_my_registration'), 'get_my_registration');
  assert.equal(await rpc('get_my_enrollments'), 'get_my_enrollments');
  assert.equal(await rpc('get_academic_management'), 'get_academic_management');
  assert.equal(await rpc('get_my_library_loans'), 'get_my_library_loans');
  assert.equal(await rpc('get_unread_notification_count'), 'get_unread_notification_count');
  assert.equal(await rpc('mark_all_notifications_read'), 'mark_all_notifications_read');
  assert.equal(await rpc('get_notification_preferences'), 'get_notification_preferences');
  await assert.rejects(rpc('submit_registration'), /Explicit argument object required/);
  await assert.rejects(rpc('get_my_subjects'), /Explicit argument object required/);
});

test('session restore and logout use Supabase Auth and propagate failures', async () => {
  let accountLoads = 0;
  const empty = await restoreSession({
    getSession: async () => ({ data: { session: null }, error: null }),
  }, async () => { accountLoads += 1; });
  assert.deepEqual(empty, { session: null, account: null });
  assert.equal(accountLoads, 0);

  const session = { access_token: 'access', user: { id: 'auth-user' } };
  const restored = await restoreSession({
    getSession: async () => ({ data: { session }, error: null }),
  }, async () => { accountLoads += 1; return { state: 'registration_incomplete' }; });
  assert.equal(restored.session, session);
  assert.deepEqual(restored.account, { state: 'registration_incomplete' });
  assert.equal(accountLoads, 1);
  await assert.rejects(restoreSession({
    getSession: async () => ({ data: null, error: new Error('session lookup failed') }),
  }, async () => null), /session lookup failed/);

  let signedOut = false;
  const auth = createAuthService({
    auth: { signOut: async () => { signedOut = true; return { data: {}, error: null }; } },
  });

  await auth.signOut();
  assert.equal(signedOut, true);
});

test('signup, email verification resend, and password recovery delegate to Supabase Auth', async () => {
  const calls = [];
  const auth = createAuthService({
    auth: {
      signUp: async (value) => { calls.push(['signUp', value]); return { data: { user: { id: 'auth-user' }, session: null }, error: null }; },
      resend: async (value) => { calls.push(['resend', value]); return { data: {}, error: null }; },
      resetPasswordForEmail: async (...value) => { calls.push(['resetPasswordForEmail', ...value]); return { data: {}, error: null }; },
      updateUser: async (value) => { calls.push(['updateUser', value]); return { data: { user: { id: 'auth-user' } }, error: null }; },
    },
  });
  await auth.signUp(' person@example.edu ', 'long-password', 'https://portal.example.edu');
  await auth.resendVerification(' person@example.edu ', 'https://portal.example.edu');
  await auth.resetPassword(' person@example.edu ', 'https://portal.example.edu');
  await auth.updatePassword('new-long-password');
  assert.deepEqual(calls.map(([name]) => name), ['signUp', 'resend', 'resetPasswordForEmail', 'updateUser']);
  assert.deepEqual(calls[0][1].options, { emailRedirectTo: 'https://portal.example.edu' });
  assert.deepEqual(calls[1][1], {
    type: 'signup',
    email: 'person@example.edu',
    options: { emailRedirectTo: 'https://portal.example.edu' },
  });
});
