import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHodApi } from '../src/api/hod.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const departmentId = '123e4567-e89b-42d3-a456-426614174000';
const semesterId = '223e4567-e89b-42d3-a456-426614174000';
const termId = '323e4567-e89b-42d3-a456-426614174000';
const divisionId = '423e4567-e89b-42d3-a456-426614174000';
const subjectId = '523e4567-e89b-42d3-a456-426614174000';
const componentId = '623e4567-e89b-42d3-a456-426614174000';
const requestId = '723e4567-e89b-42d3-a456-426614174000';
const facultyId = '823e4567-e89b-42d3-a456-426614174000';
const studentId = '923e4567-e89b-42d3-a456-426614174000';
const enrollmentId = 'a23e4567-e89b-42d3-a456-426614174000';
const targetDivisionId = 'b23e4567-e89b-42d3-a456-426614174000';
const allocationId = 'c23e4567-e89b-42d3-a456-426614174000';
const newEnrollmentId = 'd23e4567-e89b-42d3-a456-426614174000';

function makeApi(responses = {}) {
  const calls = [];
  const invoke = async (name, args) => {
    calls.push({ name, args });
    if (responses[name] instanceof Error) throw responses[name];
    return responses[name] ?? [];
  };
  const api = createHodApi({}, invoke);
  return { api, calls };
}

