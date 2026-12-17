import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFacultyStoragePath,
  canReviewRegistrationForDivision,
  isStaleEvaluationError,
  mapAddQuestionArgs,
  mapAssignmentStatusArgs,
  mapAttendanceRecords,
  mapCreateAssignmentArgs,
  mapCreateExaminationArgs,
  mapCreateQuestionArgs,
  mapDescriptiveAnswerArgs,
  mapExaminationMarks,
  mapEvaluationArgs,
  mapFacultySelectionArgs,
  mapRegistrationReviewArgs,
  validateFacultyUploadFile,
} from '../src/lib/facultyCore.js';
import { createFacultyApi, FacultyUploadMutationError } from '../src/api/faculty.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const facultyId = '123e4567-e89b-42d3-a456-426614174000';
const offeringId = '223e4567-e89b-42d3-a456-426614174000';
const requestId = '323e4567-e89b-42d3-a456-426614174000';
const assignmentId = '423e4567-e89b-42d3-a456-426614174000';
const submissionId = '523e4567-e89b-42d3-a456-426614174000';
const studentId = '623e4567-e89b-42d3-a456-426614174000';
const examId = '723e4567-e89b-42d3-a456-426614174000';
const questionId = '823e4567-e89b-42d3-a456-426614174000';
const testId = '923e4567-e89b-42d3-a456-426614174000';
const fileId = 'a23e4567-e89b-42d3-a456-426614174000';
const otherDivisionId = 'b23e4567-e89b-42d3-a456-426614174000';
const attemptQuestionId = 'c23e4567-e89b-42d3-a456-426614174000';
const authClient = {
  auth: { getUser: async () => ({ data: { user: { id: facultyId } }, error: null }) },
};

