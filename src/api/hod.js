import { createRpcInvoker, getSupabaseClient } from '../lib/supabase.js';
import {
  createSingleFlight,
  requireRpcArray,
  requireRpcRecord,
  requireRpcRecords,
  requireUuid,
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

function requireDecision(decision) {
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    throw new TypeError('Decision must be APPROVED or REJECTED.');
  }
  return decision;
}

function requireText(value, label, minLength, maxLength) {
  if (typeof value !== 'string') throw new TypeError(`${label} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new TypeError(`${label} must be between ${minLength} and ${maxLength} characters.`);
  }
  return trimmed;
}

function requireAllocationResponse(value, requestId, operation, allowedStatuses) {
  const result = requireRpcRecord(value, operation);
  if ((requestId !== undefined && result.request_id !== requestId) || !allowedStatuses.includes(result.status)
    || typeof result.allocation_created !== 'boolean') {
    throw new Error(`Unexpected ${operation} response from Supabase.`);
  }
  if (result.status === 'APPROVED') {
    if (!result.allocation_created) throw new Error(`Unexpected ${operation} allocation status.`);
    requireUuid(result.allocation_id, `${operation} allocation ID`);
  } else if (result.allocation_created) {
    throw new Error(`Unexpected ${operation} allocation status.`);
  }
  if (result.status === 'PENDING') {
    if (!Number.isInteger(result.required_approvals) || !Number.isInteger(result.received_approvals)
      || result.required_approvals < 1 || result.received_approvals < 0
      || result.received_approvals >= result.required_approvals) {
      throw new Error(`Unexpected ${operation} approval counts.`);
    }
  }
  return result;
}

export function createHodApi(client, invokeRpc = createRpcInvoker(client)) {
  const runSingleFlight = createSingleFlight();

  const getAcademicCatalogue = async (departmentId) => {
    requireUuid(departmentId, 'Department ID');
    const [programs, terms, years, divisions] = await Promise.all([
      queryRows(
        client.from('programs')
          .select('id,department_id,name,code,degree_type,duration_years,total_semesters,allows_dsy,is_active')
          .eq('department_id', departmentId)
          .eq('is_active', true)
          .order('name', { ascending: true }),
        'Department programs'
      ),
      queryRows(
        client.from('academic_terms')
          .select('id,name,status,academic_year_id,start_date,end_date,term_type')
          .order('start_date', { ascending: false }),
        'Academic terms'
      ),
      queryRows(
        client.from('academic_years')
          .select('id,name,is_active,start_date,end_date')
          .order('start_date', { ascending: false }),
        'Academic years'
      ),
      queryRows(
        client.from('class_divisions')
          .select('id,program_semester_id,academic_term_id,division_code,display_name,capacity,is_active')
          .order('display_name', { ascending: true }),
        'Department class divisions'
      ),
    ]);

    const programIds = programs.map((program) => program.id);
    const semesters = programIds.length
      ? await queryRows(
        client.from('program_semesters')
          .select('id,program_id,semester_number,semester_type,year_number')
          .in('program_id', programIds)
          .order('semester_number', { ascending: true }),
        'Department program semesters'
      )
      : [];
    const visibleSemesterIds = new Set(semesters.map((semester) => semester.id));
    const visibleDivisions = divisions.filter((division) => visibleSemesterIds.has(division.program_semester_id));
    const yearById = new Map(years.map((year) => [year.id, year]));
    const semestersById = new Map(semesters.map((semester) => [semester.id, semester]));
    const programsById = new Map(programs.map((program) => [program.id, program]));

    return {
      programs,
      semesters,
      terms: terms.map((term) => ({ ...term, academic_year: yearById.get(term.academic_year_id) || null })),
      divisions: visibleDivisions.map((division) => ({
        ...division,
        semester: semestersById.get(division.program_semester_id) || null,
        program: programsById.get(semestersById.get(division.program_semester_id)?.program_id) || null,
        term: terms.find((term) => term.id === division.academic_term_id) || null,
      })),
    };
  };

  const getDepartmentFaculty = async () =>
    requireRpcRecords(await invokeRpc('get_department_faculty'), 'department faculty');

  const getPendingRegistrations = async (departmentId) => {
    requireUuid(departmentId, 'Department ID');
    const requests = requireRpcRecords(await invokeRpc('get_pending_registrations'), 'pending registrations');
    return requests.filter((request) => request.department_id === departmentId);
  };

  const reviewRegistration = async (requestId, decision, rejectionReason = '') => {
    requireUuid(requestId, 'Registration request ID');
    requireDecision(decision);
    const reason = typeof rejectionReason === 'string' ? rejectionReason.trim() : '';
    if (decision === 'REJECTED' && !reason) throw new TypeError('A rejection reason is required.');
    if (reason.length > 1000) throw new TypeError('The rejection reason must be 1,000 characters or fewer.');
    return runSingleFlight(`hod-registration:${requestId}`, () => invokeRpc('review_registration', {
      p_request_id: requestId,
      p_decision: decision,
      p_rejection_reason: decision === 'REJECTED' ? reason : null,
    }));
  };

  const getDepartmentSubjects = async () =>
    requireRpcRecords(await invokeRpc('get_department_subjects'), 'department subjects').map((subject) => ({
      ...subject,
      components: requireRpcRecords(subject.components, 'department subject components'),
    }));

  const getDepartmentOfferings = async (termId) => {
    requireUuid(termId, 'Academic term ID');
    return requireRpcRecords(await invokeRpc('get_department_offerings', {
      p_academic_term_id: termId,
    }), 'department offerings');
  };

  const getDepartmentSelectionRequests = async (termId, status = 'PENDING') => {
    requireUuid(termId, 'Academic term ID');
    if (status !== null && !['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(status)) {
      throw new TypeError('Selection request status is invalid.');
    }
    return requireRpcRecords(await invokeRpc('get_department_selection_requests', {
      p_academic_term_id: termId,
      p_status: status,
    }), 'faculty selection requests');
  };

  const getDepartmentFacultyAllocations = async (termId) => {
    requireUuid(termId, 'Academic term ID');
    return requireRpcRecords(await invokeRpc('get_department_faculty_allocations', {
      p_academic_term_id: termId,
    }), 'department faculty allocations');
  };

  const getExceptionalAllocations = async (termId) => {
    requireUuid(termId, 'Academic term ID');
    return requireRpcRecords(await invokeRpc('get_exceptional_allocations', {
      p_academic_term_id: termId,
    }), 'exceptional allocations');
  };

  const getClassTeacherAssignments = async (divisionIds) => {
    const ids = [...new Set(requireRpcArray(divisionIds, 'class division IDs')
      .map((id) => requireUuid(id, 'Class division ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('class_teacher_assignments')
        .select('id,class_division_id,faculty_id,assigned_at,is_active')
        .in('class_division_id', ids)
        .eq('is_active', true)
        .order('assigned_at', { ascending: false }),
      'Class teacher assignments'
    );
  };

  const reviewFacultySelection = async (requestId, decision, reviewNote = '') => {
    requireUuid(requestId, 'Faculty selection request ID');
    requireDecision(decision);
    const note = typeof reviewNote === 'string' ? reviewNote.trim() : '';
    if (note.length > 1000) throw new TypeError('The review note must be 1,000 characters or fewer.');
    if (decision === 'REJECTED' && !note) throw new TypeError('A rejection reason is required.');
    return runSingleFlight(`hod-selection:${requestId}`, async () => requireAllocationResponse(
      await invokeRpc('review_faculty_selection', {
        p_request_id: requestId,
        p_decision: decision,
        p_review_note: note || null,
      }),
      requestId,
      'faculty selection review',
      ['PENDING', 'APPROVED', 'REJECTED']
    ));
  };

  const reviewExceptionalAllocation = async (requestId, decision, reviewNote = '') => {
    requireUuid(requestId, 'Exceptional allocation request ID');
    requireDecision(decision);
    const note = typeof reviewNote === 'string' ? reviewNote.trim() : '';
    if (note.length > 1000) throw new TypeError('The review note must be 1,000 characters or fewer.');
    if (decision === 'REJECTED' && !note) throw new TypeError('A rejection reason is required.');
    return runSingleFlight(`hod-exceptional:${requestId}`, async () => requireAllocationResponse(
      await invokeRpc('review_exceptional_allocation', {
        p_request_id: requestId,
        p_decision: decision,
        p_review_note: note || null,
      }),
      requestId,
      'exceptional allocation review',
      ['APPROVED', 'REJECTED']
    ));
  };

  const requestExceptionalAllocation = async (facultyId, offeringId, reason, replacesAllocationId = null) => {
    requireUuid(facultyId, 'Faculty ID');
    requireUuid(offeringId, 'Subject offering ID');
    const trimmedReason = requireText(reason, 'Exceptional allocation reason', 1, 1000);
    if (replacesAllocationId !== null) requireUuid(replacesAllocationId, 'Replacement allocation ID');
    const key = `hod-exceptional-request:${facultyId}:${offeringId}:${replacesAllocationId || ''}`;
    return runSingleFlight(key, async () => {
      const response = requireAllocationResponse(
        await invokeRpc('request_exceptional_allocation', {
          p_faculty_id: facultyId,
          p_subject_offering_id: offeringId,
          p_reason: trimmedReason,
          p_replaces_allocation_id: replacesAllocationId,
        }),
        undefined,
        'exceptional allocation request',
        ['PENDING', 'APPROVED']
      );
      if (response.request_id == null || response.is_exceptional !== true) {
        throw new Error('Unexpected exceptional allocation request response from Supabase.');
      }
      requireUuid(response.request_id, 'Exceptional allocation request ID');
      return response;
    });
  };

  const revokeFacultyAllocation = async (allocationId, reason) => {
    requireUuid(allocationId, 'Faculty allocation ID');
    const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
    if (!trimmedReason) throw new TypeError('A revocation reason is required.');
    if (trimmedReason.length > 1000) throw new TypeError('The revocation reason must be 1,000 characters or fewer.');
    return runSingleFlight(`hod-revoke-allocation:${allocationId}`, () => invokeRpc('revoke_faculty_allocation', {
      p_allocation_id: allocationId,
      p_reason: trimmedReason,
    }));
  };

  const assignClassTeacher = async (divisionId, facultyId) => {
    requireUuid(divisionId, 'Class division ID');
    requireUuid(facultyId, 'Faculty ID');
    return runSingleFlight(`hod-class-teacher:${divisionId}`, () => invokeRpc('assign_class_teacher', {
      p_class_division_id: divisionId,
      p_faculty_id: facultyId,
    }));
  };

  const createClassDivision = async ({ programSemesterId, termId, divisionCode, displayName, capacity }) => {
    requireUuid(programSemesterId, 'Program semester ID');
    requireUuid(termId, 'Academic term ID');
    const code = requireText(divisionCode, 'Division code', 1, 20);
    const name = requireText(displayName, 'Division display name', 2, 100);
    const parsedCapacity = capacity === '' || capacity === undefined || capacity === null ? null : Number(capacity);
    if (parsedCapacity !== null && (!Number.isInteger(parsedCapacity) || parsedCapacity <= 0)) {
      throw new TypeError('Division capacity must be a positive whole number.');
    }
    return invokeRpc('create_class_division', {
      p_program_semester_id: programSemesterId,
      p_academic_term_id: termId,
      p_division_code: code,
      p_display_name: name,
      p_capacity: parsedCapacity,
    });
  };

  const createSubject = async ({ programSemesterId, subjectCode, subjectName, description, isElective }) => {
    requireUuid(programSemesterId, 'Program semester ID');
    const code = requireText(subjectCode, 'Subject code', 1, 50);
    const name = requireText(subjectName, 'Subject name', 2, 200);
    const details = typeof description === 'string' ? description.trim() : '';
    if (details.length > 5000) throw new TypeError('Subject description must be 5,000 characters or fewer.');
    return invokeRpc('create_subject', {
      p_program_semester_id: programSemesterId,
      p_subject_code: code,
      p_subject_name: name,
      p_description: details || null,
      p_is_elective: Boolean(isElective),
    });
  };

  const createSubjectComponent = async ({ subjectId, componentType, credits, weeklyHours }) => {
    requireUuid(subjectId, 'Subject ID');
    if (!['THEORY', 'PRACTICAL', 'TUTORIAL'].includes(componentType)) {
      throw new TypeError('Component type must be THEORY, PRACTICAL or TUTORIAL.');
    }
    const parsedCredits = credits === '' || credits === undefined ? 0 : Number(credits);
    const parsedWeeklyHours = weeklyHours === '' || weeklyHours === undefined || weeklyHours === null
      ? null
      : Number(weeklyHours);
    if (!Number.isFinite(parsedCredits) || parsedCredits < 0 || parsedCredits > 99.99) {
      throw new TypeError('Credits must be between 0 and 99.99.');
    }
    if (parsedWeeklyHours !== null && (!Number.isFinite(parsedWeeklyHours) || parsedWeeklyHours < 0 || parsedWeeklyHours > 99.99)) {
      throw new TypeError('Weekly hours must be between 0 and 99.99.');
    }
    return invokeRpc('create_subject_component', {
      p_subject_id: subjectId,
      p_component_type: componentType,
      p_credits: parsedCredits,
      p_weekly_hours: parsedWeeklyHours,
    });
  };

  const createSubjectOffering = async (componentId, divisionId) => {
    requireUuid(componentId, 'Subject component ID');
    requireUuid(divisionId, 'Class division ID');
    return invokeRpc('create_subject_offering', {
      p_subject_component_id: componentId,
      p_class_division_id: divisionId,
    });
  };

  const getDivisionStudents = async (divisionId) => {
    requireUuid(divisionId, 'Class division ID');
    return requireRpcRecords(await invokeRpc('get_division_students', {
      p_class_division_id: divisionId,
    }), 'division students');
  };

  const getDivisionElectiveAllocations = async (divisionId) => {
    requireUuid(divisionId, 'Class division ID');
    return requireRpcRecords(await invokeRpc('get_division_elective_allocations', {
      p_class_division_id: divisionId,
    }), 'division elective allocations');
  };

  const getOfferingStudents = async (offeringId) => {
    requireUuid(offeringId, 'Subject offering ID');
    return requireRpcRecords(await invokeRpc('get_offering_students', {
      p_offering_id: offeringId,
    }), 'offering students').map((student) => {
      requireUuid(student.enrollment_id, 'Enrollment ID');
      requireUuid(student.student_id, 'Student ID');
      if (!['ACTIVE', 'COMPLETED'].includes(student.status)) {
        throw new Error('Unexpected enrollment status in the offering roster.');
      }
      return student;
    });
  };

  const assignStudentElective = async (enrollmentId, subjectId) => {
    requireUuid(enrollmentId, 'Enrollment ID');
    requireUuid(subjectId, 'Subject ID');
    return requireUuid(await invokeRpc('assign_student_elective', {
      p_enrollment_id: enrollmentId,
      p_subject_id: subjectId,
    }), 'Elective allocation ID');
  };

  const bulkAssignStudentElective = async (enrollmentIds, subjectId) => {
    requireUuid(subjectId, 'Subject ID');
    if (!Array.isArray(enrollmentIds) || enrollmentIds.length === 0) {
      throw new TypeError('Select at least one enrollment for elective allocation.');
    }
    if (enrollmentIds.length > 500) throw new TypeError('Bulk elective allocation supports at most 500 enrollments.');
    const ids = enrollmentIds.map((id) => requireUuid(id, 'Enrollment ID'));
    if (new Set(ids).size !== ids.length) throw new TypeError('Enrollment IDs must be unique.');
    const result = requireRpcRecord(await invokeRpc('bulk_assign_student_elective', {
      p_enrollment_ids: ids,
      p_subject_id: subjectId,
    }), 'bulk elective allocation');
    if (result.success !== true || result.subject_id !== subjectId
      || !Number.isInteger(result.processed_students)
      || result.processed_students < 0 || result.processed_students > ids.length) {
      throw new Error('Unexpected bulk elective allocation response from Supabase.');
    }
    return result;
  };

  const promoteStudent = async (studentId, targetDivisionId, newRollNumber = null) => {
    requireUuid(studentId, 'Student ID');
    requireUuid(targetDivisionId, 'Target class division ID');
    const rollNumber = newRollNumber == null || newRollNumber === ''
      ? null
      : requireText(newRollNumber, 'New roll number', 1, 100);
    const result = requireRpcRecord(await invokeRpc('promote_student', {
      p_student_id: studentId,
      p_target_division_id: targetDivisionId,
      p_new_roll_number: rollNumber,
    }), 'student promotion');
    if (result.student_id !== studentId || result.status !== 'PROMOTED') {
      throw new Error('Unexpected student promotion response from Supabase.');
    }
    requireUuid(result.previous_enrollment_id, 'Previous enrollment ID');
    requireUuid(result.new_enrollment_id, 'New enrollment ID');
    return result;
  };

  const bulkPromoteStudents = async (sourceDivisionId, targetDivisionId) => {
    requireUuid(sourceDivisionId, 'Source class division ID');
    requireUuid(targetDivisionId, 'Target class division ID');
    const result = requireRpcRecord(await invokeRpc('bulk_promote_students', {
      p_source_division_id: sourceDivisionId,
      p_target_division_id: targetDivisionId,
    }), 'bulk student promotion');
    if (result.source_division_id !== sourceDivisionId || result.target_division_id !== targetDivisionId
      || !Number.isInteger(result.promoted_count) || result.promoted_count < 1
      || !Array.isArray(result.students) || result.students.length !== result.promoted_count) {
      throw new Error('Unexpected bulk student promotion response from Supabase.');
    }
    result.students.forEach((student) => {
      if (!student || student.status !== 'PROMOTED') throw new Error('Unexpected bulk promotion student response from Supabase.');
      requireUuid(student.student_id, 'Promoted student ID');
      requireUuid(student.previous_enrollment_id, 'Previous enrollment ID');
      requireUuid(student.new_enrollment_id, 'New enrollment ID');
    });
    return result;
  };

  const getCurriculum = async (subjectId) => {
    requireUuid(subjectId, 'Subject ID');
    const units = await queryRows(
      client.from('curriculum_units')
        .select('id,subject_id,unit_number,title,description,estimated_hours,status')
        .eq('subject_id', subjectId)
        .order('unit_number', { ascending: true }),
      'Subject curriculum units'
    );
    const unitIds = units.map((unit) => unit.id);
    const topics = unitIds.length
      ? await queryRows(
        client.from('curriculum_topics')
          .select('id,unit_id,topic_number,title,description,status')
          .in('unit_id', unitIds)
          .order('topic_number', { ascending: true }),
        'Subject curriculum topics'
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

  const createCurriculumUnit = async ({ subjectId, unitNumber, title, description, estimatedHours }) => {
    requireUuid(subjectId, 'Subject ID');
    return invokeRpc('create_curriculum_unit', {
      p_subject_id: subjectId,
      p_unit_number: Number(unitNumber),
      p_title: title,
      p_description: description || null,
      p_estimated_hours: estimatedHours === '' || estimatedHours === undefined || estimatedHours === null ? null : Number(estimatedHours),
    });
  };

  const createCurriculumTopic = async ({ unitId, topicNumber, title, description }) => {
    requireUuid(unitId, 'Curriculum unit ID');
    return invokeRpc('create_curriculum_topic', {
      p_unit_id: unitId,
      p_topic_number: Number(topicNumber),
      p_title: title,
      p_description: description || null,
    });
  };

  const publishCurriculumUnit = async (unitId) => {
    requireUuid(unitId, 'Curriculum unit ID');
    return invokeRpc('publish_curriculum_unit', { p_unit_id: unitId });
  };

  const getOfferingAttendance = async (offeringId) => {
    requireUuid(offeringId, 'Subject offering ID');
    return requireRpcRecords(await invokeRpc('get_offering_attendance', {
      p_offering_id: offeringId,
    }), 'offering attendance');
  };

  const getOfferingAssignments = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('assignments')
        .select('id,subject_offering_id,title,assignment_type,status,due_at,maximum_marks')
        .in('subject_offering_id', ids)
        .order('due_at', { ascending: true }),
      'Department assignments'
    );
  };

  const getAssignmentSubmissions = async (assignmentId) => {
    requireUuid(assignmentId, 'Assignment ID');
    return requireRpcRecords(await invokeRpc('get_assignment_submissions', {
      p_assignment_id: assignmentId,
    }), 'assignment submissions');
  };

  const getOfferingTests = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('online_tests')
        .select('id,subject_offering_id,title,status,available_from,available_until,results_released')
        .in('subject_offering_id', ids)
        .order('available_from', { ascending: false }),
      'Department online tests'
    );
  };

  const getOnlineTestResults = async (testId) => {
    requireUuid(testId, 'Online test ID');
    return requireRpcRecords(await invokeRpc('get_online_test_results', {
      p_test_id: testId,
    }), 'online test results');
  };

  const getOfferingExaminations = async (offeringIds) => {
    const ids = [...new Set(requireRpcArray(offeringIds, 'offering IDs').map((id) => requireUuid(id, 'Offering ID')))];
    if (!ids.length) return [];
    return queryRows(
      client.from('examinations')
        .select('id,subject_offering_id,title,exam_type,exam_date,status,maximum_marks,published_at')
        .in('subject_offering_id', ids)
        .order('exam_date', { ascending: false }),
      'Department examinations'
    );
  };

  const getExaminationMarks = async (examinationId) => {
    requireUuid(examinationId, 'Examination ID');
    return requireRpcRecords(await invokeRpc('get_examination_marks', {
      p_examination_id: examinationId,
    }), 'examination marks');
  };

  const getAnnouncements = async () =>
    requireRpcRecords(await invokeRpc('get_my_announcements', { p_limit: 5, p_offset: 0 }), 'announcements');

  const getCalendar = async (from, until) => requireRpcRecords(
    await invokeRpc('get_my_calendar', { p_from: from, p_until: until }),
    'calendar events'
  );

  return {
    getAcademicCatalogue,
    getDepartmentFaculty,
    getPendingRegistrations,
    reviewRegistration,
    getDepartmentSubjects,
    getDepartmentOfferings,
    getDepartmentSelectionRequests,
    getDepartmentFacultyAllocations,
    getExceptionalAllocations,
    requestExceptionalAllocation,
    getClassTeacherAssignments,
    reviewFacultySelection,
    reviewExceptionalAllocation,
    revokeFacultyAllocation,
    assignClassTeacher,
    createClassDivision,
    createSubject,
    createSubjectComponent,
    createSubjectOffering,
    getDivisionStudents,
    getDivisionElectiveAllocations,
    getOfferingStudents,
    assignStudentElective,
    bulkAssignStudentElective,
    promoteStudent,
    bulkPromoteStudents,
    getCurriculum,
    createCurriculumUnit,
    createCurriculumTopic,
    publishCurriculumUnit,
    getOfferingAttendance,
    getOfferingAssignments,
    getAssignmentSubmissions,
    getOfferingTests,
    getOnlineTestResults,
    getOfferingExaminations,
    getExaminationMarks,
    getAnnouncements,
    getCalendar,
  };
}

let hodApi;

export const getHodApi = () => {
  if (!hodApi) hodApi = createHodApi(getSupabaseClient());
  return hodApi;
};
