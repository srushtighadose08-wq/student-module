import { createRpcInvoker, getSupabaseClient } from '../lib/supabase.js';
import { createSingleFlight, requireRpcArray, requireRpcRecord, requireRpcRecords, requireUuid } from '../lib/studentCore.js';
import {
  getNextAcademicTermStatus,
  mapCreateAcademicTermArgs,
  mapCreateAcademicYearArgs,
  mapSelectionWindowArgs,
} from '../lib/adminCore.js';

const TABLE_PAGE_SIZE = 500;

function throwQueryError(operation, error) {
  if (!error) return;
  const failure = new Error(`${operation} failed: ${error.message || 'Supabase request failed.'}`);
  failure.code = error.code;
  failure.cause = error;
  throw failure;
}

async function queryRows(query, operation) {
  const { data, error } = await query;
  throwQueryError(operation, error);
  return requireRpcArray(data, operation);
}

async function queryCount(query, operation) {
  const { count, error } = await query;
  throwQueryError(operation, error);
  if (!Number.isInteger(count) || count < 0) throw new Error(`Supabase returned an invalid ${operation} count.`);
  return count;
}

async function tableRows(client, table, columns, orderColumn = null) {
  const rows = [];
  for (let offset = 0; ; offset += TABLE_PAGE_SIZE) {
    let query = client.from(table).select(columns)
      .order(orderColumn || 'id', { ascending: true });
    if (orderColumn && orderColumn !== 'id') query = query.order('id', { ascending: true });
    const page = await queryRows(query.range(offset, offset + TABLE_PAGE_SIZE - 1), table);
    rows.push(...page);
    if (page.length < TABLE_PAGE_SIZE) return rows;
  }
}

function tableCount(client, table, column = null, value = null) {
  let query = client.from(table).select('id', { count: 'exact', head: true });
  if (column) query = query.eq(column, value);
  return queryCount(query, table);
}

function requireUuidResult(value, label) {
  return requireUuid(value, label);
}

function validateAcademicManagement(value) {
  return requireRpcRecords(value, 'academic management').map((year) => {
    requireUuid(year.academic_year_id, 'Academic year ID');
    if (typeof year.name !== 'string' || typeof year.is_active !== 'boolean'
      || !Array.isArray(year.terms)) {
      throw new Error('Supabase returned an invalid academic year record.');
    }
    for (const term of year.terms) {
      requireUuid(term.academic_term_id, 'Academic term ID');
      if (typeof term.status !== 'string' || typeof term.selection_available !== 'boolean') {
        throw new Error('Supabase returned an invalid academic term record.');
      }
    }
    return year;
  });
}

function validateAuditLogs(value) {
  return requireRpcRecords(value, 'audit logs').map((entry) => {
    requireUuid(entry.id, 'Audit log ID');
    if (typeof entry.created_at !== 'string' || typeof entry.action !== 'string'
      || typeof entry.entity_type !== 'string') {
      throw new Error('Supabase returned an invalid audit log record.');
    }
    return entry;
  });
}

