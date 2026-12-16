import { createRpcInvoker, getSupabaseClient } from '../lib/supabase.js';
import { createSharedApi } from './shared.js';
import {
  buildStudentSubmissionPath,
  createSingleFlight,
  filterPublishedRecords,
  filterEligibleStudentSubjects,
  getCurrentEnrollment,
  mapAssignmentSubmissionArgs,
  mapTestAnswerArgs,
  ONLINE_TEST_QUESTION_TYPES,
  requireRpcArray,
  requireRpcRecord,
  requireRpcRecords,
  requireUuid,
  validateSubmissionFile,
} from '../lib/studentCore.js';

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

function createUuid() {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('Secure file identifiers are unavailable in this browser.');
  }
  return globalThis.crypto.randomUUID();
}

async function getAuthenticatedUserId(client) {
  if (!client.auth?.getUser) throw new Error('Supabase authentication is unavailable.');
  const { data, error } = await client.auth.getUser();
  throwQueryError('Loading authenticated user', error);
  return requireUuid(data?.user?.id, 'Authenticated user ID');
}

function validateAssignmentResult(value) {
  const result = requireRpcRecord(value, 'assignment submission');
  requireUuid(result.submission_id, 'Submission ID');
  if (!Number.isInteger(result.attempt_number) || result.attempt_number < 1
    || typeof result.is_late !== 'boolean'
    || typeof result.submitted_at !== 'string'
    || !['SUBMITTED', 'RESUBMITTED'].includes(result.status)) {
    throw new Error('Supabase returned an invalid assignment submission response.');
  }
  return result;
}

function validateOnlineTests(value) {
  return requireRpcRecords(value, 'online tests').map((test) => {
    requireUuid(test.test_id, 'Online test ID');
    requireRpcArray(test.attempts, 'test attempts');
    if (typeof test.can_start !== 'boolean'
      || !Number.isInteger(test.attempts_used)
      || !Number.isInteger(test.maximum_attempts)) {
      throw new Error('Supabase returned an invalid online test record.');
    }
    return test;
  });
}

export class SubmissionAfterUploadError extends Error {
  constructor(storagePath, cause) {
    super('The file uploaded, but the assignment submission was not accepted. The uploaded file may remain in private storage.');
    this.name = 'SubmissionAfterUploadError';
    this.storagePath = storagePath;
    this.cause = cause;
  }
}