function makeReadClient(rowsByTable, queries = []) {
  return {
    ...authClient,
    from(table) {
      const filters = [];
      const query = {
        select(columns) {
          query.columns = columns;
          return query;
        },
        eq(column, value) {
          filters.push((row) => row[column] === value);
          return query;
        },
        in(column, values) {
          filters.push((row) => values.includes(row[column]));
          return query;
        },
        order(column, options) {
          query.sort = { column, options };
          return query;
        },
        then(resolve, reject) {
          queries.push({ table, columns: query.columns, sort: query.sort });
          let rows = (rowsByTable[table] || []).filter((row) => filters.every((filter) => filter(row)));
          if (query.sort) {
            const { column, options } = query.sort;
            rows = [...rows].sort((a, b) => {
              const compared = String(a[column]).localeCompare(String(b[column]));
              return options.ascending ? compared : -compared;
            });
          }
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test('faculty selection and class teacher registration inputs match the backend contract', () => {
  assert.deepEqual(mapFacultySelectionArgs(offeringId, '  cross-department request  '), {
    p_subject_offering_id: offeringId,
    p_request_note: 'cross-department request',
  });
  assert.throws(() => mapFacultySelectionArgs(offeringId, 'x'.repeat(1001)), /1,000 characters/);
  assert.equal(canReviewRegistrationForDivision(
    { requested_role: 'STUDENT', class_division_id: offeringId },
    new Set([offeringId])
  ), true);
  assert.equal(canReviewRegistrationForDivision(
    { requested_role: 'FACULTY', class_division_id: offeringId },
    new Set([offeringId])
  ), false);
  assert.equal(canReviewRegistrationForDivision(
    { requested_role: 'STUDENT', class_division_id: otherDivisionId },
    new Set([offeringId])
  ), false);
  assert.deepEqual(mapRegistrationReviewArgs(requestId, 'REJECTED', '  Incomplete record  '), {
    p_request_id: requestId,
    p_decision: 'REJECTED',
    p_rejection_reason: 'Incomplete record',
  });
  assert.throws(() => mapRegistrationReviewArgs(requestId, 'REJECTED'), /rejection reason is required/);
});

test('assignment creation maps exact RPC arguments and validates submission rules', () => {
  const mapped = mapCreateAssignmentArgs({
    offeringId,
    title: '  Practical exercise  ',
    description: ' Description ',
    instructions: ' Instructions ',
    assignmentType: 'PRACTICAL',
    maximumMarks: 25,
    availableFrom: '2026-12-01T09:00:00.000Z',
    dueAt: '2026-12-10T09:00:00.000Z',
    allowLateSubmission: true,
    lateSubmissionUntil: '2026-12-12T09:00:00.000Z',
    allowResubmission: true,
    maximumAttempts: 2,
    attachmentPath: `${offeringId}/${facultyId}/${fileId}-brief.pdf`,
  });
  assert.deepEqual(mapped, {
    p_offering_id: offeringId,
    p_title: 'Practical exercise',
    p_description: 'Description',
    p_maximum_marks: 25,
    p_due_at: '2026-12-10T09:00:00.000Z',
    p_assignment_type: 'PRACTICAL',
    p_instructions: 'Instructions',
    p_available_from: '2026-12-01T09:00:00.000Z',
    p_allow_late_submission: true,
    p_late_submission_until: '2026-12-12T09:00:00.000Z',
    p_allow_resubmission: true,
    p_maximum_attempts: 2,
    p_attachment_path: `${offeringId}/${facultyId}/${fileId}-brief.pdf`,
  });
  assert.deepEqual(mapAssignmentStatusArgs(assignmentId, 'PUBLISHED'), {
    p_assignment_id: assignmentId,
    p_status: 'PUBLISHED',
  });
  assert.throws(() => mapCreateAssignmentArgs({
    offeringId,
    title: 'Invalid',
    assignmentType: 'ASSIGNMENT',
    maximumMarks: 20,
    availableFrom: '2026-12-10T09:00:00Z',
    dueAt: '2026-12-01T09:00:00Z',
    allowLateSubmission: false,
    allowResubmission: false,
    maximumAttempts: 1,
  }), /deadlines are inconsistent/);
});

test('evaluation always sends the reviewed attempt number to the hardened RPC', async () => {
  const calls = [];
  const api = createFacultyApi(authClient, async (name, args) => {
    calls.push({ name, args });
    throw new Error('Submission attempt changed; refresh before evaluating');
  });
  const submission = { submission_id: submissionId, attempt_count: 3 };
  await assert.rejects(api.evaluateAssignmentSubmission(submission, 'EVALUATED', 18, 'Reviewed'), /attempt changed/);
  assert.deepEqual(calls, [{
    name: 'evaluate_assignment_submission',
    args: {
      p_submission_id: submissionId,
      p_expected_attempt: 3,
      p_decision: 'EVALUATED',
      p_marks: 18,
      p_feedback: 'Reviewed',
    },
  }]);
  assert.deepEqual(mapEvaluationArgs(submissionId, 2, 'RETURNED', null, 'Please revise'), {
    p_submission_id: submissionId,
    p_expected_attempt: 2,
    p_decision: 'RETURNED',
    p_marks: null,
    p_feedback: 'Please revise',
  });
  assert.throws(() => mapEvaluationArgs(submissionId, 0, 'EVALUATED', 10), /positive whole number/);
  assert.throws(() => mapEvaluationArgs(submissionId, 1, 'RETURNED', 4, ''), /requires feedback/);
  assert.equal(isStaleEvaluationError(new Error('Submission attempt changed; refresh before evaluating')), true);
  assert.equal(isStaleEvaluationError(new Error('Unauthorized evaluation')), false);
});

test('teaching workflows exclude completed and revoked allocations while history remains read-only', async () => {
  const allocations = [
    { allocation_id: requestId, offering_id: offeringId, status: 'ACTIVE', can_teach: true },
    { allocation_id: submissionId, offering_id: assignmentId, status: 'COMPLETED', can_teach: false },
    { allocation_id: examId, offering_id: testId, status: 'REVOKED', can_teach: false },
  ];
  const calls = [];
  const api = createFacultyApi(authClient, async (name, args) => {
    calls.push({ name, args });
    return allocations;
  });
  assert.deepEqual(await api.getMyFacultyAllocations(), [allocations[0]]);
  assert.deepEqual(await api.getMyFacultyAllocationHistory(), allocations);
  assert.deepEqual(calls, [
    { name: 'get_my_faculty_allocations', args: { p_academic_term_id: null } },
    { name: 'get_my_faculty_allocations', args: { p_academic_term_id: null } },
  ]);
});

test('faculty can read own question options, including correctness, but not another owner\'s', async () => {
  const ownRows = {
    question_bank: [{ id: questionId, created_by: facultyId }],
    question_options: [{ id: requestId, question_id: questionId, option_number: 1, option_text: 'A', is_correct: true }],
  };
  const api = createFacultyApi(makeReadClient(ownRows));
  assert.deepEqual(await api.getQuestionOptions([questionId]), ownRows.question_options);
  await assert.rejects(
    createFacultyApi(makeReadClient({
      question_bank: [{ id: questionId, created_by: otherDivisionId }],
      question_options: ownRows.question_options,
    })).getQuestionOptions([questionId]),
    /only for your own question-bank entries/
  );
  assert.deepEqual(mapDescriptiveAnswerArgs({
    id: attemptQuestionId, question_type: 'DESCRIPTIVE', maximum_marks: 10,
  }, 7.5, 'Good response'), {
    p_attempt_question_id: attemptQuestionId,
    p_marks: 7.5,
    p_feedback: 'Good response',
  });
  assert.throws(() => mapDescriptiveAnswerArgs({
    id: attemptQuestionId, question_type: 'DESCRIPTIVE', maximum_marks: 10,
  }, 10.1), /between 0 and 10/);
});

test('staff-authorized test responses map without client-side score calculation and use the exact evaluator RPC', async () => {
  const rows = {
    online_tests: [{ id: testId, created_by: facultyId, results_released: false, status: 'CLOSED' }],
    test_attempts: [{
      id: requestId, test_id: testId, student_id: studentId, enrollment_id: assignmentId,
      attempt_number: 1, status: 'PENDING_EVALUATION', started_at: '2026-12-01T10:00:00Z',
      expires_at: '2026-12-01T10:30:00Z', submitted_at: '2026-12-01T10:20:00Z',
      maximum_marks: 10, marks_obtained: null, evaluated_at: null,
    }],
    test_attempt_questions: [{
      id: attemptQuestionId, attempt_id: requestId, test_question_id: questionId,
      display_order: 1, question_type: 'DESCRIPTIVE', question_text: 'Explain.',
      options: [], maximum_marks: 10, negative_marks: 0,
    }],
    test_answers: [{
      id: examId, attempt_question_id: attemptQuestionId, selected_option_ids: [],
      descriptive_answer: 'Student response', marks_awarded: null, feedback: null,
      answered_at: '2026-12-01T10:20:00Z', evaluated_at: null, evaluated_by: null,
    }],
  };
  const queries = [];
  const rpcCalls = [];
  const api = createFacultyApi(makeReadClient(rows, queries), async (name, args) => {
    rpcCalls.push({ name, args });
    return attemptQuestionId;
  });
  const responses = await api.getTestAttemptResponses(testId);
  assert.equal(responses[0].questions[0].answer.descriptive_answer, 'Student response');
  assert.equal(responses[0].marks_obtained, null);
  assert.deepEqual(rpcCalls, []);
  await api.evaluateDescriptiveAnswer(testId, attemptQuestionId, 8, 'Clear reasoning');
  assert.deepEqual(rpcCalls, [{
    name: 'evaluate_descriptive_answer',
    args: {
      p_attempt_question_id: attemptQuestionId,
      p_marks: 8,
      p_feedback: 'Clear reasoning',
    },
  }]);
  assert.ok(queries.some((query) => query.table === 'test_attempts'));
  assert.ok(queries.some((query) => query.table === 'test_attempt_questions'));
  assert.ok(queries.some((query) => query.table === 'test_answers'));

  const unownedQueries = [];
  const unownedApi = createFacultyApi(makeReadClient({
    online_tests: [{ id: testId, created_by: otherDivisionId, results_released: false, status: 'CLOSED' }],
  }, unownedQueries), async () => {
    throw new Error('Unowned test reached a mutation RPC.');
  });
  await assert.rejects(unownedApi.getTestAttemptResponses(testId), /Only the faculty member who created this test/);
  await assert.rejects(
    unownedApi.evaluateDescriptiveAnswer(testId, attemptQuestionId, 5),
    /Only the faculty member who created this test/
  );
  assert.deepEqual(unownedQueries.map((query) => query.table), ['online_tests', 'online_tests']);
});

test('duplicate subject-selection requests are single-flight', async () => {
  let calls = 0;
  let finish;
  const api = createFacultyApi(authClient, async (name, args) => {
    assert.equal(name, 'submit_faculty_selection');
    assert.deepEqual(args, { p_subject_offering_id: offeringId, p_request_note: 'request' });
    calls += 1;
    return new Promise((resolve) => { finish = () => resolve(requestId); });
  });
  const first = api.submitFacultySelection(offeringId, 'request');
  const second = api.submitFacultySelection(offeringId, 'request');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  finish();
  assert.deepEqual(await Promise.all([first, second]), [requestId, requestId]);
});

test('attendance payload omits unrecorded students and rejects out-of-roster marks', () => {
  const roster = [{ student_id: studentId }, { student_id: otherDivisionId }];
  assert.deepEqual(mapAttendanceRecords(roster, [
    { student_id: studentId, status: 'PRESENT', remarks: 'On time' },
    { student_id: otherDivisionId, status: '' },
  ]), [{
    student_id: studentId,
    status: 'PRESENT',
    remarks: 'On time',
  }]);
  assert.throws(() => mapAttendanceRecords(roster, [
    { student_id: requestId, status: 'PRESENT' },
  ]), /outside the offering roster/);
  assert.throws(() => mapAttendanceRecords(roster, [
    { student_id: studentId, status: 'UNKNOWN' },
  ]), /Unsupported attendance status/);
});

test('examination marks are offering-scoped, bounded, and preserve explicit absence', () => {
  const examination = { id: examId, maximum_marks: 50 };
  assert.deepEqual(mapExaminationMarks(examination, [{ student_id: studentId }], [
    { student_id: studentId, marks_obtained: 47.5, is_absent: false, remarks: 'Good' },
    { student_id: otherDivisionId, marks_obtained: '', is_absent: false },
  ]), [{
    student_id: studentId,
    marks_obtained: 47.5,
    is_absent: false,
    remarks: 'Good',
  }]);
  assert.deepEqual(mapExaminationMarks(examination, [{ student_id: studentId }], [
    { student_id: studentId, marks_obtained: '', is_absent: true },
  ]), [{
    student_id: studentId,
    marks_obtained: null,
    is_absent: true,
    remarks: null,
  }]);
  assert.throws(() => mapExaminationMarks(examination, [{ student_id: studentId }], [
    { student_id: studentId, marks_obtained: 51, is_absent: false },
  ]), /between 0 and 50/);
  assert.throws(() => mapCreateExaminationArgs({
    offeringId,
    title: 'Invalid date',
    examType: 'INTERNAL',
    examDate: '2026-02-31',
    maximumMarks: 50,
    passingMarks: 20,
  }), /valid calendar date/);
});

test('faculty storage matches bucket MIME and size limits and builds UUID owner paths', () => {
  assert.equal(validateFacultyUploadFile('assignment-attachments', {
    name: 'brief.pdf', size: 1024, type: 'application/pdf',
  }), true);
  assert.equal(validateFacultyUploadFile('study-materials', {
    name: 'slides.pptx',
    size: 1024,
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  }), true);
  assert.throws(() => validateFacultyUploadFile('assignment-attachments', {
    name: 'slides.pptx',
    size: 1024,
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  }), /not allowed/);
  assert.throws(() => validateFacultyUploadFile('assignment-attachments', {
    name: 'large.pdf', size: 25 * 1024 * 1024 + 1, type: 'application/pdf',
  }), /25 MB/);
  assert.throws(() => validateFacultyUploadFile('study-materials', {
    name: 'large.pdf', size: 50 * 1024 * 1024 + 1, type: 'application/pdf',
  }), /50 MB/);
  assert.equal(
    buildFacultyStoragePath(offeringId, facultyId, fileId, '../../class handout.pdf'),
    `${offeringId}/${facultyId}/${fileId}-____class_handout.pdf`
  );
  assert.throws(() => buildFacultyStoragePath('not-a-uuid', facultyId, fileId, 'file.pdf'), /Subject offering ID must be a UUID/);
});

test('faculty uploads use authenticated identity and pass the exact path to the RPC', async () => {
  const uploads = [];
  const calls = [];
  const client = {
    ...authClient,
    storage: {
      from: (bucket) => ({
        upload: async (path, file, options) => {
          uploads.push({ bucket, path, file, options });
          return { data: { path }, error: null };
        },
      }),
    },
  };
  const api = createFacultyApi(client, async (name, args) => {
    calls.push({ name, args });
    return assignmentId;
  }, () => fileId);
  await api.createAssignment({
    offeringId,
    title: 'Hand in',
    assignmentType: 'ASSIGNMENT',
    maximumMarks: 20,
    availableFrom: '2026-12-01T09:00:00Z',
    dueAt: '2026-12-10T09:00:00Z',
    allowLateSubmission: false,
    allowResubmission: false,
    maximumAttempts: 1,
    file: { name: 'handout.pdf', size: 1024, type: 'application/pdf' },
    ownerId: otherDivisionId,
  });
  const path = `${offeringId}/${facultyId}/${fileId}-handout.pdf`;
  assert.deepEqual(uploads.map((upload) => [upload.bucket, upload.path, upload.options.upsert, upload.options.contentType]), [
    ['assignment-attachments', path, false, 'application/pdf'],
  ]);
  assert.equal(calls[0].name, 'create_assignment');
  assert.equal(calls[0].args.p_attachment_path, path);
  assert.equal(calls[0].args.p_offering_id, offeringId);
});

test('study material uploads use the private UUID owner path and submit that exact storage path', async () => {
  const uploads = [];
  const calls = [];
  const client = {
    ...authClient,
    storage: {
      from: (bucket) => ({
        upload: async (path, file, options) => {
          uploads.push({ bucket, path, options });
          return { data: { path }, error: null };
        },
      }),
    },
  };
  const api = createFacultyApi(client, async (name, args) => {
    calls.push({ name, args });
    return assignmentId;
  }, () => fileId);
  await api.createStudyMaterial({
    offeringId,
    title: 'Lecture notes',
    materialType: 'PDF',
    file: { name: 'notes.pdf', size: 1024, type: 'application/pdf' },
  });
  const path = `${offeringId}/${facultyId}/${fileId}-notes.pdf`;
  assert.deepEqual(uploads, [{
    bucket: 'study-materials',
    path,
    options: { upsert: false, contentType: 'application/pdf' },
  }]);
  assert.deepEqual(calls, [{
    name: 'create_study_material',
    args: {
      p_offering_id: offeringId,
      p_title: 'Lecture notes',
      p_material_type: 'PDF',
      p_description: null,
      p_content_text: null,
      p_external_url: null,
      p_storage_path: path,
      p_unit_id: null,
      p_topic_id: null,
    },
  }]);
});

test('failed post-upload mutations report possible private orphan files', async () => {
  const client = {
    ...authClient,
    storage: {
      from: () => ({
        upload: async (path) => ({ data: { path }, error: null }),
      }),
    },
  };
  const api = createFacultyApi(client, async () => { throw new Error('backend rejected material'); }, () => fileId);
  await assert.rejects(api.createStudyMaterial({
    offeringId,
    title: 'Handout',
    materialType: 'PDF',
    file: { name: 'handout.pdf', size: 20, type: 'application/pdf' },
  }), (error) => {
    assert.ok(error instanceof FacultyUploadMutationError);
    assert.equal(error.storagePath, `${offeringId}/${facultyId}/${fileId}-handout.pdf`);
    assert.match(error.message, /may remain in private storage/);
    return true;
  });
});

test('question contracts enforce option types, correct answers, and exact add-question arguments', () => {
  const args = mapCreateQuestionArgs({
    offeringId,
    questionType: 'SINGLE_CHOICE',
    questionText: 'Which answer is correct?',
    options: [
      { option_text: 'A', is_correct: true },
      { option_text: 'B', is_correct: false },
    ],
  });
  assert.deepEqual(args, {
    p_offering_id: offeringId,
    p_question_type: 'SINGLE_CHOICE',
    p_question_text: 'Which answer is correct?',
    p_options: [
      { option_text: 'A', is_correct: true },
      { option_text: 'B', is_correct: false },
    ],
    p_difficulty: 'MEDIUM',
    p_explanation: null,
  });
  assert.throws(() => mapCreateQuestionArgs({
    offeringId,
    questionType: 'SINGLE_CHOICE',
    questionText: 'Invalid',
    options: [
      { option_text: 'A', is_correct: true },
      { option_text: 'B', is_correct: true },
    ],
  }), /database rules/);
  assert.deepEqual(mapAddQuestionArgs({
    testId, questionId, questionNumber: 2, maximumMarks: 3, negativeMarks: 0.25,
  }), {
    p_test_id: testId,
    p_question_id: questionId,
    p_question_number: 2,
    p_maximum_marks: 3,
    p_negative_marks: 0.25,
  });
});

test('empty academic results stay empty, and pending registration RPC uses its zero-argument signature', async () => {
  const calls = [];
  const api = createFacultyApi({}, async (name, args) => {
    calls.push([name, args]);
    return [];
  });
  assert.deepEqual(await api.getAvailableOfferings(offeringId), []);
  assert.deepEqual(await api.getMyFacultyAllocations(), []);
  assert.deepEqual(await api.getPendingRegistrations(), []);
  assert.deepEqual(calls, [
    ['get_available_offerings', { p_academic_term_id: offeringId, p_department_id: null }],
    ['get_my_faculty_allocations', { p_academic_term_id: null }],
    ['get_pending_registrations', undefined],
  ]);
});

test('Faculty routes use shared Supabase modules and cannot invoke legacy mock academic operations', async () => {
  const routes = await readFile(path.join(root, 'src/portals/faculty/FacultyRoutes.jsx'), 'utf8');
  assert.doesNotMatch(routes, /api\/client|pages\/FacultyDashboard['"]/);
  assert.match(routes, /SharedLibraryPage/);
  assert.match(routes, /SharedNotificationsPage/);
  const pagesDirectory = path.join(root, 'src/portals/faculty/pages');
  const pageFiles = await readdir(pagesDirectory);
  for (const filename of pageFiles.filter((name) => name.endsWith('.jsx'))) {
    const source = await readFile(path.join(pagesDirectory, filename), 'utf8');
    assert.doesNotMatch(source, /api\/client/);
  }
});

test('faculty offering roster success, empty roster, and denial use the offering RPC only', async () => {
  const divisionId = 'b23e4567-e89b-42d3-a456-426614174000';
  const enrollmentId = 'c23e4567-e89b-42d3-a456-426614174000';
  const calls = [];
  const successApi = createFacultyApi(authClient, async (name, args) => {
    calls.push({ name, args });
    return [{
      enrollment_id: enrollmentId,
      student_id: studentId,
      full_name: 'Eligible Student',
      status: 'ACTIVE',
    }];
  });
  assert.equal((await successApi.getOfferingStudents(offeringId)).length, 1);
  assert.deepEqual(calls, [{
    name: 'get_offering_students',
    args: { p_offering_id: offeringId },
  }]);

  const emptyApi = createFacultyApi(authClient, async () => []);
  assert.deepEqual(await emptyApi.getOfferingStudents(offeringId), []);

  const deniedCalls = [];
  const deniedApi = createFacultyApi(authClient, async (name, args) => {
    deniedCalls.push({ name, args });
    throw new Error('Unauthorized offering access');
  });
  await assert.rejects(deniedApi.getOfferingStudents(offeringId), /Unauthorized offering access/);
  assert.equal(deniedCalls[0].name, 'get_offering_students');
  assert.equal(deniedCalls.some((call) => call.name === 'get_division_students'), false);
  assert.equal(divisionId, 'b23e4567-e89b-42d3-a456-426614174000');
});

test('authorized class-teacher division roster remains available', async () => {
  const divisionId = 'b23e4567-e89b-42d3-a456-426614174000';
  const calls = [];
  const api = createFacultyApi(authClient, async (name, args) => {
    calls.push({ name, args });
    return [{
      enrollment_id: 'c23e4567-e89b-42d3-a456-426614174000',
      student_id: studentId,
      full_name: 'Division Student',
      status: 'ACTIVE',
    }];
  });
  const result = await api.getDivisionStudents(divisionId);
  assert.equal(result.length, 1);
  assert.deepEqual(calls, [{
    name: 'get_division_students',
    args: { p_class_division_id: divisionId },
  }]);
});

test('attendance and examination pages isolate offering rosters and disable stale data', async () => {
  const attendance = await readFile(path.join(root, 'src/portals/faculty/pages/FacultyAttendancePage.jsx'), 'utf8');
  const examinations = await readFile(path.join(root, 'src/portals/faculty/pages/FacultyExaminationsPage.jsx'), 'utf8');

  assert.match(attendance, /loadRosterSafely/);
  assert.match(attendance, /rosterError/);
  assert.match(attendance, /Boolean\(data\.rosterError\)/);
  assert.match(attendance, /setRecords\(\{\}\)/);
  assert.match(examinations, /loadRosterSafely/);
  assert.match(examinations, /rosterError/);
  assert.match(examinations, /Boolean\(data\.rosterError\)/);
  assert.match(examinations, /setMarks\(\{\}\)/);
});