export function createAdminApi(client, invokeRpc = createRpcInvoker(client), now = () => new Date()) {
  const runSingleFlight = createSingleFlight();
  const mutation = (name, args, label, validate = requireUuidResult) =>
    runSingleFlight(`admin:${name}:${JSON.stringify(args)}`, async () => validate(
      await invokeRpc(name, args),
      label
    ));

  const getAcademicManagement = async () =>
    validateAcademicManagement(await invokeRpc('get_academic_management'));

  const getDepartments = async () => tableRows(
    client,
    'departments',
    'id,code,name,is_active',
    'name'
  );

  const getPrograms = async () => tableRows(
    client,
    'programs',
    'id,department_id,code,name,degree_type,duration_years,total_semesters,allows_dsy,is_active',
    'name'
  );

  const getProgramSemesters = async () => tableRows(
    client,
    'program_semesters',
    'id,program_id,semester_number,semester_type,year_number',
    'semester_number'
  );

  const getDirectoryCatalogue = async () => {
    const [departments, programs, semesters] = await Promise.all([
      getDepartments(),
      getPrograms(),
      getProgramSemesters(),
    ]);
    return { departments, programs, semesters };
  };

  const getAuditLogs = async (filters = {}) => {
    const limit = filters.limit ?? 100;
    const offset = filters.offset ?? 0;
    if (!Number.isInteger(limit) || limit < 1 || limit > 200
      || !Number.isInteger(offset) || offset < 0) {
      throw new TypeError('Audit pagination requires a limit from 1 to 200 and a non-negative offset.');
    }
    const actorId = filters.actorId ? requireUuid(filters.actorId, 'Audit actor ID') : null;
    const from = filters.from || null;
    const until = filters.until || null;
    if (from && Number.isNaN(Date.parse(from))) throw new TypeError('Audit start time is invalid.');
    if (until && Number.isNaN(Date.parse(until))) throw new TypeError('Audit end time is invalid.');
    if (from && until && Date.parse(until) <= Date.parse(from)) {
      throw new TypeError('Audit end time must be after its start time.');
    }
    return validateAuditLogs(await invokeRpc('get_audit_logs', {
      p_entity_type: filters.entityType?.trim() || null,
      p_actor_id: actorId,
      p_action: filters.action?.trim() || null,
      p_from: from,
      p_until: until,
      p_limit: limit,
      p_offset: offset,
    }));
  };

  const getDashboardOverview = async () => {
    const from = now();
    const until = new Date(from.getTime() + 30 * 24 * 60 * 60 * 1000);
    const [
      academicManagement,
      departments,
      programs,
      divisions,
      offerings,
      activeAllocations,
      activeEnrollments,
      announcements,
      events,
      recentAuditLogs,
    ] = await Promise.all([
      getAcademicManagement(),
      getDepartments(),
      getPrograms(),
      tableCount(client, 'class_divisions', 'is_active', true),
      tableCount(client, 'subject_offerings', 'is_active', true),
      tableCount(client, 'faculty_allocations', 'status', 'ACTIVE'),
      tableCount(client, 'student_enrollments', 'status', 'ACTIVE'),
      queryRows(
        client.from('announcements')
          .select('id,title,message,published_at,expires_at')
          .eq('is_published', true)
          .order('published_at', { ascending: false })
          .limit(25),
        'announcements'
      ).then((rows) => rows
        .filter((item) => !item.expires_at || Date.parse(item.expires_at) > from.getTime())
        .slice(0, 5)),
      queryRows(
        client.from('calendar_events')
          .select('id,title,event_type,starts_at,ends_at,is_cancelled')
          .eq('is_cancelled', false)
          .gte('starts_at', from.toISOString())
          .lte('starts_at', until.toISOString())
          .order('starts_at', { ascending: true })
          .limit(5),
        'calendar events'
      ),
      getAuditLogs({ limit: 5, offset: 0 }),
    ]);
    return {
      academicManagement,
      departments,
      programs,
      counts: { divisions, offerings, activeAllocations, activeEnrollments },
      announcements,
      events,
      recentAuditLogs,
    };
  };

  const getAcademicMonitoring = async () => {
    const [academicManagement, departments, programs, semesters, divisions, subjects,
      components, offerings, allocations, classTeachers, enrollments, electives, units, topics] = await Promise.all([
      getAcademicManagement(),
      getDepartments(),
      getPrograms(),
      getProgramSemesters(),
      tableRows(client, 'class_divisions', 'id,program_semester_id,academic_term_id,division_code,display_name,is_active,capacity'),
      tableRows(client, 'subjects', 'id,program_semester_id,subject_code,subject_name,is_elective,is_active'),
      tableRows(client, 'subject_components', 'id,subject_id,component_type,credits,is_active'),
      tableRows(client, 'subject_offerings', 'id,subject_component_id,class_division_id,is_active'),
      tableRows(client, 'faculty_allocations', 'id,subject_offering_id,faculty_id,status,allocated_at,ended_at'),
      tableRows(client, 'class_teacher_assignments', 'id,class_division_id,faculty_id,is_active,assigned_at,ended_at'),
      tableRows(client, 'student_enrollments', 'id,class_division_id,academic_term_id,status'),
      tableRows(client, 'student_elective_allocations', 'id,enrollment_id,subject_id,assigned_at'),
      tableRows(client, 'curriculum_units', 'id,subject_id,unit_number,title,status,estimated_hours'),
      tableRows(client, 'curriculum_topics', 'id,unit_id,topic_number,title,status'),
    ]);
    return {
      academicManagement, departments, programs, semesters, divisions, subjects, components,
      offerings, allocations, classTeachers, enrollments, electives, units, topics,
    };
  };

  const getActivityMonitoring = async () => {
    const [academicManagement, departments, programs, semesters, divisions, components, offerings,
      materials, assignments, attendanceSessions, examinations, onlineTests] = await Promise.all([
      getAcademicManagement(),
      getDepartments(),
      getPrograms(),
      getProgramSemesters(),
      tableRows(client, 'class_divisions', 'id,program_semester_id,academic_term_id,division_code,display_name'),
      tableRows(client, 'subject_components', 'id,subject_id,component_type'),
      tableRows(client, 'subject_offerings', 'id,subject_component_id,class_division_id'),
      tableRows(client, 'study_materials', 'id,title,material_type,subject_offering_id,status,published_at'),
      tableRows(client, 'assignments', 'id,title,subject_offering_id,status,due_at'),
      tableRows(client, 'attendance_sessions', 'id,subject_offering_id,status,session_date,topic'),
      tableRows(client, 'examinations', 'id,title,subject_offering_id,status,exam_date,published_at'),
      tableRows(client, 'online_tests', 'id,title,subject_offering_id,status,available_from,available_until,results_released'),
    ]);
    return {
      academicManagement, departments, programs, semesters, divisions, components, offerings,
      materials, assignments, attendanceSessions, examinations, onlineTests,
    };
  };

  const createAcademicYear = (fields) => {
    const args = mapCreateAcademicYearArgs(fields);
    return mutation('create_academic_year', args, 'Academic year ID');
  };

  const activateAcademicYear = (academicYearId) => {
    requireUuid(academicYearId, 'Academic year ID');
    return mutation('activate_academic_year', { p_academic_year_id: academicYearId }, 'Activated academic year ID');
  };

  const createAcademicTerm = (fields) => {
    const args = mapCreateAcademicTermArgs(fields);
    return mutation('create_academic_term', args, 'Academic term ID');
  };

  const configureSelectionWindow = (fields) => {
    const args = mapSelectionWindowArgs(fields);
    return mutation('configure_selection_window', args, 'Configured academic term ID');
  };

  const transitionAcademicTerm = (termId, currentStatus, newStatus) => {
    requireUuid(termId, 'Academic term ID');
    if (getNextAcademicTermStatus(currentStatus) !== newStatus) {
      throw new TypeError('Academic terms may only advance to the next permitted lifecycle status.');
    }
    const args = { p_academic_term_id: termId, p_new_status: newStatus };
    return mutation('transition_academic_term', args, 'Academic term transition', (value) => {
      const result = requireRpcRecord(value, 'academic term transition');
      if (result.academic_term_id !== termId || result.status !== newStatus
        || typeof result.changed !== 'boolean') {
        throw new Error('Supabase returned an invalid academic term transition response.');
      }
      if (result.cancelled_requests !== undefined && !Number.isInteger(result.cancelled_requests)) {
        throw new Error('Supabase returned an invalid cancelled-request count.');
      }
      if (result.completed_allocations !== undefined && !Number.isInteger(result.completed_allocations)) {
        throw new Error('Supabase returned an invalid completed-allocation count.');
      }
      return result;
    });
  };

  return {
    getAcademicManagement,
    getDepartments,
    getPrograms,
    getProgramSemesters,
    getDirectoryCatalogue,
    getDashboardOverview,
    getAcademicMonitoring,
    getActivityMonitoring,
    getAuditLogs,
    createAcademicYear,
    activateAcademicYear,
    createAcademicTerm,
    configureSelectionWindow,
    transitionAcademicTerm,
  };
}

let adminApi;

export function getAdminApi() {
  if (!adminApi) {
    const client = getSupabaseClient();
    adminApi = createAdminApi(client, createRpcInvoker(client));
  }
  return adminApi;
}
