import { isUuid } from './authCore.js';
import { buildStudentSubmissionPath, normalizeExternalUrl, requireUuid } from './studentCore.js';

export const ASSIGNMENT_TYPES = Object.freeze(['ASSIGNMENT', 'CASE_STUDY', 'PRACTICAL', 'PROJECT', 'HOMEWORK']);
export const ATTENDANCE_STATUSES = Object.freeze(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']);
export const EXAM_TYPES = Object.freeze(['UNIT_TEST', 'INTERNAL', 'MID_SEMESTER', 'END_SEMESTER', 'PRACTICAL', 'ORAL', 'VIVA', 'OTHER']);
export const EXAM_STATUSES = Object.freeze(['DRAFT', 'SCHEDULED', 'COMPLETED', 'PUBLISHED', 'CANCELLED']);
export const MATERIAL_TYPES = Object.freeze(['NOTE', 'PDF', 'PRESENTATION', 'VIDEO', 'LINK', 'DOCUMENT', 'OTHER']);
export const QUESTION_TYPES = Object.freeze(['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'DESCRIPTIVE']);
export const TEST_STATUSES = Object.freeze(['DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED']);
export const FACULTY_SELECTION_STATUSES = Object.freeze(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']);
export const REGISTRATION_DECISIONS = Object.freeze(['APPROVED', 'REJECTED']);
export const EVALUATION_DECISIONS = Object.freeze(['EVALUATED', 'RETURNED']);

export function isStaleEvaluationError(error) {
  return /attempt.*(changed|stale|expected)|stale/i.test(error?.message || '');
}

const STORAGE_BUCKETS = Object.freeze({
  'study-materials': {
    maxBytes: 50 * 1024 * 1024,
    mimeTypes: new Set([
      'application/pdf',
      'text/plain',
      'image/jpeg',
      'image/png',
      'application/msword',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ]),
  },
  'assignment-attachments': {
    maxBytes: 25 * 1024 * 1024,
    mimeTypes: new Set([
      'application/pdf',
      'text/plain',
      'image/jpeg',
      'image/png',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]),
  },
});

function requireText(value, label, maxLength = 500) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new TypeError(`${label} must contain 1 to ${maxLength} characters.`);
  }
  return value.trim();
}

function requireFiniteNumber(value, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new TypeError(`${label} must be between ${min} and ${max}.`);
  }
  return number;
}

function requireDate(value, label) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(`${label} must be a valid date.`);
  return date.toISOString();
}

function requireCalendarDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(`${label} must be a valid calendar date.`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new TypeError(`${label} must be a valid calendar date.`);
  }
  return value;
}

export function mapFacultySelectionArgs(offeringId, requestNote = '') {
  requireUuid(offeringId, 'Offering ID');
  if (typeof requestNote !== 'string' || requestNote.trim().length > 1000) {
    throw new TypeError('Selection notes must be 1,000 characters or fewer.');
  }
  return {
    p_subject_offering_id: offeringId,
    p_request_note: requestNote.trim() || null,
  };
}

export function canReviewRegistrationForDivision(registration, assignedDivisionIds) {
  return registration?.requested_role === 'STUDENT'
    && isUuid(registration.class_division_id)
    && assignedDivisionIds.has(registration.class_division_id);
}

export function mapRegistrationReviewArgs(requestId, decision, rejectionReason = '') {
  requireUuid(requestId, 'Registration request ID');
  if (!REGISTRATION_DECISIONS.includes(decision)) throw new TypeError('Unsupported registration decision.');
  const reason = typeof rejectionReason === 'string' ? rejectionReason.trim() : '';
  if (decision === 'REJECTED' && !reason) throw new TypeError('A rejection reason is required.');
  if (reason.length > 2000) throw new TypeError('Rejection reason is too long.');
  return {
    p_request_id: requestId,
    p_decision: decision,
    p_rejection_reason: reason || null,
  };
}

