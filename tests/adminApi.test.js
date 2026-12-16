import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAdminApi } from '../src/api/admin.js';
import {
  filterAdminDepartments,
  filterAdminPrograms,
  formatInstitutionalDateTime,
  getNextAcademicTermStatus,
  getProgramSemesters,
  getSelectionWindowState,
  mapCreateAcademicTermArgs,
  mapCreateAcademicYearArgs,
  mapSelectionWindowArgs,
  toInstitutionalDateTimeInput,
  toInstitutionalTimestamp,
} from '../src/lib/adminCore.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const yearId = '123e4567-e89b-42d3-a456-426614174000';
const termId = '223e4567-e89b-42d3-a456-426614174000';
const logId = '323e4567-e89b-42d3-a456-426614174000';

function makeApi(responses = {}, client = {}) {
  const calls = [];
  const invoke = async (name, args) => {
    calls.push({ name, args });
    if (responses[name] instanceof Error) throw responses[name];
    return responses[name] ?? [];
  };
  return { api: createAdminApi(client, invoke), calls };
}

function makeReadClient(rowsByTable = {}, queries = []) {
  return {
    from(table) {
      const filters = [];
      const query = {
        select(columns, options) {
          query.columns = columns;
          query.options = options;
          return query;
        },
        eq(column, value) { filters.push((row) => row[column] === value); return query; },
        gte(column, value) { filters.push((row) => String(row[column]) >= String(value)); return query; },
        lte(column, value) { filters.push((row) => String(row[column]) <= String(value)); return query; },
        order(column, options) { query.sort = { column, options }; return query; },
        limit(value) { query.limitValue = value; return query; },
        range(from, to) { query.rangeValue = [from, to]; return query; },
        then(resolve, reject) {
          queries.push({ table, columns: query.columns, options: query.options, limit: query.limitValue, range: query.rangeValue });
          const rows = (rowsByTable[table] || []).filter((row) => filters.every((filter) => filter(row)));
          if (query.options?.head) {
            return Promise.resolve({ data: null, error: null, count: rows.length }).then(resolve, reject);
          }
          const ordered = query.sort
            ? [...rows].sort((a, b) => String(a[query.sort.column]).localeCompare(String(b[query.sort.column])))
            : rows;
          const ranged = query.rangeValue ? ordered.slice(query.rangeValue[0], query.rangeValue[1] + 1) : ordered;
          return Promise.resolve({ data: query.limitValue ? ranged.slice(0, query.limitValue) : ranged, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test('academic year and activation map exact RPC arguments and preserve UUID results', async () => {
  const { api, calls } = makeApi({
    create_academic_year: yearId,
    activate_academic_year: yearId,
  });
  const created = await api.createAcademicYear({ name: '  2026–2027  ', startDate: '2026-06-01', endDate: '2027-05-31' });
  const activated = await api.activateAcademicYear(yearId);
  assert.equal(created, yearId);
  assert.equal(activated, yearId);
  assert.deepEqual(calls, [
    { name: 'create_academic_year', args: { p_name: '2026–2027', p_start_date: '2026-06-01', p_end_date: '2027-05-31' } },
    { name: 'activate_academic_year', args: { p_academic_year_id: yearId } },
  ]);
});

test('academic management is loaded from its zero-argument authoritative RPC', async () => {
  const record = {
    academic_year_id: yearId,
    name: 'FY 2026',
    start_date: '2026-06-01',
    end_date: '2027-05-31',
    is_active: true,
    terms: [{
      academic_term_id: termId,
      name: 'Odd term',
      term_type: 'ODD',
      status: 'PLANNED',
      start_date: '2026-06-01',
      end_date: '2026-11-30',
      selection_open_at: null,
      selection_close_at: null,
      selection_available: false,
    }],
  };
  const { api, calls } = makeApi({ get_academic_management: [record] });
  assert.deepEqual(await api.getAcademicManagement(), [record]);
  assert.deepEqual(calls, [{ name: 'get_academic_management', args: undefined }]);
  const invalid = makeApi({ get_academic_management: [{ ...record, terms: [{ ...record.terms[0], selection_available: null }] }] });
  await assert.rejects(invalid.api.getAcademicManagement(), /invalid academic term record/);
});

test('academic year validation matches backend name and date constraints', () => {
  assert.deepEqual(mapCreateAcademicYearArgs({ name: 'FY 2026', startDate: '2026-06-01', endDate: '2027-05-31' }), {
    p_name: 'FY 2026', p_start_date: '2026-06-01', p_end_date: '2027-05-31',
  });
  assert.throws(() => mapCreateAcademicYearArgs({ name: 'FY', startDate: '2026-06-01', endDate: '2027-05-31' }), /3 and 50/);
  assert.throws(() => mapCreateAcademicYearArgs({ name: 'FY 2026', startDate: '2027-05-31', endDate: '2026-06-01' }), /after its start date/);
  assert.throws(() => mapCreateAcademicYearArgs({ name: 'FY 2026', startDate: '2026-02-30', endDate: '2027-05-31' }), /valid calendar date/);
});

test('academic term uses exact RPC mapping, ODD/EVEN enum and year-bounded dates', async () => {
  const { api, calls } = makeApi({ create_academic_term: termId });
  const academicYear = { id: yearId, start_date: '2026-06-01', end_date: '2027-05-31' };
  await api.createAcademicTerm({
    academicYearId: yearId,
    academicYear,
    name: 'Odd term',
    termType: 'ODD',
    startDate: '2026-06-01',
    endDate: '2026-11-30',
    selectionOpenAt: '2099-06-01T10:00',
    selectionCloseAt: '2099-06-10T17:00',
  });
  assert.deepEqual(calls[0], {
    name: 'create_academic_term',
    args: {
      p_academic_year_id: yearId,
      p_name: 'Odd term',
      p_term_type: 'ODD',
      p_start_date: '2026-06-01',
      p_end_date: '2026-11-30',
      p_selection_open_at: '2099-06-01T04:30:00.000Z',
      p_selection_close_at: '2099-06-10T11:30:00.000Z',
    },
  });
  const args = mapCreateAcademicTermArgs({
    academicYearId: yearId, academicYear, name: 'Even term', termType: 'EVEN',
    startDate: '2026-12-01', endDate: '2027-05-31',
  });
  assert.equal(args.p_selection_open_at, null);
  assert.equal(args.p_selection_close_at, null);
});

test('academic term rejects invalid type, partial windows, reversed dates and dates outside the year', () => {
  const academicYear = { id: yearId, start_date: '2026-06-01', end_date: '2027-05-31' };
  const fields = {
    academicYearId: yearId, academicYear, name: 'Odd', termType: 'ODD',
    startDate: '2026-06-01', endDate: '2026-11-30',
  };
  assert.throws(() => mapCreateAcademicTermArgs({ ...fields, termType: 'SUMMER' }), /ODD or EVEN/);
  assert.throws(() => mapCreateAcademicTermArgs({ ...fields, selectionOpenAt: '2099-01-01T09:00' }), /both selection-window/);
  assert.throws(() => mapCreateAcademicTermArgs({ ...fields, startDate: '2027-01-01', endDate: '2026-11-30' }), /after its start date/);
  assert.throws(() => mapCreateAcademicTermArgs({ ...fields, startDate: '2026-05-31' }), /within the selected academic year/);
  assert.throws(() => mapCreateAcademicTermArgs({ ...fields, selectionOpenAt: '2099-01-02T09:00', selectionCloseAt: '2099-01-01T09:00' }), /after its opening time/);
});

test('selection-window timestamps use Asia/Kolkata and enforce lifecycle extension rules', async () => {
  assert.equal(toInstitutionalTimestamp('2026-03-01T10:00'), '2026-03-01T04:30:00.000Z');
  assert.equal(toInstitutionalDateTimeInput('2026-03-01T04:30:00.000Z'), '2026-03-01T10:00');
  assert.match(formatInstitutionalDateTime('2026-03-01T04:30:00.000Z'), /10:00/);
  const currentOpenAt = '2099-06-01T04:30:17.000Z';
  const currentCloseAt = '2099-06-10T11:30:28.000Z';
  const args = mapSelectionWindowArgs({
    termId, status: 'SELECTION_OPEN',
    openAt: '2099-06-01T10:00',
    closeAt: '2099-06-12T17:00',
    currentOpenAt, currentCloseAt,
  });
  assert.deepEqual(args, {
    p_academic_term_id: termId,
    p_open_at: currentOpenAt,
    p_close_at: '2099-06-12T11:30:00.000Z',
  });
  const { api, calls } = makeApi({ configure_selection_window: termId });
  await api.configureSelectionWindow({
    termId, status: 'PLANNED',
    openAt: '2099-06-01T10:00',
    closeAt: '2099-06-12T17:00',
  });
  assert.deepEqual(calls[0], {
    name: 'configure_selection_window',
    args: {
      p_academic_term_id: termId,
      p_open_at: '2099-06-01T04:30:00.000Z',
      p_close_at: '2099-06-12T11:30:00.000Z',
    },
  });
  assert.throws(() => mapSelectionWindowArgs({
    termId, status: 'SELECTION_OPEN', openAt: '2099-06-01T10:00',
    closeAt: '2099-06-09T17:00', currentOpenAt, currentCloseAt,
  }), /only be extended/);
  assert.throws(() => mapSelectionWindowArgs({
    termId, status: 'ACTIVE', openAt: '2099-06-01T10:00', closeAt: '2099-06-12T17:00',
  }), /PLANNED or SELECTION_OPEN/);
});

test('term lifecycle permits only the next backend stage and keeps backend transition outcome', async () => {
  assert.equal(getNextAcademicTermStatus('PLANNED'), 'SELECTION_OPEN');
  assert.equal(getNextAcademicTermStatus('SELECTION_OPEN'), 'ACTIVE');
  assert.equal(getNextAcademicTermStatus('ACTIVE'), 'COMPLETED');
  assert.equal(getNextAcademicTermStatus('COMPLETED'), 'ARCHIVED');
  assert.equal(getNextAcademicTermStatus('ARCHIVED'), null);
  const { api, calls } = makeApi({
    transition_academic_term: {
      academic_term_id: termId, previous_status: 'ACTIVE', status: 'COMPLETED', changed: true,
      cancelled_requests: 2, completed_allocations: 3,
    },
  });
  const result = await api.transitionAcademicTerm(termId, 'ACTIVE', 'COMPLETED');
  assert.equal(result.cancelled_requests, 2);
  assert.equal(result.completed_allocations, 3);
  assert.deepEqual(calls[0], { name: 'transition_academic_term', args: { p_academic_term_id: termId, p_new_status: 'COMPLETED' } });
  assert.throws(() => api.transitionAcademicTerm(termId, 'PLANNED', 'ACTIVE'), /next permitted lifecycle status/);
});

test('selection-window display distinguishes backend-open, upcoming, expired and unconfigured states', () => {
  const now = Date.parse('2026-01-01T00:00:00.000Z');
  assert.equal(getSelectionWindowState({ selection_open_at: null }, now), 'NOT_CONFIGURED');
  assert.equal(getSelectionWindowState({ selection_open_at: '2026-02-01T00:00:00Z', selection_close_at: '2026-03-01T00:00:00Z' }, now), 'UPCOMING');
  assert.equal(getSelectionWindowState({ selection_open_at: '2025-02-01T00:00:00Z', selection_close_at: '2025-03-01T00:00:00Z' }, now), 'EXPIRED');
  assert.equal(getSelectionWindowState({ selection_open_at: '2025-12-31T00:00:00Z', selection_close_at: '2026-02-01T00:00:00Z', selection_available: true }, now), 'OPEN');
});

test('department and program search/filtering preserves live three- and four-year structures', () => {
  const departments = [
    { id: 'd1', code: 'CS', name: 'Computer Science', is_active: true },
    { id: 'd2', code: 'ES', name: 'Engineering Science', is_active: true },
    { id: 'd3', code: 'ME', name: 'Mechanical', is_active: false },
  ];
  assert.deepEqual(filterAdminDepartments(departments, 'engineering', 'true').map((item) => item.id), ['d2']);
  const programs = [
    { id: 'p3', department_id: 'd1', code: 'BCA', name: 'Computer Applications', degree_type: 'BCA', duration_years: 3, total_semesters: 6 },
    { id: 'p4', department_id: 'd1', code: 'BE', name: 'Computer Engineering', degree_type: 'BE', duration_years: 4, total_semesters: 8 },
    { id: 'p5', department_id: 'd2', code: 'BSC', name: 'Applied Science', degree_type: 'BSc', duration_years: 3, total_semesters: 6 },
  ];
  assert.deepEqual(filterAdminPrograms(programs, 'd1', 'computer').map((item) => item.duration_years), [3, 4]);
  const semesters = [
    { program_id: 'p4', semester_number: 2 },
    { program_id: 'p4', semester_number: 1 },
    { program_id: 'p3', semester_number: 1 },
  ];
  assert.deepEqual(getProgramSemesters(semesters, 'p4').map((item) => item.semester_number), [1, 2]);
});

test('directory queries use only authorized table reads and empty catalogues remain empty', async () => {
  const queries = [];
  const client = makeReadClient({
    departments: [],
    programs: [
      { id: 'p3', department_id: 'd1', duration_years: 3, total_semesters: 6 },
      { id: 'p4', department_id: 'd1', duration_years: 4, total_semesters: 8 },
    ],
    program_semesters: [],
  }, queries);
  const { api } = makeApi({}, client);
  const data = await api.getDirectoryCatalogue();
  assert.deepEqual(data.departments, []);
  assert.deepEqual(data.semesters, []);
  assert.deepEqual(data.programs.map((program) => program.total_semesters), [6, 8]);
  assert.deepEqual(queries.map((query) => query.table).sort(), ['departments', 'program_semesters', 'programs']);
  assert.ok(queries.every((query) => !['profiles', 'auth.users'].includes(query.table)));
});

test('authorized direct table reads paginate without silently truncating directory data', async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({
    id: `d${String(index).padStart(3, '0')}`,
    code: `D${index}`,
    name: `Department ${index}`,
    is_active: true,
  }));
  const queries = [];
  const { api } = makeApi({}, makeReadClient({ departments: rows }, queries));
  assert.equal((await api.getDepartments()).length, 501);
  assert.deepEqual(queries.filter((query) => query.table === 'departments').map((query) => query.range), [[0, 499], [500, 999]]);
});

test('Admin dashboard reports real empty states and only counts RLS-visible records', async () => {
  const queries = [];
  const { api } = makeApi({}, makeReadClient({}, queries));
  const overview = await api.getDashboardOverview();
  assert.deepEqual(overview.academicManagement, []);
  assert.deepEqual(overview.departments, []);
  assert.deepEqual(overview.programs, []);
  assert.deepEqual(overview.counts, { divisions: 0, offerings: 0, activeAllocations: 0, activeEnrollments: 0 });
  assert.deepEqual(overview.events, []);
  assert.deepEqual(overview.announcements, []);
  assert.deepEqual(overview.recentAuditLogs, []);
  assert.ok(queries.every((query) => !['profiles', 'student_profiles', 'faculty_profiles', 'registration_requests'].includes(query.table)));
});

test('audit RPC maps its exact server-side filters and rejects invalid pagination', async () => {
  const audit = {
    id: logId,
    created_at: '2026-01-01T00:00:00.000Z',
    action: 'CREATE',
    entity_type: 'academic_years',
    actor_id: yearId,
    actor_name: 'Administrator',
    old_data: null,
    new_data: { name: 'FY' },
  };
  const { api, calls } = makeApi({ get_audit_logs: [audit] });
  assert.deepEqual(await api.getAuditLogs({
    entityType: ' academic_years ', actorId: yearId, action: ' create ',
    from: '2025-12-31T00:00:00.000Z', until: '2026-01-02T00:00:00.000Z', limit: 50, offset: 100,
  }), [audit]);
  assert.deepEqual(calls[0], {
    name: 'get_audit_logs',
    args: {
      p_entity_type: 'academic_years',
      p_actor_id: yearId,
      p_action: 'create',
      p_from: '2025-12-31T00:00:00.000Z',
      p_until: '2026-01-02T00:00:00.000Z',
      p_limit: 50,
      p_offset: 100,
    },
  });
  await assert.rejects(api.getAuditLogs({ limit: 201 }), /limit from 1 to 200/);
  await assert.rejects(api.getAuditLogs({ offset: -1 }), /non-negative offset/);
  await assert.rejects(api.getAuditLogs({ from: '2026-02-01T00:00:00Z', until: '2026-01-01T00:00:00Z' }), /after its start time/);
});

test('Admin audit and academic reads surface backend errors rather than empty success-shaped data', async () => {
  const { api } = makeApi({ get_audit_logs: new Error('audit permission denied') });
  await assert.rejects(api.getAuditLogs(), /audit permission denied/);
  const failedTransition = makeApi({ transition_academic_term: new Error('pending selections remain') });
  await assert.rejects(failedTransition.api.transitionAcademicTerm(termId, 'SELECTION_OPEN', 'ACTIVE'), /pending selections remain/);
});

test('Admin mutations propagate RPC errors and duplicate requests are single-flight', async () => {
  let release;
  const calls = [];
  const invoke = async (name, args) => {
    calls.push({ name, args });
    return new Promise((resolve) => { release = () => resolve(yearId); });
  };
  const api = createAdminApi({}, invoke);
  const first = api.createAcademicYear({ name: 'FY 2026', startDate: '2026-06-01', endDate: '2027-05-31' });
  const duplicate = api.createAcademicYear({ name: 'FY 2026', startDate: '2026-06-01', endDate: '2027-05-31' });
  await Promise.resolve();
  assert.equal(calls.length, 1);
  release();
  await Promise.all([first, duplicate]);

  const failed = createAdminApi({}, async () => { throw new Error('RPC denied'); });
  await assert.rejects(failed.activateAcademicYear(yearId), /RPC denied/);
});

test('Admin portal remains exact-role guarded and routes shared modules without legacy pages', async () => {
  const routes = await readFile(path.join(root, 'src/portals/admin/AdminRoutes.jsx'), 'utf8');
  assert.match(routes, /RequireRole role="ROLE_ADMIN"/);
  for (const route of ['academic-years', 'academic-terms', 'selection-windows', 'departments', 'programs', 'users', 'registrations', 'oversight', 'activity', 'audit-logs', 'library', 'announcements', 'calendar', 'notifications', 'profile', 'settings']) {
    assert.ok(routes.includes(`path: '${route}'`), `missing Admin route ${route}`);
  }
  assert.doesNotMatch(routes, /import\(['"]\.\.\/\.\.\/pages\//);
  assert.match(routes, /SharedLibraryPage/);
  assert.match(routes, /SharedNotificationsPage/);
});

test('Admin API exposes no provisioning or direct-mutation operation', () => {
  const api = createAdminApi({}, async () => yearId);
  assert.equal(typeof api.reviewRegistration, 'undefined');
  assert.equal(typeof api.provisionAccount, 'undefined');
  assert.equal(typeof api.suspendAccount, 'undefined');
  assert.equal(typeof api.updateProfile, 'undefined');
  assert.equal(typeof api.deleteRecord, 'undefined');
});
