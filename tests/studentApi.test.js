import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudentSubmissionPath,
  calculateAttendanceSummary,
  filterEligibleStudentSubjects,
  filterPublishedRecords,
  getCurrentEnrollment,
  getTestRemainingMs,
  mapAssignmentSubmissionArgs,
  mapTestAnswerArgs,
  normalizeExternalUrl,
  getSafeExternalUrl,
  validateSubmissionFile,
} from '../src/lib/studentCore.js';
import { createStudentApi, SubmissionAfterUploadError } from '../src/api/student.js';

const termId = '123e4567-e89b-42d3-a456-426614174000';
const assignmentId = '223e4567-e89b-42d3-a456-426614174000';
const ownerId = '323e4567-e89b-42d3-a456-426614174000';
const offeringId = '423e4567-e89b-42d3-a456-426614174000';
const fileId = '523e4567-e89b-42d3-a456-426614174000';
const questionId = '623e4567-e89b-42d3-a456-426614174000';
const optionId = '723e4567-e89b-42d3-a456-426614174000';
const mockAuthClient = {
  auth: { getUser: async () => ({ data: { user: { id: ownerId } }, error: null }) },
};

test('student RPC calls use contract arguments and preserve empty catalogue results', async () => {
  const calls = [];
  const api = createStudentApi({}, async (name, args) => {
    calls.push([name, args]);
    return [];
  });

  assert.deepEqual(await api.getMyEnrollments(), []);
  assert.deepEqual(await api.getMySubjects(termId), []);
  assert.deepEqual(await api.getMyAssignments(termId), []);
  assert.deepEqual(await api.getMyAttendance(termId, []), { summary: [], sessions: [] });
  assert.deepEqual(await api.getMyExamResults(termId), []);
  assert.deepEqual(await api.getMyOnlineTests(termId), []);
  assert.deepEqual(await api.getMyAnnouncements(20, 4), []);
  assert.deepEqual(await api.getMyNotifications(true, 10, 2), []);
  await api.getMyCalendar('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z');

  assert.deepEqual(calls, [
    ['get_my_enrollments', undefined],
    ['get_my_subjects', { p_academic_term_id: termId }],
    ['get_my_assignments', { p_academic_term_id: termId }],
    ['get_my_attendance', { p_academic_term_id: termId }],
    ['get_my_exam_results', { p_academic_term_id: termId }],
    ['get_my_online_tests', { p_academic_term_id: termId }],
    ['get_my_announcements', { p_limit: 20, p_offset: 4 }],
    ['get_my_notifications', { p_unread_only: true, p_limit: 10, p_offset: 2 }],
    ['get_my_calendar', {
      p_from: '2026-01-01T00:00:00.000Z',
      p_until: '2026-02-01T00:00:00.000Z',
    }],
  ]);
});

test('malformed RPC shapes and backend errors are surfaced, not replaced with sample values', async () => {
  const invalidShape = createStudentApi({}, async () => ({ subjects: [] }));
  await assert.rejects(invalidShape.getMySubjects(), /Unexpected subjects response/);

  const failure = new Error('RPC denied');
  const rejected = createStudentApi({}, async () => { throw failure; });
  await assert.rejects(rejected.getMyAssignments(), (error) => error === failure);
});

test('only backend-authorized elective subjects are visible and current enrollment is authoritative', () => {
  const subjects = [
    { subject_id: 'core', is_elective: false, can_participate: false },
    { subject_id: 'eligible-elective', is_elective: true, can_participate: true },
    { subject_id: 'ineligible-elective', is_elective: true, can_participate: false },
  ];
  assert.deepEqual(filterEligibleStudentSubjects(subjects), subjects.slice(0, 2));
  assert.equal(getCurrentEnrollment([{ status: 'COMPLETED' }, { status: 'ACTIVE', academic_term_id: termId }]).academic_term_id, termId);
  assert.equal(getCurrentEnrollment([]), null);
});