export function mapCreateAssignmentArgs(fields) {
  requireUuid(fields?.offeringId, 'Offering ID');
  if (!ASSIGNMENT_TYPES.includes(fields.assignmentType)) throw new TypeError('Unsupported assignment type.');
  const availableFrom = requireDate(fields.availableFrom, 'Available-from date');
  const dueAt = requireDate(fields.dueAt, 'Due date');
  const lateUntil = fields.lateSubmissionUntil
    ? requireDate(fields.lateSubmissionUntil, 'Late submission deadline')
    : null;
  if (Date.parse(availableFrom) > Date.parse(dueAt)
    || (lateUntil && Date.parse(lateUntil) < Date.parse(dueAt))) {
    throw new TypeError('Assignment availability and submission deadlines are inconsistent.');
  }
  if (typeof fields.allowLateSubmission !== 'boolean'
    || typeof fields.allowResubmission !== 'boolean') {
    throw new TypeError('Assignment submission rules must be explicit.');
  }
  if (fields.allowLateSubmission && !lateUntil) {
    throw new TypeError('A late submission deadline is required when late work is enabled.');
  }
  const maximumAttempts = Number(fields.maximumAttempts);
  if (!Number.isInteger(maximumAttempts) || maximumAttempts < 1) {
    throw new TypeError('Maximum attempts must be a positive whole number.');
  }
  return {
    p_offering_id: fields.offeringId,
    p_title: requireText(fields.title, 'Assignment title'),
    p_description: typeof fields.description === 'string' ? fields.description.trim() || null : null,
    p_maximum_marks: requireFiniteNumber(fields.maximumMarks, 'Maximum marks', 0.01),
    p_due_at: dueAt,
    p_assignment_type: fields.assignmentType,
    p_instructions: typeof fields.instructions === 'string' ? fields.instructions.trim() || null : null,
    p_available_from: availableFrom,
    p_allow_late_submission: fields.allowLateSubmission,
    p_late_submission_until: fields.allowLateSubmission ? lateUntil : null,
    p_allow_resubmission: fields.allowResubmission,
    p_maximum_attempts: maximumAttempts,
    p_attachment_path: fields.attachmentPath || null,
  };
}