function makeReadClient(rowsByTable, queriedTables = []) {
  return {
    from(table) {
      const filters = [];
      const query = {
        select() { return query; },
        eq(column, value) { filters.push((row) => row[column] === value); return query; },
        in(column, values) { filters.push((row) => values.includes(row[column])); return query; },
        order() { return query; },
        then(resolve, reject) {
          queriedTables.push(table);
          const rows = (rowsByTable[table] || []).filter((row) => filters.every((filter) => filter(row)));
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test('HOD academic mutations map exact contract arguments and normalize optional values', async () => {
  const { api, calls } = makeApi();
  await api.createClassDivision({
    programSemesterId: semesterId,
    termId,
    divisionCode: 'A',
    displayName: 'Division A',
    capacity: '60',
  });
  await api.createSubject({
    programSemesterId: semesterId,
    subjectCode: 'CS101',
    subjectName: 'Foundations',
    description: '',
    isElective: true,
  });
  await api.createSubjectComponent({
    subjectId,
    componentType: 'PRACTICAL',
    credits: '1.5',
    weeklyHours: '',
  });
  await api.createSubjectOffering(componentId, divisionId);

  assert.deepEqual(calls, [
    { name: 'create_class_division', args: {
      p_program_semester_id: semesterId,
      p_academic_term_id: termId,
      p_division_code: 'A',
      p_display_name: 'Division A',
      p_capacity: 60,
    } },
    { name: 'create_subject', args: {
      p_program_semester_id: semesterId,
      p_subject_code: 'CS101',
      p_subject_name: 'Foundations',
      p_description: null,
      p_is_elective: true,
    } },
    { name: 'create_subject_component', args: {
      p_subject_id: subjectId,
      p_component_type: 'PRACTICAL',
      p_credits: 1.5,
      p_weekly_hours: null,
    } },
    { name: 'create_subject_offering', args: {
      p_subject_component_id: componentId,
      p_class_division_id: divisionId,
    } },
  ]);
});

test('HOD registration and teaching reviews send required backend arguments', async () => {
  const { api, calls } = makeApi({
    review_faculty_selection: {
      request_id: requestId,
      status: 'PENDING',
      department_approved: true,
      required_approvals: 2,
      received_approvals: 1,
      allocation_created: false,
    },
    review_exceptional_allocation: {
      request_id: requestId,
      status: 'REJECTED',
      allocation_created: false,
    },
  });
  await api.reviewRegistration(requestId, 'APPROVED');
  await api.reviewRegistration(requestId, 'REJECTED', 'Missing qualification documents');
  const partialApproval = await api.reviewFacultySelection(requestId, 'APPROVED');
  const rejectedExceptional = await api.reviewExceptionalAllocation(requestId, 'REJECTED', 'Conflicting allocation');
  assert.equal(partialApproval.status, 'PENDING');
  assert.equal(partialApproval.allocation_created, false);
  assert.equal(rejectedExceptional.status, 'REJECTED');
  assert.equal(rejectedExceptional.allocation_created, false);
  await api.assignClassTeacher(divisionId, facultyId);
  await api.revokeFacultyAllocation(requestId, 'Faculty reassigned');

  assert.deepEqual(calls, [
    { name: 'review_registration', args: { p_request_id: requestId, p_decision: 'APPROVED', p_rejection_reason: null } },
    { name: 'review_registration', args: { p_request_id: requestId, p_decision: 'REJECTED', p_rejection_reason: 'Missing qualification documents' } },
    { name: 'review_faculty_selection', args: { p_request_id: requestId, p_decision: 'APPROVED', p_review_note: null } },
    { name: 'review_exceptional_allocation', args: { p_request_id: requestId, p_decision: 'REJECTED', p_review_note: 'Conflicting allocation' } },
    { name: 'assign_class_teacher', args: { p_class_division_id: divisionId, p_faculty_id: facultyId } },
    { name: 'revoke_faculty_allocation', args: { p_allocation_id: requestId, p_reason: 'Faculty reassigned' } },
  ]);
  await assert.rejects(api.reviewRegistration(requestId, 'REJECTED'), /rejection reason is required/);
  await assert.rejects(api.reviewFacultySelection(requestId, 'REJECTED'), /rejection reason is required/);
  await assert.rejects(api.reviewExceptionalAllocation(requestId, 'REJECTED'), /rejection reason is required/);
  await assert.rejects(api.revokeFacultyAllocation(requestId, ''), /reason is required/);
});

test('elective and promotion calls preserve UUID arrays and exact student/division mapping', async () => {
  const { api, calls } = makeApi({
    assign_student_elective: allocationId,
    bulk_assign_student_elective: { subject_id: subjectId, processed_students: 1, success: true },
    promote_student: {
      student_id: studentId,
      previous_enrollment_id: enrollmentId,
      new_enrollment_id: newEnrollmentId,
      previous_semester: 2,
      new_semester: 3,
      status: 'PROMOTED',
    },
    bulk_promote_students: {
      promoted_count: 1,
      source_division_id: divisionId,
      target_division_id: targetDivisionId,
      students: [{
        student_id: studentId,
        previous_enrollment_id: enrollmentId,
        new_enrollment_id: newEnrollmentId,
        previous_semester: 2,
        new_semester: 3,
        status: 'PROMOTED',
      }],
    },
  });
  await api.assignStudentElective(enrollmentId, subjectId);
  await api.bulkAssignStudentElective([enrollmentId], subjectId);
  await api.promoteStudent(studentId, targetDivisionId, '  2026-001  ');
  await api.bulkPromoteStudents(divisionId, targetDivisionId);

  assert.deepEqual(calls, [
    { name: 'assign_student_elective', args: { p_enrollment_id: enrollmentId, p_subject_id: subjectId } },
    { name: 'bulk_assign_student_elective', args: { p_enrollment_ids: [enrollmentId], p_subject_id: subjectId } },
    { name: 'promote_student', args: { p_student_id: studentId, p_target_division_id: targetDivisionId, p_new_roll_number: '2026-001' } },
    { name: 'bulk_promote_students', args: { p_source_division_id: divisionId, p_target_division_id: targetDivisionId } },
  ]);
  await assert.rejects(api.bulkAssignStudentElective([], subjectId), /at least one enrollment/);
  await assert.rejects(api.bulkAssignStudentElective([enrollmentId, enrollmentId], subjectId), /must be unique/);
  await assert.rejects(api.bulkAssignStudentElective(Array(501).fill(enrollmentId), subjectId), /at most 500/);

  const unsuccessfulElective = makeApi({
    bulk_assign_student_elective: { subject_id: subjectId, processed_students: 0, success: false },
  });
  await assert.rejects(unsuccessfulElective.api.bulkAssignStudentElective([enrollmentId], subjectId), /Unexpected bulk elective allocation response/);
  const malformedPromotion = makeApi({ promote_student: null });
  await assert.rejects(malformedPromotion.api.promoteStudent(studentId, targetDivisionId), /Unexpected student promotion response/);
});

test('empty academic catalogue remains empty and does not invent program semesters or divisions', async () => {
  const queriedTables = [];
  const client = makeReadClient({}, queriedTables);
  const api = createHodApi(client, async () => []);
  const catalogue = await api.getAcademicCatalogue(departmentId);

  assert.deepEqual(catalogue.programs, []);
  assert.deepEqual(catalogue.semesters, []);
  assert.deepEqual(catalogue.terms, []);
  assert.deepEqual(catalogue.divisions, []);
  assert.deepEqual(queriedTables.sort(), ['academic_terms', 'academic_years', 'class_divisions', 'programs']);
});

test('department subjects retain their contract-defined nested component records', async () => {
  const component = { component_id: componentId, component_type: 'THEORY', credits: 3, weekly_hours: 4, is_active: true };
  const { api } = makeApi({
    get_department_subjects: [{
      subject_id: subjectId,
      subject_code: 'CS101',
      subject_name: 'Foundations',
      program_semester_id: semesterId,
      components: [component],
    }],
  });
  const subjects = await api.getDepartmentSubjects();
  assert.deepEqual(subjects[0].components, [component]);

  const malformed = makeApi({ get_department_subjects: [{ subject_id: subjectId }] });
  await assert.rejects(malformed.api.getDepartmentSubjects(), /Unexpected department subject components response/);
});

test('exceptional allocation maps exact arguments and preserves backend approval outcomes', async () => {
  const pendingResponse = {
    request_id: requestId,
    status: 'PENDING',
    is_exceptional: true,
    required_approvals: 2,
    received_approvals: 1,
    allocation_created: false,
  };
  const { api, calls } = makeApi({ request_exceptional_allocation: pendingResponse });
  const response = await api.requestExceptionalAllocation(facultyId, targetDivisionId, 'Urgent coverage', allocationId);
  assert.deepEqual(response, pendingResponse);
  assert.deepEqual(calls, [{
    name: 'request_exceptional_allocation',
    args: {
      p_faculty_id: facultyId,
      p_subject_offering_id: targetDivisionId,
      p_reason: 'Urgent coverage',
      p_replaces_allocation_id: allocationId,
    },
  }]);

  const malformed = makeApi({
    request_exceptional_allocation: {
      request_id: requestId,
      status: 'APPROVED',
      is_exceptional: true,
      allocation_created: false,
    },
  });
  await assert.rejects(malformed.api.requestExceptionalAllocation(facultyId, targetDivisionId, 'Reason'), /allocation status/);
  await assert.rejects(api.requestExceptionalAllocation(facultyId, targetDivisionId, ''), /between 1 and 1000/);

  const approvedResponse = {
    request_id: requestId,
    allocation_id: allocationId,
    status: 'APPROVED',
    is_exceptional: true,
    allocation_created: true,
  };
  const approved = makeApi({ request_exceptional_allocation: approvedResponse });
  assert.deepEqual(await approved.api.requestExceptionalAllocation(facultyId, targetDivisionId, 'Same-department coverage'), approvedResponse);
  assert.deepEqual(approved.calls[0].args, {
    p_faculty_id: facultyId,
    p_subject_offering_id: targetDivisionId,
    p_reason: 'Same-department coverage',
    p_replaces_allocation_id: null,
  });
});

test('offering roster uses the authorized offering RPC and validates only returned eligible enrollments', async () => {
  const students = [
    { enrollment_id: enrollmentId, student_id: studentId, full_name: 'Student One', status: 'ACTIVE' },
    { enrollment_id: newEnrollmentId, student_id: facultyId, full_name: 'Student Two', status: 'COMPLETED' },
  ];
  const { api, calls } = makeApi({ get_offering_students: students });
  assert.deepEqual(await api.getOfferingStudents(targetDivisionId), students);
  assert.deepEqual(calls, [{
    name: 'get_offering_students',
    args: { p_offering_id: targetDivisionId },
  }]);

  const malformed = makeApi({
    get_offering_students: [{ enrollment_id: enrollmentId, student_id: studentId, status: 'WITHDRAWN' }],
  });
  await assert.rejects(malformed.api.getOfferingStudents(targetDivisionId), /Unexpected enrollment status/);
});

test('registration RPC errors remain explicit and invalid UUIDs never reach the backend', async () => {
  const failure = new Error('registration RPC denied the review');
  const { api, calls } = makeApi({ review_registration: failure });
  await assert.rejects(api.reviewRegistration(requestId, 'APPROVED'), /registration RPC denied the review/);
  await assert.rejects(api.reviewRegistration('not-a-uuid', 'APPROVED'), /must be a UUID/);
  assert.equal(calls.length, 1);
});

test('HOD routes no longer import legacy mock pages or the mock API client', async () => {
  const routes = await readFile(path.join(projectRoot, 'src/portals/hod/HodRoutes.jsx'), 'utf8');
  assert.match(routes, /RequireRole role="ROLE_HOD"/);
  assert.doesNotMatch(routes, /from ['"]\.\.\/\.\.\/pages\//);
  assert.doesNotMatch(routes, /hodApi|announcementApi|client\.js/);
});

test('authorized HOD division and offering rosters use their correct RPCs', async () => {
  const divisionStudents = [{
    enrollment_id: enrollmentId,
    student_id: studentId,
    full_name: 'HOD Division Student',
    status: 'ACTIVE',
  }];
  const offeringStudents = [{
    enrollment_id: newEnrollmentId,
    student_id: facultyId,
    full_name: 'HOD Offering Student',
    status: 'ACTIVE',
  }];
  const { api, calls } = makeApi({
    get_division_students: divisionStudents,
    get_offering_students: offeringStudents,
  });

  assert.deepEqual(await api.getDivisionStudents(targetDivisionId), divisionStudents);
  assert.deepEqual(await api.getOfferingStudents(targetDivisionId), offeringStudents);
  assert.deepEqual(calls, [
    { name: 'get_division_students', args: { p_class_division_id: targetDivisionId } },
    { name: 'get_offering_students', args: { p_offering_id: targetDivisionId } },
  ]);
});

test('HOD roster pages use centralized safe roster errors', async () => {
  const studentsPage = await readFile(path.join(projectRoot, 'src/portals/hod/pages/HodStudentsPage.jsx'), 'utf8');
  const monitoringPage = await readFile(path.join(projectRoot, 'src/portals/hod/pages/HodMonitoringPage.jsx'), 'utf8');
  assert.match(studentsPage, /loadRosterSafely/);
  assert.match(studentsPage, /rosterError/);
  assert.match(monitoringPage, /loadRosterSafely/);
  assert.match(monitoringPage, /rosterError/);
});