test('assignment submissions map exact RPC args and allow file-only or text-only payloads', () => {
  const assignment = { assignment_id: assignmentId, can_submit: true };
  assert.deepEqual(mapAssignmentSubmissionArgs(assignment, {
    submissionText: '  Written answer  ',
    externalUrl: 'https://example.org/project',
  }), {
    p_assignment_id: assignmentId,
    p_submission_text: 'Written answer',
    p_attachment_path: null,
    p_external_url: 'https://example.org/project',
  });
  assert.deepEqual(mapAssignmentSubmissionArgs(assignment, {
    attachmentPath: `${offeringId}/${ownerId}/${fileId}-work.pdf`,
  }), {
    p_assignment_id: assignmentId,
    p_submission_text: null,
    p_attachment_path: `${offeringId}/${ownerId}/${fileId}-work.pdf`,
    p_external_url: null,
  });
  assert.throws(() => mapAssignmentSubmissionArgs(assignment, {}), /Provide submission text/);
  assert.throws(() => mapAssignmentSubmissionArgs({ ...assignment, can_submit: false }, { submissionText: 'work' }), /not currently accepting/);
});

test('unsafe external URLs and invalid files are rejected using bucket constraints', () => {
  assert.throws(() => normalizeExternalUrl('javascript:alert(1)'), /HTTPS/);
  assert.throws(() => normalizeExternalUrl('not a url'), /valid HTTPS external resource URL/);
  assert.throws(() => normalizeExternalUrl('http://example.org/resource'), /must use HTTPS/);
  assert.throws(() => normalizeExternalUrl('//example.org/resource'), /valid HTTPS/);
  assert.throws(() => normalizeExternalUrl('https://user:pass@example.org/resource'), /cannot include credentials/);
  assert.throws(() => normalizeExternalUrl('https://example.org/\nheader'), /valid HTTPS/);
  assert.equal(normalizeExternalUrl('https://example.org/resource'), 'https://example.org/resource');
  assert.equal(getSafeExternalUrl('https://example.org/resource'), 'https://example.org/resource');
  assert.equal(getSafeExternalUrl('javascript:alert(1)'), null);
  assert.equal(getSafeExternalUrl('/student/dashboard'), null);

  assert.equal(validateSubmissionFile({ name: 'solution.pdf', size: 1024, type: 'application/pdf' }), true);
  assert.throws(() => validateSubmissionFile({ name: 'solution.exe', size: 10, type: 'application/pdf' }), /file type is not allowed/);
  assert.throws(() => validateSubmissionFile({ name: 'solution.pdf', size: 50 * 1024 * 1024 + 1, type: 'application/pdf' }), /50 MB/);
});

test('private submission storage paths use UUID offering and authenticated owner segments', () => {
  assert.equal(
    buildStudentSubmissionPath(offeringId, ownerId, fileId, '../../my answer.pdf'),
    `${offeringId}/${ownerId}/${fileId}-____my_answer.pdf`
  );
  assert.equal(
    buildStudentSubmissionPath(offeringId, ownerId, fileId, `${'a'.repeat(120)}.pdf`).slice(-4),
    '.pdf'
  );
  assert.throws(() => buildStudentSubmissionPath('not-a-uuid', ownerId, fileId, 'work.pdf'), /Subject offering ID must be a UUID/);
});

test('assignment submission RPC is single-flight and returns only a confirmed response', async () => {
  let calls = 0;
  let finish;
  const api = createStudentApi(mockAuthClient, async (name) => {
    assert.equal(name, 'submit_assignment');
    calls += 1;
    return new Promise((resolve) => {
      finish = () => resolve({
        submission_id: '823e4567-e89b-42d3-a456-426614174000',
        attempt_number: 1,
        is_late: false,
        submitted_at: '2026-12-01T10:00:00Z',
        status: 'SUBMITTED',
      });
    });
  });
  const assignment = { assignment_id: assignmentId, offering_id: offeringId, can_submit: true };
  const first = api.submitAssignment(assignment, { submissionText: 'answer' });
  const second = api.submitAssignment(assignment, { submissionText: 'answer' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  finish();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.deepEqual(firstResult, secondResult);
});

test('submission failures do not produce success-shaped fallbacks', async () => {
  const api = createStudentApi(mockAuthClient, async () => { throw new Error('submission rejected'); });
  await assert.rejects(
    api.submitAssignment({ assignment_id: assignmentId, can_submit: true }, { submissionText: 'answer' }),
    /submission rejected/
  );
});

test('assignment files upload with a unique offering/owner path and orphan failures are reported', async () => {
  const uploads = [];
  let submissionArgs;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: ownerId } }, error: null }) },
    storage: {
      from: (bucket) => ({
        upload: async (path, file, options) => {
          uploads.push({ bucket, path, file, options });
          return { data: { path }, error: null };
        },
      }),
    },
  };
  const file = { name: 'work.pdf', size: 1024, type: 'application/pdf' };
  const api = createStudentApi(client, async (name, args) => {
    assert.equal(name, 'submit_assignment');
    submissionArgs = args;
    throw new Error('submission RPC rejected');
  }, () => fileId);
  const assignment = { assignment_id: assignmentId, offering_id: offeringId, can_submit: true };
  await assert.rejects(api.submitAssignment(assignment, { file, ownerId: '923e4567-e89b-42d3-a456-426614174000' }), (error) => {
    assert.ok(error instanceof SubmissionAfterUploadError);
    assert.match(error.message, /uploaded file may remain/);
    return true;
  });
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].bucket, 'student-submissions');
  assert.equal(uploads[0].path, `${offeringId}/${ownerId}/${fileId}-work.pdf`);
  assert.equal(uploads[0].options.upsert, false);
  assert.deepEqual(submissionArgs, {
    p_assignment_id: assignmentId,
    p_submission_text: null,
    p_attachment_path: `${offeringId}/${ownerId}/${fileId}-work.pdf`,
    p_external_url: null,
  });
  assert.equal(api.uploadAssignmentFile, undefined);
});