export function mapAssignmentStatusArgs(assignmentId, status) {
  requireUuid(assignmentId, 'Assignment ID');
  if (!['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(status)) {
    throw new TypeError('Unsupported assignment status.');
  }
  return { p_assignment_id: assignmentId, p_status: status };
}

export function mapEvaluationArgs(submissionId, expectedAttempt, decision, marks = null, feedback = null) {
  requireUuid(submissionId, 'Submission ID');
  if (!Number.isInteger(expectedAttempt) || expectedAttempt < 1) {
    throw new TypeError('The reviewed submission attempt must be a positive whole number.');
  }
  if (!EVALUATION_DECISIONS.includes(decision)) throw new TypeError('Unsupported evaluation decision.');
  const normalizedFeedback = typeof feedback === 'string' ? feedback.trim() || null : null;
  const normalizedMarks = marks === null || marks === '' ? null : requireFiniteNumber(marks, 'Marks');
  if (decision === 'EVALUATED' && normalizedMarks === null) {
    throw new TypeError('Marks are required for an evaluation.');
  }
  if (decision === 'RETURNED' && (!normalizedFeedback || normalizedMarks !== null)) {
    throw new TypeError('Returned work requires feedback and cannot receive final marks.');
  }
  return {
    p_submission_id: submissionId,
    p_expected_attempt: expectedAttempt,
    p_decision: decision,
    p_marks: normalizedMarks,
    p_feedback: normalizedFeedback,
  };
}

export function mapDescriptiveAnswerArgs(question, marks, feedback = null) {
  requireUuid(question?.id, 'Attempt question ID');
  if (question.question_type !== 'DESCRIPTIVE') {
    throw new TypeError('Only descriptive answers can be manually evaluated.');
  }
  const maximumMarks = requireFiniteNumber(question.maximum_marks, 'Maximum marks', 0.01);
  if (typeof feedback !== 'string' && feedback !== null) {
    throw new TypeError('Evaluation feedback must be text.');
  }
  const normalizedFeedback = typeof feedback === 'string' ? feedback.trim() || null : null;
  if (normalizedFeedback?.length > 2000) throw new TypeError('Evaluation feedback is too long.');
  return {
    p_attempt_question_id: question.id,
    p_marks: requireFiniteNumber(marks, 'Marks', 0, maximumMarks),
    p_feedback: normalizedFeedback,
  };
}

export function mapAttendanceRecords(roster, records) {
  if (!Array.isArray(roster) || !Array.isArray(records)) throw new TypeError('Attendance roster and records must be arrays.');
  const eligible = new Set(roster.map((student) => requireUuid(student.student_id, 'Roster student ID')));
  const seen = new Set();
  return records.filter((record) => record?.status).map((record) => {
    const studentId = requireUuid(record.student_id, 'Attendance student ID');
    if (!eligible.has(studentId)) throw new TypeError('Attendance includes a student outside the offering roster.');
    if (seen.has(studentId)) throw new TypeError('Attendance contains a duplicate student.');
    if (!ATTENDANCE_STATUSES.includes(record.status)) throw new TypeError('Unsupported attendance status.');
    seen.add(studentId);
    return {
      student_id: studentId,
      status: record.status,
      remarks: typeof record.remarks === 'string' ? record.remarks.trim() || null : null,
    };
  });
}

export function mapExaminationMarks(examination, roster, records) {
  requireUuid(examination?.id, 'Examination ID');
  const maximumMarks = requireFiniteNumber(examination.maximum_marks, 'Maximum marks', 0.01);
  if (!Array.isArray(roster) || !Array.isArray(records)) throw new TypeError('Examination roster and marks must be arrays.');
  const eligible = new Set(roster.map((student) => requireUuid(student.student_id, 'Roster student ID')));
  const seen = new Set();
  return records.filter((record) => record?.is_absent
    || (record?.marks_obtained !== '' && record?.marks_obtained !== null && record?.marks_obtained !== undefined)).map((record) => {
    const studentId = requireUuid(record.student_id, 'Examination student ID');
    if (!eligible.has(studentId)) throw new TypeError('Examination marks include a student outside the offering roster.');
    if (seen.has(studentId)) throw new TypeError('Examination marks contain a duplicate student.');
    const isAbsent = record.is_absent === true;
    const marks = isAbsent ? null : requireFiniteNumber(record.marks_obtained, 'Marks', 0, maximumMarks);
    if (isAbsent && record.marks_obtained !== '' && record.marks_obtained !== null && record.marks_obtained !== undefined) {
      throw new TypeError('An absent student cannot also have marks.');
    }
    seen.add(studentId);
    return {
      student_id: studentId,
      marks_obtained: marks,
      is_absent: isAbsent,
      remarks: typeof record.remarks === 'string' ? record.remarks.trim() || null : null,
    };
  });
}

export function mapExaminationStatusArgs(examinationId, status) {
  requireUuid(examinationId, 'Examination ID');
  if (!EXAM_STATUSES.includes(status)) throw new TypeError('Unsupported examination status.');
  return { p_examination_id: examinationId, p_status: status };
}

export function mapCreateExaminationArgs(fields) {
  requireUuid(fields?.offeringId, 'Offering ID');
  if (!EXAM_TYPES.includes(fields.examType)) throw new TypeError('Unsupported examination type.');
  const examDate = requireCalendarDate(fields.examDate, 'Examination date');
  const maximumMarks = requireFiniteNumber(fields.maximumMarks, 'Maximum marks', 0.01);
  const passingMarks = requireFiniteNumber(fields.passingMarks, 'Passing marks');
  if (passingMarks > maximumMarks) throw new TypeError('Passing marks cannot exceed maximum marks.');
  return {
    p_offering_id: fields.offeringId,
    p_title: requireText(fields.title, 'Examination title'),
    p_exam_type: fields.examType,
    p_exam_date: examDate,
    p_maximum_marks: maximumMarks,
    p_passing_marks: passingMarks,
    p_description: typeof fields.description === 'string' ? fields.description.trim() || null : null,
    p_start_time: fields.startTime || null,
    p_end_time: fields.endTime || null,
    p_venue: typeof fields.venue === 'string' ? fields.venue.trim() || null : null,
  };
}

export function validateFacultyUploadFile(bucket, file) {
  const config = STORAGE_BUCKETS[bucket];
  if (!config) throw new TypeError('This storage bucket is not permitted.');
  if (!file || typeof file.name !== 'string' || !file.name.trim() || file.name.length > 255) {
    throw new TypeError('Choose a file with a valid filename of 255 characters or fewer.');
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > config.maxBytes) {
    throw new TypeError(`The file must be between 1 byte and ${Math.floor(config.maxBytes / (1024 * 1024))} MB.`);
  }
  if (!config.mimeTypes.has(file.type)) throw new TypeError('This file type is not allowed in the selected bucket.');
  return true;
}

export function buildFacultyStoragePath(offeringId, ownerId, uniqueFileId, filename) {
  return buildStudentSubmissionPath(offeringId, ownerId, uniqueFileId, filename);
}

export function mapCreateMaterialArgs(fields) {
  requireUuid(fields?.offeringId, 'Offering ID');
  if (!MATERIAL_TYPES.includes(fields.materialType)) throw new TypeError('Unsupported material type.');
  if (!fields.contentText && !fields.externalUrl && !fields.storagePath) {
    throw new TypeError('Provide material text, an external link, or an uploaded file.');
  }
  return {
    p_offering_id: fields.offeringId,
    p_title: requireText(fields.title, 'Material title'),
    p_material_type: fields.materialType,
    p_description: typeof fields.description === 'string' ? fields.description.trim() || null : null,
    p_content_text: typeof fields.contentText === 'string' ? fields.contentText.trim() || null : null,
    p_external_url: normalizeExternalUrl(fields.externalUrl),
    p_storage_path: fields.storagePath || null,
    p_unit_id: fields.unitId || null,
    p_topic_id: fields.topicId || null,
  };
}

export function mapCreateOnlineTestArgs(fields) {
  requireUuid(fields?.offeringId, 'Offering ID');
  const availableFrom = requireDate(fields.availableFrom, 'Test opening time');
  const availableUntil = requireDate(fields.availableUntil, 'Test closing time');
  if (Date.parse(availableUntil) <= Date.parse(availableFrom)) {
    throw new TypeError('The test closing time must be after its opening time.');
  }
  const durationMinutes = Number(fields.durationMinutes);
  const maximumAttempts = Number(fields.maximumAttempts);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1
    || !Number.isInteger(maximumAttempts) || maximumAttempts < 1) {
    throw new TypeError('Test duration and maximum attempts must be positive whole numbers.');
  }
  if (typeof fields.shuffleQuestions !== 'boolean') {
    throw new TypeError('Question shuffle setting must be a boolean.');
  }
  return {
    p_offering_id: fields.offeringId,
    p_title: requireText(fields.title, 'Test title'),
    p_duration_minutes: durationMinutes,
    p_available_from: availableFrom,
    p_available_until: availableUntil,
    p_description: typeof fields.description === 'string' ? fields.description.trim() || null : null,
    p_instructions: typeof fields.instructions === 'string' ? fields.instructions.trim() || null : null,
    p_maximum_attempts: maximumAttempts,
    p_passing_percentage: requireFiniteNumber(fields.passingPercentage, 'Passing percentage', 0, 100),
    p_shuffle_questions: fields.shuffleQuestions,
  };
}

