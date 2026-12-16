import { createRpcInvoker, getSupabaseClient } from '../lib/supabase.js';
import { createSharedApi } from './shared.js';
import {
  buildFacultyStoragePath,
  canReviewRegistrationForDivision,
  mapAddQuestionArgs,
  mapAssignmentStatusArgs,
  mapAttendanceRecords,
  mapCreateAssignmentArgs,
  mapCreateExaminationArgs,
  mapCreateMaterialArgs,
  mapCreateOnlineTestArgs,
  mapCreateQuestionArgs,
  mapDescriptiveAnswerArgs,
  mapExaminationMarks,
  mapExaminationStatusArgs,
  mapEvaluationArgs,
  mapFacultySelectionArgs,
  mapRegistrationReviewArgs,
  requireFacultyUuid,
  validateFacultyUploadFile,
} from '../lib/facultyCore.js';
import { createSingleFlight, requireRpcArray, requireRpcRecord, requireRpcRecords, requireUuid } from '../lib/studentCore.js';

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

async function getAuthenticatedUserId(client) {
  if (!client.auth?.getUser) throw new Error('Supabase authentication is unavailable.');
  const { data, error } = await client.auth.getUser();
  throwQueryError('Loading authenticated faculty identity', error);
  return requireUuid(data?.user?.id, 'Authenticated faculty ID');
}

function requireRpcUuid(value, operation) {
  return requireUuid(value, `${operation} UUID`);
}

function createUuid() {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure file identifiers are unavailable in this browser.');
  return globalThis.crypto.randomUUID();
}

export class FacultyUploadMutationError extends Error {
  constructor(storagePath, operation, cause) {
    super(`The file uploaded, but ${operation} was not accepted. The uploaded file may remain in private storage.`);
    this.name = 'FacultyUploadMutationError';
    this.storagePath = storagePath;
    this.cause = cause;
  }
}

