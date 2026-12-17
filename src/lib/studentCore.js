import { isUuid } from './authCore.js';
export { isUuid } from './authCore.js';

const ALLOWED_FILE_TYPES = new Map([
  ['application/pdf', new Set(['pdf'])],
  ['text/plain', new Set(['txt'])],
  ['image/jpeg', new Set(['jpg', 'jpeg'])],
  ['image/png', new Set(['png'])],
  ['application/msword', new Set(['doc'])],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', new Set(['docx'])],
  ['application/vnd.openxmlformats-officedocument.presentationml.presentation', new Set(['pptx'])],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', new Set(['xlsx'])],
  ['application/zip', new Set(['zip'])],
  ['application/x-zip-compressed', new Set(['zip'])],
]);

export const MAX_STUDENT_SUBMISSION_BYTES = 50 * 1024 * 1024;
export const ONLINE_TEST_QUESTION_TYPES = Object.freeze([
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'DESCRIPTIVE',
]);

export function requireUuid(value, label) {
  if (!isUuid(value)) throw new TypeError(`${label} must be a UUID.`);
  return value;
}

export function requireRpcArray(value, label) {
  if (!Array.isArray(value)) {
    throw new Error(`Unexpected ${label} response from Supabase.`);
  }
  return value;
}

export function requireRpcRecord(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Unexpected ${label} response from Supabase.`);
  }
  return value;
}

export function requireRpcRecords(value, label) {
  return requireRpcArray(value, label).map((item) => requireRpcRecord(item, label));
}

export function getCurrentEnrollment(enrollments) {
  return requireRpcArray(enrollments, 'enrollments')
    .find((enrollment) => enrollment.status === 'ACTIVE') || null;
}

export function filterEligibleStudentSubjects(subjects) {
  return requireRpcArray(subjects, 'subjects')
    .filter((subject) => !subject.is_elective || subject.can_participate === true);
}

export function isPublishedRecord(record) {
  return record?.status === 'PUBLISHED';
}

export function filterPublishedRecords(records) {
  return requireRpcArray(records, 'published records').filter(isPublishedRecord);
}

export function normalizeExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(value) || value !== value.trim() || value.startsWith('//')) {
    throw new TypeError('Enter a valid HTTPS external resource URL.');
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError('Enter a valid HTTPS external resource URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new TypeError('External resource links must use HTTPS and cannot include credentials.');
  }
  return url.href;
}

export function getSafeExternalUrl(value) {
  try {
    return normalizeExternalUrl(value);
  } catch {
    return null;
  }
}

export function mapAssignmentSubmissionArgs(assignment, submission) {
  requireUuid(assignment?.assignment_id, 'Assignment ID');
  if (!assignment.can_submit) {
    throw new Error('The assignment is not currently accepting submissions.');
  }
  const submissionText = typeof submission?.submissionText === 'string'
    ? submission.submissionText.trim() || null
    : null;
  const attachmentPath = typeof submission?.attachmentPath === 'string'
    ? submission.attachmentPath.trim() || null
    : null;
  const externalUrl = normalizeExternalUrl(submission?.externalUrl);
  if (!submissionText && !attachmentPath && !externalUrl) {
    throw new TypeError('Provide submission text, an allowed file, or an external URL.');
  }
  return {
    p_assignment_id: assignment.assignment_id,
    p_submission_text: submissionText,
    p_attachment_path: attachmentPath,
    p_external_url: externalUrl,
  };
}

export function validateSubmissionFile(file) {
  if (!file || typeof file !== 'object') throw new TypeError('Choose a file to submit.');
  if (typeof file.name !== 'string' || !file.name.trim() || file.name.length > 255) {
    throw new TypeError('The file must have a valid filename of 255 characters or fewer.');
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_STUDENT_SUBMISSION_BYTES) {
    throw new TypeError('The file must be between 1 byte and 50 MB.');
  }
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!ALLOWED_FILE_TYPES.get(file.type)?.has(extension)) {
    throw new TypeError('This file type is not allowed for student submissions.');
  }
  return true;
}

export function sanitizeSubmissionFilename(filename) {
  const normalizedName = filename
    .replace(/[\\/]/g, '_')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^[.]+/, '');
  const extensionIndex = normalizedName.lastIndexOf('.');
  const extension = extensionIndex > 0 ? normalizedName.slice(extensionIndex) : '';
  const baseName = extension ? normalizedName.slice(0, extensionIndex) : normalizedName;
  const safeName = `${baseName.slice(0, Math.max(1, 100 - extension.length))}${extension.slice(-99)}`;
  if (!safeName) throw new TypeError('The filename could not be made safe for storage.');
  return safeName;
}

export function buildStudentSubmissionPath(offeringId, ownerId, fileId, filename) {
  requireUuid(offeringId, 'Subject offering ID');
  requireUuid(ownerId, 'Authenticated owner ID');
  requireUuid(fileId, 'Unique file ID');
  return `${offeringId}/${ownerId}/${fileId}-${sanitizeSubmissionFilename(filename)}`;
}

export function calculateAttendanceSummary(records) {
  const grouped = new Map();
  for (const record of requireRpcArray(records, 'attendance records')) {
    if (record.session_status !== 'FINALIZED') continue;
    const key = `${record.offering_id}:${record.component_type}`;
    const summary = grouped.get(key) || {
      offering_id: record.offering_id,
      subject_code: record.subject_code,
      subject_name: record.subject_name,
      component_type: record.component_type,
      total_sessions: 0,
      present_sessions: 0,
      absent_sessions: 0,
      late_sessions: 0,
      excused_sessions: 0,
    };
    summary.total_sessions += 1;
    if (record.status === 'PRESENT') summary.present_sessions += 1;
    if (record.status === 'ABSENT') summary.absent_sessions += 1;
    if (record.status === 'LATE') summary.late_sessions += 1;
    if (record.status === 'EXCUSED') summary.excused_sessions += 1;
    grouped.set(key, summary);
  }
  return [...grouped.values()].map((summary) => {
    const countedSessions = summary.present_sessions + summary.absent_sessions + summary.late_sessions;
    return {
      ...summary,
      attendance_percentage: countedSessions
        ? Number((((summary.present_sessions + summary.late_sessions) / countedSessions) * 100).toFixed(2))
        : null,
    };
  });
}

export function getTestRemainingMs(attempt, clientNow = Date.now(), receivedAt = clientNow) {
  const expiresAt = Date.parse(attempt?.expires_at);
  const serverTime = Date.parse(attempt?.server_time);
  if (!Number.isFinite(expiresAt) || !Number.isFinite(serverTime)) {
    throw new Error('The server did not return valid test timing information.');
  }
  const serverOffset = serverTime - receivedAt;
  return Math.max(0, expiresAt - (clientNow + serverOffset));
}

export function mapTestAnswerArgs(question, answer) {
  requireUuid(question?.attempt_question_id, 'Attempt question ID');
  if (!ONLINE_TEST_QUESTION_TYPES.includes(question.question_type)) {
    throw new Error('This question type is not supported by the test contract.');
  }
  const selectedOptionIds = Array.isArray(answer?.selectedOptionIds)
    ? [...new Set(answer.selectedOptionIds)]
    : [];
  const options = Array.isArray(question.options) ? question.options : [];
  if (selectedOptionIds.some((id) => !isUuid(id) || !options.some((option) => option.option_id === id))) {
    throw new TypeError('Select only options provided for this question.');
  }
  const descriptiveAnswer = typeof answer?.descriptiveAnswer === 'string'
    ? answer.descriptiveAnswer
    : null;
  if (question.question_type === 'DESCRIPTIVE') {
    if (selectedOptionIds.length) throw new TypeError('Descriptive questions do not accept selected options.');
    if ((descriptiveAnswer || '').length > 50000) {
      throw new TypeError('The answer must be 50,000 characters or fewer.');
    }
  } else {
    if (descriptiveAnswer?.trim()) throw new TypeError('Select an option instead of entering text.');
    if (['SINGLE_CHOICE', 'TRUE_FALSE'].includes(question.question_type) && selectedOptionIds.length > 1) {
      throw new TypeError('Select at most one answer.');
    }
  }
  return {
    p_attempt_question_id: question.attempt_question_id,
    p_selected_option_ids: selectedOptionIds,
    p_descriptive_answer: descriptiveAnswer,
  };
}

export function createSingleFlight() {
  const requests = new Map();
  return (key, operation) => {
    if (requests.has(key)) return requests.get(key);
    const request = Promise.resolve().then(operation);
    requests.set(key, request);
    return request.finally(() => {
      if (requests.get(key) === request) requests.delete(key);
    });
  };
}