export function validateQuestionOptions(questionType, options) {
  if (!QUESTION_TYPES.includes(questionType) || !Array.isArray(options)) {
    throw new TypeError('Question type or options are invalid.');
  }
  const normalized = options.map((option) => ({
    option_text: requireText(option?.option_text, 'Option text', 1000),
    is_correct: option?.is_correct === true,
  }));
  if (questionType === 'DESCRIPTIVE' && normalized.length !== 0) {
    throw new TypeError('Descriptive questions cannot include choice options.');
  }
  if (questionType === 'TRUE_FALSE') {
    const values = normalized.map((option) => option.option_text.toLowerCase());
    if (normalized.length !== 2 || new Set(values).size !== 2
      || !values.includes('true') || !values.includes('false')
      || normalized.filter((option) => option.is_correct).length !== 1) {
      throw new TypeError('True/false questions require True and False options with exactly one correct answer.');
    }
  }
  if (questionType === 'SINGLE_CHOICE' || questionType === 'MULTIPLE_CHOICE') {
    const correctCount = normalized.filter((option) => option.is_correct).length;
    if (normalized.length < 2 || normalized.length > 10
      || (questionType === 'SINGLE_CHOICE' && correctCount !== 1)
      || (questionType === 'MULTIPLE_CHOICE' && correctCount < 2)) {
      throw new TypeError('Choice question options or correct answers do not meet the database rules.');
    }
  }
  return normalized;
}

export function mapCreateQuestionArgs(fields) {
  requireUuid(fields?.offeringId, 'Offering ID');
  return {
    p_offering_id: fields.offeringId,
    p_question_type: fields.questionType,
    p_question_text: requireText(fields.questionText, 'Question text', 5000),
    p_options: validateQuestionOptions(fields.questionType, fields.options || []),
    p_difficulty: requireText(fields.difficulty || 'MEDIUM', 'Difficulty', 100),
    p_explanation: typeof fields.explanation === 'string' ? fields.explanation.trim() || null : null,
  };
}

export function mapAddQuestionArgs(fields) {
  requireUuid(fields?.testId, 'Test ID');
  requireUuid(fields?.questionId, 'Question ID');
  const questionNumber = Number(fields.questionNumber);
  if (!Number.isInteger(questionNumber) || questionNumber < 1) throw new TypeError('Question order must be a positive whole number.');
  return {
    p_test_id: fields.testId,
    p_question_id: fields.questionId,
    p_question_number: questionNumber,
    p_maximum_marks: requireFiniteNumber(fields.maximumMarks, 'Maximum marks', 0.01),
    p_negative_marks: requireFiniteNumber(fields.negativeMarks ?? 0, 'Negative marks'),
  };
}

export function requireFacultyUuid(value, label) {
  return requireUuid(value, label);
}