export function createStudentApi(client, invokeRpc = createRpcInvoker(client), uuidFactory = createUuid) {
  const runSingleFlight = createSingleFlight();
  const sharedApi = createSharedApi(client, invokeRpc);

  const getMyEnrollments = async () =>
    requireRpcRecords(await invokeRpc('get_my_enrollments'), 'enrollments').map((enrollment) => {
      requireUuid(enrollment.enrollment_id, 'Enrollment ID');
      requireUuid(enrollment.academic_term_id, 'Academic term ID');
      return enrollment;
    });

  const getMySubjects = async (academicTermId = null) => {
    if (academicTermId !== null) requireUuid(academicTermId, 'Academic term ID');
    return filterEligibleStudentSubjects(requireRpcRecords(
      await invokeRpc('get_my_subjects', { p_academic_term_id: academicTermId }),
      'subjects'
    ).map((subject) => {
      requireUuid(subject.offering_id, 'Subject offering ID');
      requireUuid(subject.subject_id, 'Subject ID');
      if (typeof subject.is_elective !== 'boolean' || typeof subject.can_participate !== 'boolean'
        || !Array.isArray(subject.faculty)) {
        throw new Error('Supabase returned an invalid subject record.');
      }
      return subject;
    }));
  };

  const getMyAssignments = async (academicTermId = null) => {
    if (academicTermId !== null) requireUuid(academicTermId, 'Academic term ID');
    return requireRpcRecords(
      await invokeRpc('get_my_assignments', { p_academic_term_id: academicTermId }),
      'assignments'
    ).map((assignment) => {
      requireUuid(assignment.assignment_id, 'Assignment ID');
      requireUuid(assignment.offering_id, 'Subject offering ID');
      if (typeof assignment.can_submit !== 'boolean' || !Number.isInteger(assignment.attempt_count)) {
        throw new Error('Supabase returned an invalid assignment record.');
      }
      return assignment;
    });
  };

  const getMyAttendance = async (academicTermId = null, knownEnrollments = null) => {
    if (academicTermId !== null) requireUuid(academicTermId, 'Academic term ID');
    const [summary, enrollments] = await Promise.all([
      invokeRpc('get_my_attendance', { p_academic_term_id: academicTermId })
        .then((value) => requireRpcArray(value, 'attendance summary')),
      knownEnrollments
        ? Promise.resolve(requireRpcArray(knownEnrollments, 'enrollments'))
        : getMyEnrollments(),
    ]);
    const enrolledIds = enrollments
      .filter((enrollment) => academicTermId === null || enrollment.academic_term_id === academicTermId)
      .map((enrollment) => enrollment.enrollment_id)
      .filter((id) => typeof id === 'string');
    if (!enrolledIds.length) return { summary, sessions: [] };

    const records = await queryRows(
      client.from('attendance_records')
        .select('id,enrollment_id,session_id,status,marked_at,remarks')
        .in('enrollment_id', enrolledIds),
      'Attendance records'
    );
    const sessionIds = [...new Set(records.map((record) => record.session_id).filter(Boolean))];
    if (!sessionIds.length) return { summary, sessions: [] };

    const finalizedSessions = await queryRows(
      client.from('attendance_sessions')
        .select('id,subject_offering_id,session_date,start_time,end_time,status,topic')
        .in('id', sessionIds)
        .eq('status', 'FINALIZED'),
      'Finalized attendance sessions'
    );
    const sessionById = new Map(finalizedSessions.map((session) => [session.id, session]));
    const visibleRecords = records.filter((record) => sessionById.has(record.session_id));
    const offeringIds = [...new Set(finalizedSessions.map((session) => session.subject_offering_id).filter(Boolean))];
    if (!offeringIds.length) return { summary, sessions: [] };

    const offerings = await queryRows(
      client.from('subject_offerings')
        .select('id,subject_component_id')
        .in('id', offeringIds),
      'Attendance subject offerings'
    );
    const componentIds = [...new Set(offerings.map((offering) => offering.subject_component_id).filter(Boolean))];
    if (!componentIds.length) return { summary, sessions: [] };

    const components = await queryRows(
      client.from('subject_components')
        .select('id,subject_id,component_type')
        .in('id', componentIds),
      'Attendance subject components'
    );
    const subjectIds = [...new Set(components.map((component) => component.subject_id).filter(Boolean))];
    const subjects = subjectIds.length
      ? await queryRows(
        client.from('subjects')
          .select('id,subject_code,subject_name')
          .in('id', subjectIds),
        'Attendance subjects'
      )
      : [];
    const offeringById = new Map(offerings.map((offering) => [offering.id, offering]));
    const componentById = new Map(components.map((component) => [component.id, component]));
    const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));

    return {
      summary,
      sessions: visibleRecords.map((record) => {
        const session = sessionById.get(record.session_id);
        const offering = offeringById.get(session.subject_offering_id);
        const component = offering && componentById.get(offering.subject_component_id);
        const subject = component && subjectById.get(component.subject_id);
        return {
          ...record,
          session_date: session.session_date,
          start_time: session.start_time,
          end_time: session.end_time,
          topic: session.topic,
          offering_id: session.subject_offering_id,
          component_type: component?.component_type || null,
          subject_code: subject?.subject_code || null,
          subject_name: subject?.subject_name || null,
          session_status: session.status,
        };
      }),
    };
  };

  const getMyExamResults = async (academicTermId = null) => {
    if (academicTermId !== null) requireUuid(academicTermId, 'Academic term ID');
    return requireRpcRecords(
      await invokeRpc('get_my_exam_results', { p_academic_term_id: academicTermId }),
      'examination results'
    ).map((result) => {
      requireUuid(result.examination_id, 'Examination ID');
      return result;
    });
  };

  const getUpcomingExaminations = async (academicTermId = null, knownSubjects = null) => {
    if (academicTermId !== null) requireUuid(academicTermId, 'Academic term ID');
    const subjects = knownSubjects
      ? requireRpcArray(knownSubjects, 'subjects')
      : await getMySubjects(academicTermId);
    const offeringIds = [...new Set(subjects.map((subject) => subject.offering_id).filter(Boolean))];
    if (!offeringIds.length) return [];
    const exams = filterPublishedRecords(await queryRows(
      client.from('examinations')
        .select('id,subject_offering_id,title,exam_type,exam_date,start_time,end_time,venue,maximum_marks,passing_marks,status,published_at')
        .in('subject_offering_id', offeringIds)
        .eq('status', 'PUBLISHED')
        .gte('exam_date', new Date().toISOString().slice(0, 10))
        .order('exam_date', { ascending: true }),
      'Published examinations'
    ));
    const subjectByOffering = new Map(subjects.map((subject) => [subject.offering_id, subject]));
    return exams.map((exam) => ({
      ...exam,
      subject: subjectByOffering.get(exam.subject_offering_id) || null,
    }));
  };

  const getMyOnlineTests = async (academicTermId = null) => {
    if (academicTermId !== null) requireUuid(academicTermId, 'Academic term ID');
    return validateOnlineTests(
      await invokeRpc('get_my_online_tests', { p_academic_term_id: academicTermId }),
    );
  };

  const getMyAnnouncements = (limit = 50, offset = 0) =>
    sharedApi.getMyAnnouncements(limit, offset);

  const getMyNotifications = (unreadOnly = false, limit = 50, offset = 0) =>
    sharedApi.getMyNotifications(unreadOnly, limit, offset);

  const getMyCalendar = (from, until) =>
    sharedApi.getMyCalendar(from, until);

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

  const getStudyMaterials = async (offerings) => {
    const offeringIds = [...new Set(requireRpcArray(offerings, 'subject offerings')
      .map((offering) => offering.offering_id)
      .filter((id) => typeof id === 'string'))];
    if (!offeringIds.length) return [];
    return queryRows(
      client.from('study_materials')
        .select('id,subject_offering_id,unit_id,topic_id,title,description,material_type,content_text,external_url,storage_path,published_at,status')
        .in('subject_offering_id', offeringIds)
        .eq('status', 'PUBLISHED')
        .order('published_at', { ascending: false }),
      'Published study materials'
    );
  };

  const uploadAssignmentFile = async (assignment, file, ownerId) => {
    validateSubmissionFile(file);
    requireUuid(assignment?.offering_id, 'Subject offering ID');
    requireUuid(ownerId, 'Authenticated user ID');
    const path = buildStudentSubmissionPath(
      assignment.offering_id,
      ownerId,
      uuidFactory(),
      file.name
    );
    const { data, error } = await client.storage.from('student-submissions').upload(path, file, {
      upsert: false,
      contentType: file.type,
    });
    throwQueryError('Uploading assignment file', error);
    if (data?.path !== path) {
      throw new Error('Supabase returned an unexpected uploaded file path.');
    }
    return data.path;
  };

  const submitAssignment = async (assignment, submission) => {
    requireUuid(assignment?.assignment_id, 'Assignment ID');
    if (!assignment.can_submit) {
      throw new Error('The assignment is not currently accepting submissions.');
    }
    const ownerId = await getAuthenticatedUserId(client);
    return runSingleFlight(`assignment:${ownerId}:${assignment.assignment_id}`, async () => {
      let attachmentPath = null;
      if (submission?.file) attachmentPath = await uploadAssignmentFile(assignment, submission.file, ownerId);
      const args = mapAssignmentSubmissionArgs(assignment, {
        submissionText: submission?.submissionText,
        attachmentPath,
        externalUrl: submission?.externalUrl,
      });
      try {
        return validateAssignmentResult(await invokeRpc('submit_assignment', args));
      } catch (error) {
        if (attachmentPath) throw new SubmissionAfterUploadError(attachmentPath, error);
        throw error;
      }
    });
  };

  const startOnlineTest = async (testId) => {
    requireUuid(testId, 'Online test ID');
    const ownerId = await getAuthenticatedUserId(client);
    return runSingleFlight(`start-test:${ownerId}:${testId}`, async () =>
      requireRpcRecord(await invokeRpc('start_online_test', { p_test_id: testId }), 'test start')
    );
  };

  const getTestAttempt = async (attemptId) => {
    requireUuid(attemptId, 'Test attempt ID');
    const attempt = requireRpcRecord(
      await invokeRpc('get_test_attempt', { p_attempt_id: attemptId }),
      'test attempt'
    );
    requireRpcRecords(attempt.questions, 'test questions').forEach((question) => {
      requireUuid(question.attempt_question_id, 'Attempt question ID');
      if (!ONLINE_TEST_QUESTION_TYPES.includes(question.question_type) || !Array.isArray(question.options)) {
        throw new Error('Supabase returned an invalid test question.');
      }
    });
    return attempt;
  };

  const saveTestAnswer = async (question, answer) => {
    const args = mapTestAnswerArgs(question, answer);
    const result = requireRpcRecord(await invokeRpc('save_test_answer', args), 'test answer save');
    if (typeof result.saved !== 'boolean') {
      throw new Error('Supabase returned an invalid test answer save response.');
    }
    return result;
  };

  const submitOnlineTest = async (attemptId) => {
    requireUuid(attemptId, 'Test attempt ID');
    const ownerId = await getAuthenticatedUserId(client);
    return runSingleFlight(`submit-test:${ownerId}:${attemptId}`, async () =>
      requireRpcRecord(
        await invokeRpc('submit_online_test', { p_attempt_id: attemptId }),
        'test submission'
      )
    );
  };

  const getAssignmentHistory = async (submissionId) => {
    requireUuid(submissionId, 'Submission ID');
    const [attempts, evaluations] = await Promise.all([
      queryRows(
        client.from('submission_attempts')
          .select('id,submission_id,attempt_number,submission_text,attachment_path,external_url,submitted_at,is_late')
          .eq('submission_id', submissionId)
          .order('attempt_number', { ascending: true }),
        'Assignment submission attempts'
      ),
      queryRows(
        client.from('submission_evaluations')
          .select('id,submission_id,attempt_number,decision,evaluated_at,marks_awarded,feedback')
          .eq('submission_id', submissionId)
          .order('attempt_number', { ascending: true }),
        'Assignment evaluation history'
      ),
    ]);
    return { attempts, evaluations };
  };

  const getMyDashboard = async (knownEnrollments = null) => {
    const enrollments = knownEnrollments
      ? requireRpcArray(knownEnrollments, 'enrollments')
      : await getMyEnrollments();
    const currentEnrollment = getCurrentEnrollment(enrollments);
    const academicTermId = currentEnrollment?.academic_term_id || null;
    const now = new Date();
    const calendarUntil = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const subjects = await getMySubjects(academicTermId);
    const [assignments, attendance, results, examinations, tests, announcements, calendar] = await Promise.all([
      getMyAssignments(academicTermId),
      getMyAttendance(academicTermId, enrollments),
      getMyExamResults(academicTermId),
      getUpcomingExaminations(academicTermId, subjects),
      getMyOnlineTests(academicTermId),
      getMyAnnouncements(10, 0),
      getMyCalendar(now.toISOString(), calendarUntil.toISOString()),
    ]);
    return {
      enrollments,
      currentEnrollment,
      subjects,
      assignments,
      attendance,
      results,
      examinations,
      tests,
      announcements,
      calendar,
    };
  };

  return {
    getMyEnrollments,
    getMySubjects,
    getMyAssignments,
    getMyAttendance,
    getMyExamResults,
    getUpcomingExaminations,
    getMyOnlineTests,
    getMyAnnouncements,
    getMyNotifications,
    getMyCalendar,
    getCurriculum,
    getStudyMaterials,
    createSignedUrl: sharedApi.createSignedUrl,
    submitAssignment,
    startOnlineTest,
    getTestAttempt,
    saveTestAnswer,
    submitOnlineTest,
    getAssignmentHistory,
    getMyDashboard,
  };
}

let defaultStudentApi;

export function getStudentApi() {
  if (!defaultStudentApi) defaultStudentApi = createStudentApi(getSupabaseClient());
  return defaultStudentApi;
}