export function createFacultyApi(client, invokeRpc = createRpcInvoker(client), uuidFactory = createUuid) {
  const runSingleFlight = createSingleFlight();
  const sharedApi = createSharedApi(client, invokeRpc);

  const uploadFacultyFile = async (bucket, offeringId, file) => {
    requireUuid(offeringId, 'Offering ID');
    validateFacultyUploadFile(bucket, file);
    const ownerId = await getAuthenticatedUserId(client);
    const path = buildFacultyStoragePath(offeringId, ownerId, uuidFactory(), file.name);
    const { data, error } = await client.storage.from(bucket).upload(path, file, {
      upsert: false,
      contentType: file.type,
    });
    throwQueryError('Uploading faculty file', error);
    if (data?.path !== path) throw new Error('Supabase returned an unexpected uploaded file path.');
    return path;
  };

  const getAcademicTerms = async () => {
    const terms = await queryRows(
      client.from('academic_terms')
        .select('id,name,status,academic_year_id,start_date,end_date,selection_open_at,selection_close_at')
        .in('status', ['SELECTION_OPEN', 'ACTIVE'])
        .order('start_date', { ascending: false }),
      'Academic terms'
    );
    const yearIds = [...new Set(terms.map((term) => term.academic_year_id).filter(Boolean))];
    const years = yearIds.length
      ? await queryRows(
        client.from('academic_years')
          .select('id,name,is_active,start_date,end_date')
          .in('id', yearIds),
        'Academic years'
      )
      : [];
    const yearById = new Map(years.map((year) => [year.id, year]));
    return terms.map((term) => ({ ...term, academic_year: yearById.get(term.academic_year_id) || null }));
  };

  const getDepartments = async () => queryRows(
    client.from('departments')
      .select('id,code,name,is_active')
      .eq('is_active', true)
      .order('name', { ascending: true }),
    'Departments'
  );

  const getAvailableOfferings = async (termId, departmentId = null) => {
    requireUuid(termId, 'Academic term ID');
    if (departmentId !== null) requireUuid(departmentId, 'Department ID');
    return requireRpcRecords(
      await invokeRpc('get_available_offerings', {
        p_academic_term_id: termId,
        p_department_id: departmentId,
      }),
      'available offerings'
    ).map((offering) => {
      requireUuid(offering.offering_id, 'Offering ID');
      requireUuid(offering.department_id, 'Department ID');
      requireUuid(offering.class_division_id, 'Class division ID');
      if (typeof offering.has_pending_request !== 'boolean'
        || typeof offering.has_active_allocation !== 'boolean'
        || typeof offering.is_cross_department !== 'boolean') {
        throw new Error('Supabase returned an invalid faculty offering record.');
      }
      return offering;
    });
  };

  const getMyFacultySelections = async (termId = null) => {
    if (termId !== null) requireUuid(termId, 'Academic term ID');
    return requireRpcRecords(
      await invokeRpc('get_my_faculty_selections', { p_academic_term_id: termId }),
      'faculty selections'
    );
  };

  const submitFacultySelection = async (offeringId, requestNote = '') => {
    const ownerId = await getAuthenticatedUserId(client);
    const args = mapFacultySelectionArgs(offeringId, requestNote);
    return runSingleFlight(
      `faculty-selection:${ownerId}:${offeringId}`,
      async () => requireRpcUuid(await invokeRpc('submit_faculty_selection', args), 'Selection request')
    );
  };

  const cancelFacultySelection = async (requestId) => {
    requireUuid(requestId, 'Selection request ID');
    const ownerId = await getAuthenticatedUserId(client);
    return runSingleFlight(
      `cancel-faculty-selection:${ownerId}:${requestId}`,
      async () => requireRpcUuid(await invokeRpc('cancel_faculty_selection', { p_request_id: requestId }), 'Cancelled selection')
    );
  };

  const loadMyFacultyAllocations = async (termId = null) => {
    if (termId !== null) requireUuid(termId, 'Academic term ID');
    return requireRpcRecords(
      await invokeRpc('get_my_faculty_allocations', { p_academic_term_id: termId }),
      'faculty allocations'
    ).map((allocation) => {
      requireUuid(allocation.allocation_id, 'Allocation ID');
      requireUuid(allocation.offering_id, 'Offering ID');
      if (typeof allocation.can_teach !== 'boolean') {
        throw new Error('Supabase returned an invalid faculty allocation record.');
      }
      return allocation;
    });
  };

  const getMyFacultyAllocations = async (termId = null) =>
    (await loadMyFacultyAllocations(termId)).filter((allocation) => allocation.can_teach);

  const getMyFacultyAllocationHistory = async () => loadMyFacultyAllocations();

  const getClassTeacherAssignments = async () => {
    const facultyId = await getAuthenticatedUserId(client);
    const assignments = await queryRows(
      client.from('class_teacher_assignments')
        .select('id,class_division_id,assigned_at,ended_at,is_active')
        .eq('faculty_id', facultyId)
        .eq('is_active', true),
      'Class teacher assignments'
    );
    const divisionIds = [...new Set(assignments.map((item) => item.class_division_id))];
    if (!divisionIds.length) return [];
    const divisions = await queryRows(
      client.from('class_divisions')
        .select('id,display_name,division_code,program_semester_id,academic_term_id,is_active')
        .in('id', divisionIds),
      'Assigned class divisions'
    );
    const semesterIds = [...new Set(divisions.map((division) => division.program_semester_id))];
    const semesters = semesterIds.length
      ? await queryRows(
        client.from('program_semesters').select('id,program_id,semester_number').in('id', semesterIds),
        'Class program semesters'
      )
      : [];
    const programIds = [...new Set(semesters.map((semester) => semester.program_id))];
    const programs = programIds.length
      ? await queryRows(
        client.from('programs').select('id,name,department_id').in('id', programIds),
        'Class programs'
      )
      : [];
    const termIds = [...new Set(divisions.map((division) => division.academic_term_id))];
    const terms = termIds.length
      ? await queryRows(
        client.from('academic_terms').select('id,name,academic_year_id').in('id', termIds),
        'Class academic terms'
      )
      : [];
    const yearIds = [...new Set(terms.map((term) => term.academic_year_id))];
    const years = yearIds.length
      ? await queryRows(client.from('academic_years').select('id,name').in('id', yearIds), 'Class academic years')
      : [];
    const departments = await getDepartments();
    const semesterById = new Map(semesters.map((row) => [row.id, row]));
    const programById = new Map(programs.map((row) => [row.id, row]));
    const termById = new Map(terms.map((row) => [row.id, row]));
    const yearById = new Map(years.map((row) => [row.id, row]));
    const departmentById = new Map(departments.map((row) => [row.id, row]));
    const divisionById = new Map(divisions.map((row) => {
      const semester = semesterById.get(row.program_semester_id);
      const program = semester && programById.get(semester.program_id);
      const term = termById.get(row.academic_term_id);
      return [row.id, {
        ...row,
        semester: semester?.semester_number ?? null,
        program: program?.name ?? null,
        department: program ? departmentById.get(program.department_id)?.name ?? null : null,
        academic_term: term?.name ?? null,
        academic_year: term ? yearById.get(term.academic_year_id)?.name ?? null : null,
      }];
    }));
    return assignments.map((assignment) => ({
      ...assignment,
      division: divisionById.get(assignment.class_division_id) || null,
    }));
  };

  const getPendingRegistrations = async () =>
    requireRpcRecords(await invokeRpc('get_pending_registrations'), 'pending registrations');

  const reviewRegistration = async (requestId, decision, rejectionReason = '') => {
    const args = mapRegistrationReviewArgs(requestId, decision, rejectionReason);
    const ownerId = await getAuthenticatedUserId(client);
    return runSingleFlight(
      `review-registration:${ownerId}:${requestId}`,
      async () => requireRpcRecord(await invokeRpc('review_registration', args), 'registration review')
    );
  };

  const getDivisionStudents = async (divisionId) => {
    requireUuid(divisionId, 'Class division ID');
    return requireRpcRecords(await invokeRpc('get_division_students', {
      p_class_division_id: divisionId,
    }), 'division students').map((student) => {
      requireUuid(student.student_id, 'Student ID');
      requireUuid(student.enrollment_id, 'Enrollment ID');
      return student;
    });
  };

  const getOfferingStudents = async (offeringId) => {
    requireUuid(offeringId, 'Offering ID');
    return requireRpcRecords(await invokeRpc('get_offering_students', {
      p_offering_id: offeringId,
    }), 'offering students').map((student) => {
      requireUuid(student.student_id, 'Student ID');
      requireUuid(student.enrollment_id, 'Enrollment ID');
      return student;
    });
  };

  const getCurriculum = async (subjectId) => {
    requireUuid(subjectId, 'Subject ID');
    const units = await queryRows(
      client.from('curriculum_units')
        .select('id,subject_id,unit_number,title,description,estimated_hours,status')
        .eq('subject_id', subjectId)
        .eq('status', 'PUBLISHED')
        .order('unit_number', { ascending: true }),
      'Published curriculum units'
    );
    const unitIds = units.map((unit) => unit.id);
    const topics = unitIds.length
      ? await queryRows(
        client.from('curriculum_topics')
          .select('id,unit_id,topic_number,title,description,status')
          .in('unit_id', unitIds)
          .eq('status', 'PUBLISHED')
          .order('topic_number', { ascending: true }),
        'Published curriculum topics'
      )
      : [];
    const topicsByUnit = new Map();
    for (const topic of topics) {
      const current = topicsByUnit.get(topic.unit_id) || [];
      current.push(topic);
      topicsByUnit.set(topic.unit_id, current);
    }
    return units.map((unit) => ({ ...unit, topics: topicsByUnit.get(unit.id) || [] }));
  };

  const getStudyMaterials = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('study_materials')
        .select('id,subject_offering_id,title,description,material_type,content_text,external_url,storage_path,unit_id,topic_id,status,published_at,created_by,created_at')
        .in('subject_offering_id', ids)
        .order('created_at', { ascending: false }),
      'Study materials'
    );
  };

  const getAssignments = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('assignments')
        .select('id,subject_offering_id,title,description,instructions,assignment_type,maximum_marks,available_from,due_at,allow_late_submission,late_submission_until,allow_resubmission,maximum_attempts,attachment_path,status,published_at,created_by,created_at')
        .in('subject_offering_id', ids)
        .order('due_at', { ascending: true }),
      'Assignments'
    );
  };

  const getAssignmentSubmissions = async (assignmentId) => {
    requireUuid(assignmentId, 'Assignment ID');
    return requireRpcRecords(await invokeRpc('get_assignment_submissions', {
      p_assignment_id: assignmentId,
    }), 'assignment submissions');
  };

  const getSubmissionHistory = async (submissionId) => {
    requireUuid(submissionId, 'Submission ID');
    const [attempts, evaluations] = await Promise.all([
      queryRows(
        client.from('submission_attempts')
          .select('id,submission_id,attempt_number,submission_text,attachment_path,external_url,submitted_at,is_late')
          .eq('submission_id', submissionId)
          .order('attempt_number', { ascending: true }),
        'Submission attempts'
      ),
      queryRows(
        client.from('submission_evaluations')
          .select('id,submission_id,attempt_number,decision,evaluated_at,marks_awarded,feedback')
          .eq('submission_id', submissionId)
          .order('attempt_number', { ascending: true }),
        'Submission evaluations'
      ),
    ]);
    return { attempts, evaluations };
  };

  const evaluateAssignmentSubmission = async (submission, decision, marks = null, feedback = null) => {
    const submissionId = requireUuid(submission?.submission_id, 'Submission ID');
    const args = mapEvaluationArgs(submissionId, submission.attempt_count, decision, marks, feedback);
    const ownerId = await getAuthenticatedUserId(client);
    return runSingleFlight(
      `evaluate-assignment:${ownerId}:${submissionId}:${submission.attempt_count}`,
      async () => requireRpcRecord(
        await invokeRpc('evaluate_assignment_submission', args),
        'assignment evaluation'
      )
    );
  };

  const getAttendanceSessions = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('attendance_sessions')
        .select('id,subject_offering_id,session_date,start_time,end_time,topic,status,finalized_at,created_at,created_by')
        .in('subject_offering_id', ids)
        .order('session_date', { ascending: false }),
      'Attendance sessions'
    );
  };

  const getAttendanceRecords = async (sessionId) => {
    requireUuid(sessionId, 'Attendance session ID');
    return queryRows(
      client.from('attendance_records')
        .select('id,session_id,student_id,enrollment_id,status,marked_at,remarks')
        .eq('session_id', sessionId),
      'Attendance records'
    );
  };

  const getOfferingAttendance = async (offeringId) => {
    requireUuid(offeringId, 'Offering ID');
    return requireRpcRecords(await invokeRpc('get_offering_attendance', {
      p_offering_id: offeringId,
    }), 'offering attendance summary');
  };

  const createAttendanceSession = async (fields) => {
    requireUuid(fields?.offeringId, 'Offering ID');
    const date = fields.sessionDate;
    const parsedDate = typeof date === 'string' ? new Date(`${date}T00:00:00.000Z`) : null;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isFinite(parsedDate?.getTime())
      || parsedDate.toISOString().slice(0, 10) !== date) {
      throw new TypeError('Session date must be a valid calendar date.');
    }
    for (const [label, value] of [['Start time', fields.startTime], ['End time', fields.endTime]]) {
      if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
        throw new TypeError(`${label} is required and must be a valid time.`);
      }
    }
    if (fields.endTime <= fields.startTime) throw new TypeError('Session end time must be after its start time.');
    return requireRpcUuid(await invokeRpc('create_attendance_session', {
      p_offering_id: fields.offeringId,
      p_session_date: date,
      p_start_time: fields.startTime,
      p_end_time: fields.endTime,
      p_topic: fields.topic?.trim() || null,
    }), 'Attendance session');
  };

  const markAttendance = async (sessionId, roster, records) => {
    requireUuid(sessionId, 'Attendance session ID');
    const payload = mapAttendanceRecords(roster, records);
    if (!payload.length) throw new TypeError('Enter attendance for at least one student before saving.');
    return requireRpcRecord(await invokeRpc('mark_attendance', {
      p_session_id: sessionId,
      p_records: payload,
    }), 'attendance save');
  };

  const finalizeAttendance = async (sessionId) => {
    requireUuid(sessionId, 'Attendance session ID');
    return requireRpcUuid(await invokeRpc('finalize_attendance', { p_session_id: sessionId }), 'Finalized attendance session');
  };

  const correctAttendance = async (recordId, newStatus, reason) => {
    requireUuid(recordId, 'Attendance record ID');
    if (!['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(newStatus)) {
      throw new TypeError('Unsupported attendance status.');
    }
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 1000) {
      throw new TypeError('A correction reason is required and must not exceed 1,000 characters.');
    }
    return requireRpcUuid(await invokeRpc('correct_attendance', {
      p_record_id: recordId,
      p_new_status: newStatus,
      p_reason: reason.trim(),
    }), 'Attendance correction');
  };

  const getExaminations = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('examinations')
        .select('id,subject_offering_id,title,description,exam_type,exam_date,start_time,end_time,venue,maximum_marks,passing_marks,status,published_at,created_by,created_at')
        .in('subject_offering_id', ids)
        .order('exam_date', { ascending: true }),
      'Examinations'
    );
  };

  const getExaminationMarks = async (examinationId) => {
    requireUuid(examinationId, 'Examination ID');
    return requireRpcRecords(await invokeRpc('get_examination_marks', {
      p_examination_id: examinationId,
    }), 'examination marks');
  };

  const createExamination = async (fields) => requireRpcUuid(
    await invokeRpc('create_examination', mapCreateExaminationArgs(fields)),
    'Examination'
  );

  const enterExaminationMarks = async (examination, roster, records) => {
    const payload = mapExaminationMarks(examination, roster, records);
    if (!payload.length) throw new TypeError('Enter marks for at least one student before saving.');
    return requireRpcRecord(await invokeRpc('enter_examination_marks', {
      p_examination_id: requireUuid(examination.id, 'Examination ID'),
      p_records: payload,
    }), 'examination marks save');
  };

  const setExaminationStatus = async (examinationId, status) => requireRpcUuid(
    await invokeRpc('set_examination_status', mapExaminationStatusArgs(examinationId, status)),
    'Examination status update'
  );

  const getOnlineTests = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('online_tests')
        .select('id,subject_offering_id,title,description,instructions,duration_minutes,available_from,available_until,maximum_attempts,passing_percentage,shuffle_questions,status,results_released,published_at,created_by,created_at')
        .in('subject_offering_id', ids)
        .order('available_from', { ascending: false }),
      'Online tests'
    );
  };

  const getQuestionBank = async (offeringId) => {
    requireUuid(offeringId, 'Offering ID');
    return queryRows(
      client.from('question_bank')
        .select('id,subject_offering_id,question_type,question_text,difficulty,explanation,is_active,created_at,created_by')
        .eq('subject_offering_id', offeringId)
        .eq('is_active', true)
        .order('created_at', { ascending: false }),
      'Faculty question bank'
    );
  };

  const getTestQuestions = async (testId) => {
    requireUuid(testId, 'Test ID');
    const questions = await queryRows(
      client.from('test_questions')
        .select('id,test_id,question_id,question_number,maximum_marks,negative_marks')
        .eq('test_id', testId)
        .order('question_number', { ascending: true }),
      'Test questions'
    );
    const questionIds = [...new Set(questions.map((question) => question.question_id))];
    const bankQuestions = questionIds.length
      ? await queryRows(
        client.from('question_bank')
          .select('id,question_type,question_text,difficulty,explanation')
          .in('id', questionIds),
        'Test question details'
      )
      : [];
    const bankById = new Map(bankQuestions.map((question) => [question.id, question]));
    return questions.map((question) => ({ ...question, question: bankById.get(question.question_id) || null }));
  };

  const getOnlineTestResults = async (testId) => {
    requireUuid(testId, 'Test ID');
    return requireRpcRecords(await invokeRpc('get_online_test_results', {
      p_test_id: testId,
    }), 'online test results');
  };

  const getOwnedOnlineTest = async (testId) => {
    requireUuid(testId, 'Test ID');
    const ownerId = await getAuthenticatedUserId(client);
    const tests = await queryRows(
      client.from('online_tests')
        .select('id,created_by,results_released,status')
        .eq('id', testId),
      'Online test ownership'
    );
    const test = tests.find((row) => row.id === testId);
    if (!test || test.created_by !== ownerId) {
      throw new Error('Only the faculty member who created this test can manage its responses.');
    }
    return test;
  };

  const getTestAttemptResponses = async (testId) => {
    await getOwnedOnlineTest(testId);
    const attempts = await queryRows(
      client.from('test_attempts')
        .select('id,test_id,student_id,enrollment_id,attempt_number,status,started_at,expires_at,submitted_at,maximum_marks,marks_obtained,evaluated_at')
        .eq('test_id', testId)
        .order('attempt_number', { ascending: true }),
      'Test attempts'
    );
    if (!attempts.length) return [];
    const attemptIds = attempts.map((attempt) => requireUuid(attempt.id, 'Test attempt ID'));
    const questions = await queryRows(
      client.from('test_attempt_questions')
        .select('id,attempt_id,test_question_id,display_order,question_type,question_text,options,maximum_marks,negative_marks')
        .in('attempt_id', attemptIds)
        .order('display_order', { ascending: true }),
      'Test attempt questions'
    );
    const questionIds = questions.map((question) => requireUuid(question.id, 'Attempt question ID'));
    const answers = questionIds.length
      ? await queryRows(
        client.from('test_answers')
          .select('id,attempt_question_id,selected_option_ids,descriptive_answer,marks_awarded,feedback,answered_at,evaluated_at,evaluated_by')
          .in('attempt_question_id', questionIds),
        'Test answers'
      )
      : [];
    const answerByQuestionId = new Map(answers.map((answer) => [answer.attempt_question_id, answer]));
    const questionsByAttemptId = new Map();
    for (const question of questions) {
      const current = questionsByAttemptId.get(question.attempt_id) || [];
      current.push({ ...question, answer: answerByQuestionId.get(question.id) || null });
      questionsByAttemptId.set(question.attempt_id, current);
    }
    return attempts.map((attempt) => ({
      ...attempt,
      questions: questionsByAttemptId.get(attempt.id) || [],
    }));
  };

  const getQuestionOptions = async (questionIds) => {
    const ids = [...new Set(requireRpcArray(questionIds, 'question IDs').map((id) => requireUuid(id, 'Question ID')))];
    if (!ids.length) return [];
    const ownerId = await getAuthenticatedUserId(client);
    const questions = await queryRows(
      client.from('question_bank')
        .select('id,created_by')
        .in('id', ids),
      'Owned question bank records'
    );
    if (questions.length !== ids.length || questions.some((question) => question.created_by !== ownerId)) {
      throw new Error('Question options are available only for your own question-bank entries.');
    }
    return queryRows(
      client.from('question_options')
        .select('id,question_id,option_number,option_text,is_correct')
        .in('question_id', ids)
        .order('option_number', { ascending: true }),
      'Question options'
    );
  };

  const createOnlineTest = async (fields) => requireRpcUuid(
    await invokeRpc('create_online_test', mapCreateOnlineTestArgs(fields)),
    'Online test'
  );

  const createTestQuestion = async (fields) => requireRpcUuid(
    await invokeRpc('create_test_question', mapCreateQuestionArgs(fields)),
    'Question'
  );

  const addQuestionToTest = async (fields) => {
    await getOwnedOnlineTest(fields?.testId);
    return requireRpcUuid(
      await invokeRpc('add_question_to_test', mapAddQuestionArgs(fields)),
      'Test question'
    );
  };

  const publishOnlineTest = async (testId) => {
    await getOwnedOnlineTest(testId);
    return requireRpcUuid(await invokeRpc('publish_online_test', { p_test_id: testId }), 'Published test');
  };

  const closeOnlineTest = async (testId) => {
    await getOwnedOnlineTest(testId);
    return requireRpcRecord(await invokeRpc('close_online_test', { p_test_id: testId }), 'Closed test');
  };

  const releaseTestResults = async (testId) => {
    await getOwnedOnlineTest(testId);
    return requireRpcUuid(await invokeRpc('release_test_results', { p_test_id: testId }), 'Released test results');
  };

  const evaluateDescriptiveAnswer = async (testId, attemptQuestionId, marks, feedback = null) => {
    const test = await getOwnedOnlineTest(testId);
    if (test.results_released) throw new Error('Test results have already been released.');
    requireUuid(attemptQuestionId, 'Attempt question ID');
    const questions = await queryRows(
      client.from('test_attempt_questions')
        .select('id,attempt_id,question_type,maximum_marks')
        .eq('id', attemptQuestionId),
      'Descriptive attempt question'
    );
    const question = questions[0];
    if (!question || question.question_type !== 'DESCRIPTIVE') {
      throw new Error('Only an authorized descriptive answer can be evaluated.');
    }
    const attempts = await queryRows(
      client.from('test_attempts')
        .select('id,test_id,status')
        .eq('id', question.attempt_id)
        .eq('test_id', testId),
      'Descriptive answer attempt'
    );
    if (!attempts.length || !['PENDING_EVALUATION', 'EVALUATED'].includes(attempts[0].status)) {
      throw new Error('This descriptive answer is not available for evaluation.');
    }
    const args = mapDescriptiveAnswerArgs(question, marks, feedback);
    const ownerId = await getAuthenticatedUserId(client);
    return runSingleFlight(
      `evaluate-descriptive-answer:${ownerId}:${attemptQuestionId}`,
      async () => requireRpcUuid(
        await invokeRpc('evaluate_descriptive_answer', args),
        'Descriptive answer evaluation'
      )
    );
  };

  const getDashboard = async (requestedTermId = null) => {
    if (requestedTermId !== null) requireUuid(requestedTermId, 'Academic term ID');
    const terms = await getAcademicTerms();
    const term = terms.find((item) => item.id === requestedTermId)
      || terms.find((item) => item.status === 'ACTIVE')
      || terms.find((item) => item.status === 'SELECTION_OPEN')
      || null;
    const termId = requestedTermId || term?.id || null;
    const [allocations, selections, classTeacherAssignments, pendingRegistrations] = await Promise.all([
      getMyFacultyAllocations(termId),
      getMyFacultySelections(termId),
      getClassTeacherAssignments(),
      getPendingRegistrations(),
    ]);
    const assignedDivisionIds = new Set(
      classTeacherAssignments.map((assignment) => assignment.class_division_id)
    );
    const classTeacherRegistrations = pendingRegistrations.filter(
      (registration) => canReviewRegistrationForDivision(registration, assignedDivisionIds)
    );
    const offeringIds = [...new Set(allocations.map((allocation) => allocation.offering_id))];
    const [assignments, attendanceSessions, examinations, onlineTests] = await Promise.all([
      getAssignments(offeringIds),
      getAttendanceSessions(offeringIds),
      getExaminations(offeringIds),
      getOnlineTests(offeringIds),
    ]);
    const facultyId = await getAuthenticatedUserId(client);
    const ownedAssignments = assignments.filter((assignment) => assignment.created_by === facultyId);
    const assignmentSubmissions = await Promise.all(ownedAssignments.map(async (assignment) => ({
      assignment,
      submissions: await getAssignmentSubmissions(assignment.id),
    })));
    const now = new Date();
    const calendarUntil = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const [announcements, calendar] = await Promise.all([
      invokeRpc('get_my_announcements', { p_limit: 10, p_offset: 0 })
        .then((value) => requireRpcRecords(value, 'announcements')),
      invokeRpc('get_my_calendar', {
        p_from: now.toISOString(),
        p_until: calendarUntil.toISOString(),
      }).then((value) => requireRpcRecords(value, 'calendar events')),
    ]);
    return {
      term,
      terms,
      allocations,
      selections,
      classTeacherAssignments,
      pendingRegistrations: classTeacherRegistrations,
      assignments,
      assignmentSubmissions,
      attendanceSessions,
      examinations,
      onlineTests,
      announcements,
      calendar,
    };
  };

  const createStudyMaterial = async (fields) => {
    const ownerId = await getAuthenticatedUserId(client);
    const keyData = { ...fields, file: undefined };
    const key = `create-material:${ownerId}:${JSON.stringify(keyData)}`;
    return runSingleFlight(key, async () => {
      let storagePath = null;
      if (fields.file) {
        storagePath = await uploadFacultyFile('study-materials', fields.offeringId, fields.file);
      }
      const args = mapCreateMaterialArgs({ ...fields, storagePath });
      try {
        return requireRpcUuid(await invokeRpc('create_study_material', args), 'Study material');
      } catch (error) {
        if (storagePath && fields.file) throw new FacultyUploadMutationError(storagePath, 'study material creation', error);
        throw error;
      }
    });
  };

  const setStudyMaterialStatus = async (materialId, status) => {
    requireUuid(materialId, 'Study material ID');
    if (!['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(status)) throw new TypeError('Unsupported study material status.');
    return requireRpcUuid(await invokeRpc('set_study_material_status', {
      p_material_id: materialId,
      p_status: status,
    }), 'Study material status update');
  };

  const createAssignment = async (fields) => {
    const ownerId = await getAuthenticatedUserId(client);
    const keyData = { ...fields, file: undefined, attachmentPath: undefined };
    const key = `create-assignment:${ownerId}:${JSON.stringify(keyData)}`;
    return runSingleFlight(key, async () => {
      let attachmentPath = null;
      if (fields.file) {
        attachmentPath = await uploadFacultyFile('assignment-attachments', fields.offeringId, fields.file);
      }
      const args = mapCreateAssignmentArgs({ ...fields, attachmentPath });
      try {
        return requireRpcUuid(await invokeRpc('create_assignment', args), 'Assignment');
      } catch (error) {
        if (attachmentPath && fields.file) throw new FacultyUploadMutationError(attachmentPath, 'assignment creation', error);
        throw error;
      }
    });
  };

  const setAssignmentStatus = async (assignmentId, status) => requireRpcUuid(
    await invokeRpc('set_assignment_status', mapAssignmentStatusArgs(assignmentId, status)),
    'Assignment status update'
  );

  return {
    getAcademicTerms,
    getDepartments,
    getAvailableOfferings,
    getMyFacultySelections,
    submitFacultySelection,
    cancelFacultySelection,
    getMyFacultyAllocations,
    getMyFacultyAllocationHistory,
    getClassTeacherAssignments,
    getPendingRegistrations,
    reviewRegistration,
    getDivisionStudents,
    getOfferingStudents,
    getCurriculum,
    getStudyMaterials,
    createSignedUrl: sharedApi.createSignedUrl,
    createStudyMaterial,
    setStudyMaterialStatus,
    getAssignments,
    getAssignmentSubmissions,
    getSubmissionHistory,
    createAssignment,
    setAssignmentStatus,
    evaluateAssignmentSubmission,
    getAttendanceSessions,
    getAttendanceRecords,
    getOfferingAttendance,
    createAttendanceSession,
    markAttendance,
    finalizeAttendance,
    correctAttendance,
    getExaminations,
    getExaminationMarks,
    createExamination,
    enterExaminationMarks,
    setExaminationStatus,
    getOnlineTests,
    getQuestionBank,
    getTestQuestions,
    getTestAttemptResponses,
    getOnlineTestResults,
    getQuestionOptions,
    getDashboard,
    createOnlineTest,
    createTestQuestion,
    addQuestionToTest,
    publishOnlineTest,
    closeOnlineTest,
    releaseTestResults,
    evaluateDescriptiveAnswer,
  };
}

let facultyApi;

export function getFacultyApi() {
  if (!facultyApi) facultyApi = createFacultyApi(getSupabaseClient());
  return facultyApi;
}