test('attendance summaries use finalized records only and exclude excused sessions from the denominator', () => {
  const summary = calculateAttendanceSummary([
    { offering_id: 'offering', component_type: 'THEORY', subject_code: 'CS1', subject_name: 'Networks', status: 'PRESENT', session_status: 'FINALIZED' },
    { offering_id: 'offering', component_type: 'THEORY', subject_code: 'CS1', subject_name: 'Networks', status: 'LATE', session_status: 'FINALIZED' },
    { offering_id: 'offering', component_type: 'THEORY', subject_code: 'CS1', subject_name: 'Networks', status: 'ABSENT', session_status: 'FINALIZED' },
    { offering_id: 'offering', component_type: 'THEORY', subject_code: 'CS1', subject_name: 'Networks', status: 'EXCUSED', session_status: 'FINALIZED' },
    { offering_id: 'offering', component_type: 'THEORY', subject_code: 'CS1', subject_name: 'Networks', status: 'ABSENT', session_status: 'DRAFT' },
  ]);
  assert.equal(summary[0].total_sessions, 4);
  assert.equal(summary[0].attendance_percentage, 66.67);
  assert.equal(calculateAttendanceSummary([
    { offering_id: 'only-excused', component_type: 'PRACTICAL', status: 'EXCUSED', session_status: 'FINALIZED' },
  ])[0].attendance_percentage, null);
});

test('unpublished examination records are excluded', () => {
  assert.deepEqual(filterPublishedRecords([
    { id: 'published', status: 'PUBLISHED' },
    { id: 'draft', status: 'DRAFT' },
    { id: 'scheduled', status: 'SCHEDULED' },
  ]), [{ id: 'published', status: 'PUBLISHED' }]);
});

test('test deadlines use the server timestamp and answer mapping matches supported question types', () => {
  const attempt = {
    expires_at: '2026-12-01T11:00:00.000Z',
    server_time: '2026-12-01T10:00:00.000Z',
  };
  assert.equal(getTestRemainingMs(attempt, Date.parse('2026-12-01T10:15:00.000Z'), Date.parse('2026-12-01T10:00:00.000Z')), 45 * 60 * 1000);
  assert.equal(getTestRemainingMs(attempt, Date.parse('2026-12-01T11:01:00.000Z'), Date.parse('2026-12-01T10:00:00.000Z')), 0);

  assert.deepEqual(mapTestAnswerArgs({
    attempt_question_id: questionId,
    question_type: 'SINGLE_CHOICE',
    options: [{ option_id: optionId, option_text: 'Option A' }],
  }, { selectedOptionIds: [optionId] }), {
    p_attempt_question_id: questionId,
    p_selected_option_ids: [optionId],
    p_descriptive_answer: null,
  });
  assert.throws(() => mapTestAnswerArgs({
    attempt_question_id: questionId,
    question_type: 'SINGLE_CHOICE',
    options: [{ option_id: optionId, option_text: 'Option A' }],
  }, { selectedOptionIds: ['923e4567-e89b-42d3-a456-426614174000'] }), /only options provided/);
});
