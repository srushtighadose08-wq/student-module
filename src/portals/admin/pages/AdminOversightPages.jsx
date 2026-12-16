import React, { useMemo, useState } from 'react';
import { getAdminApi } from '../../../api/admin';
import { useAdminRequest } from '../useAdminRequest';
import { AdminEmpty, AdminError, AdminHeader, AdminLoading, AdminRecords } from './AdminPageStates';

function flattenTerms(years = []) {
  return years.flatMap((year) => (year.terms || []).map((term) => ({ ...term, academic_year: year })));
}

function getLookups(data) {
  const terms = flattenTerms(data.academicManagement || []);
  return {
    terms,
    termById: new Map(terms.map((term) => [term.academic_term_id, term])),
    semesterById: new Map((data.semesters || []).map((item) => [item.id, item])),
    programById: new Map((data.programs || []).map((item) => [item.id, item])),
    departmentById: new Map((data.departments || []).map((item) => [item.id, item])),
    divisionById: new Map((data.divisions || []).map((item) => [item.id, item])),
    subjectById: new Map((data.subjects || []).map((item) => [item.id, item])),
    componentById: new Map((data.components || []).map((item) => [item.id, item])),
    offeringById: new Map((data.offerings || []).map((item) => [item.id, item])),
  };
}

function createFilters() {
  return { yearId: 'ALL', termId: 'ALL', departmentId: 'ALL', programId: 'ALL', semesterId: 'ALL', divisionId: 'ALL' };
}

function matchesDivision(division, filters, lookups) {
  const term = lookups.termById.get(division.academic_term_id);
  const semester = lookups.semesterById.get(division.program_semester_id);
  const program = lookups.programById.get(semester?.program_id);
  return (filters.yearId === 'ALL' || term?.academic_year?.academic_year_id === filters.yearId)
    && (filters.termId === 'ALL' || division.academic_term_id === filters.termId)
    && (filters.departmentId === 'ALL' || program?.department_id === filters.departmentId)
    && (filters.programId === 'ALL' || semester?.program_id === filters.programId)
    && (filters.semesterId === 'ALL' || division.program_semester_id === filters.semesterId)
    && (filters.divisionId === 'ALL' || division.id === filters.divisionId);
}

function matchesProgramFilters(program, semesterId, filters) {
  return (filters.departmentId === 'ALL' || program?.department_id === filters.departmentId)
    && (filters.programId === 'ALL' || program?.id === filters.programId)
    && (filters.semesterId === 'ALL' || semesterId === filters.semesterId);
}

function AdminAcademicFilters({ data, filters, setFilters, showDivision = true }) {
  const terms = flattenTerms(data.academicManagement || []);
  const set = (key) => (event) => setFilters((current) => ({ ...current, [key]: event.target.value }));
  return (
    <section className="card" style={filterGrid}>
      <label>Academic year<select className="form-select" value={filters.yearId} onChange={set('yearId')}><option value="ALL">All years</option>{(data.academicManagement || []).map((year) => <option key={year.academic_year_id} value={year.academic_year_id}>{year.name}</option>)}</select></label>
      <label>Academic term<select className="form-select" value={filters.termId} onChange={set('termId')}><option value="ALL">All terms</option>{terms.map((term) => <option key={term.academic_term_id} value={term.academic_term_id}>{term.academic_year?.name} · {term.name}</option>)}</select></label>
      <label>Department<select className="form-select" value={filters.departmentId} onChange={set('departmentId')}><option value="ALL">All departments</option>{(data.departments || []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
      <label>Program<select className="form-select" value={filters.programId} onChange={set('programId')}><option value="ALL">All programs</option>{(data.programs || []).map((program) => <option key={program.id} value={program.id}>{program.code} · {program.name}</option>)}</select></label>
      <label>Semester<select className="form-select" value={filters.semesterId} onChange={set('semesterId')}><option value="ALL">All semesters</option>{(data.semesters || []).map((semester) => <option key={semester.id} value={semester.id}>Semester {semester.semester_number}</option>)}</select></label>
      {showDivision && <label>Division<select className="form-select" value={filters.divisionId} onChange={set('divisionId')}><option value="ALL">All divisions</option>{(data.divisions || []).map((division) => <option key={division.id} value={division.id}>{division.display_name} ({division.division_code})</option>)}</select></label>}
    </section>
  );
}

export function AdminAcademicOversightPage() {
  const { data, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getAcademicMonitoring(),
    'admin-academic-oversight'
  );
  const [filters, setFilters] = useState(createFilters);
  const lookups = useMemo(() => data ? getLookups(data) : null, [data]);

  if (loading && !data) return <AdminLoading label="Loading RLS-authorized academic oversight records..." />;
  if (error && !data) return <AdminError error={error} retry={retry} />;

  const visibleDivisions = (data.divisions || []).filter((item) => matchesDivision(item, filters, lookups));
  const visibleDivisionIds = new Set(visibleDivisions.map((item) => item.id));
  const visibleOfferings = (data.offerings || []).filter((offering) => {
    const division = lookups.divisionById.get(offering.class_division_id);
    return division && visibleDivisionIds.has(division.id);
  });
  const visibleOfferingIds = new Set(visibleOfferings.map((item) => item.id));
  const visibleAllocations = (data.allocations || []).filter((item) => visibleOfferingIds.has(item.subject_offering_id));
  const visibleTeachers = (data.classTeachers || []).filter((item) => visibleDivisionIds.has(item.class_division_id));
  const visibleEnrollments = (data.enrollments || []).filter((item) => visibleDivisionIds.has(item.class_division_id));
  const visibleEnrollmentIds = new Set(visibleEnrollments.map((item) => item.id));
  const visibleSubjects = (data.subjects || []).filter((subject) => {
    const semester = lookups.semesterById.get(subject.program_semester_id);
    const program = lookups.programById.get(semester?.program_id);
    if (!matchesProgramFilters(program, subject.program_semester_id, filters)) return false;
    if (filters.yearId !== 'ALL' || filters.termId !== 'ALL' || filters.divisionId !== 'ALL') {
      return visibleOfferings.some((offering) => lookups.subjectById.get(
        lookups.componentById.get(offering.subject_component_id)?.subject_id
      )?.id === subject.id);
    }
    return true;
  });
  const visibleSubjectIds = new Set(visibleSubjects.map((item) => item.id));
  const visibleComponents = (data.components || []).filter((item) => visibleSubjectIds.has(item.subject_id));
  const visibleElectives = (data.electives || []).filter((item) => visibleEnrollmentIds.has(item.enrollment_id)
    && visibleSubjectIds.has(item.subject_id));
  const visibleUnits = (data.units || []).filter((item) => visibleSubjectIds.has(item.subject_id));
  const visibleUnitIds = new Set(visibleUnits.map((item) => item.id));
  const visibleTopics = (data.topics || []).filter((item) => visibleUnitIds.has(item.unit_id));

  const subjectLabel = (subjectId) => {
    const subject = lookups.subjectById.get(subjectId);
    return subject ? `${subject.subject_code} · ${subject.subject_name}` : 'Subject record unavailable';
  };
  const offeringLabel = (offering) => {
    const component = lookups.componentById.get(offering.subject_component_id);
    const subject = lookups.subjectById.get(component?.subject_id);
    const division = lookups.divisionById.get(offering.class_division_id);
    return `${subject?.subject_code || 'Subject'} · ${component?.component_type || 'Component'} · ${division?.display_name || 'Division'}`;
  };

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Institutional academic oversight" description="Read-only academic records are queried through authenticated SELECT and remain subject to each table’s RLS policy." />
      {error && <AdminError error={error} retry={retry} />}
      <AdminAcademicFilters data={data} filters={filters} setFilters={setFilters} />
      <p style={{ color: '#64748b', fontSize: '12px' }}>Only authorized record summaries are displayed. Student identities and private submission/answer content are not included.</p>
      <AdminRecords title={`Class divisions (${visibleDivisions.length})`} items={visibleDivisions} emptyText="No divisions are visible for these filters."
        render={(division) => {
          const semester = lookups.semesterById.get(division.program_semester_id);
          const program = lookups.programById.get(semester?.program_id);
          const term = lookups.termById.get(division.academic_term_id);
          return <span>{program?.name || 'Program unavailable'} · Semester {semester?.semester_number ?? '?'} · {division.display_name} ({division.division_code}) · {term?.name || 'Term unavailable'} · {division.is_active ? 'Active' : 'Inactive'}</span>;
        }} />
      <AdminRecords title={`Subjects and components (${visibleSubjects.length} subjects, ${visibleComponents.length} components)`} items={visibleSubjects} emptyText="No subjects are visible for these filters."
        render={(subject) => {
          const semester = lookups.semesterById.get(subject.program_semester_id);
          const program = lookups.programById.get(semester?.program_id);
          const department = lookups.departmentById.get(program?.department_id);
          const components = visibleComponents.filter((item) => item.subject_id === subject.id);
          return <span>{department?.name || 'Department'} · {program?.name || 'Program'} · Semester {semester?.semester_number ?? '?'} · {subject.subject_code} · {subject.subject_name} · {subject.is_elective ? 'Elective' : 'Core'} · {components.map((item) => item.component_type).join(', ') || 'No visible components'}</span>;
        }} />
      <AdminRecords title={`Subject components and offerings (${visibleOfferings.length})`} items={visibleOfferings} emptyText="No subject offerings are visible for these filters."
        render={(offering) => (
          <div>
            <strong>{offeringLabel(offering)}</strong>
            <p style={{ color: '#64748b', fontSize: '12px' }}>
              {visibleComponents.filter((component) => component.id === offering.subject_component_id).length ? 'Component visible' : 'Component is not visible'} · {offering.is_active ? 'Active offering' : 'Inactive offering'}
            </p>
          </div>
        )} />
      <AdminRecords title={`Faculty allocations (${visibleAllocations.length})`} items={visibleAllocations} emptyText="No authorized faculty allocation records are visible."
        render={(allocation) => <span>{offeringLabel(lookups.offeringById.get(allocation.subject_offering_id) || {})} · {allocation.status} · Faculty account ID {allocation.faculty_id}</span>} />
      <AdminRecords title={`Class teacher assignments (${visibleTeachers.length})`} items={visibleTeachers} emptyText="No authorized class teacher assignments are visible."
        render={(assignment) => <span>{lookups.divisionById.get(assignment.class_division_id)?.display_name || 'Division unavailable'} · Faculty account ID {assignment.faculty_id} · {assignment.is_active ? 'Active' : 'Inactive'}</span>} />
      <AdminRecords title="Student enrollment summary" items={visibleDivisions} emptyText="No enrollment summaries are available for these filters."
        render={(division) => {
          const divisionEnrollments = visibleEnrollments.filter((item) => item.class_division_id === division.id);
          return <span>{division.display_name} · {divisionEnrollments.length} authorized enrollments · {divisionEnrollments.filter((item) => item.status === 'ACTIVE').length} active</span>;
        }} />
      <AdminRecords title={`Elective allocations (${visibleElectives.length})`} items={visibleElectives} emptyText="No authorized elective allocations are visible."
        render={(allocation) => <span>{subjectLabel(allocation.subject_id)} · Authorized enrollment allocation</span>} />
      <AdminRecords title={`Curriculum publication (${visibleUnits.length} units, ${visibleTopics.length} topics)`} items={visibleUnits} emptyText="No curriculum units are visible for these filters."
        render={(unit) => <span>{subjectLabel(unit.subject_id)} · Unit {unit.unit_number}: {unit.title} · {unit.status} · {visibleTopics.filter((topic) => topic.unit_id === unit.id).length} topics</span>} />
    </div>
  );
}

export function AdminActivityMonitoringPage() {
  const { data, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getActivityMonitoring(),
    'admin-activity-monitoring'
  );
  const [filters, setFilters] = useState(createFilters);
  const lookups = useMemo(() => data ? getLookups(data) : null, [data]);

  if (loading && !data) return <AdminLoading label="Loading authorized academic activity summaries..." />;
  if (error && !data) return <AdminError error={error} retry={retry} />;

  const visibleDivisions = (data.divisions || []).filter((item) => matchesDivision(item, filters, lookups));
  const divisionIds = new Set(visibleDivisions.map((item) => item.id));
  const offeringIds = new Set((data.offerings || []).filter((offering) => divisionIds.has(offering.class_division_id)).map((item) => item.id));
  const offeringLabel = (offeringId) => {
    const offering = lookups.offeringById.get(offeringId);
    const division = lookups.divisionById.get(offering?.class_division_id);
    const component = lookups.componentById.get(offering?.subject_component_id);
    const semester = lookups.semesterById.get(division?.program_semester_id);
    const program = lookups.programById.get(semester?.program_id);
    const department = lookups.departmentById.get(program?.department_id);
    return `${department?.name || 'Department'} · ${program?.name || 'Program'} · Semester ${semester?.semester_number || '?'} · ${division?.display_name || 'Division'} · ${component?.component_type || 'Offering'}`;
  };
  const visible = (items) => (items || []).filter((item) => offeringIds.has(item.subject_offering_id));

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Academic activity monitoring" description="Summary-only reads of materials, assignments, attendance, examinations and online tests. Test answers and private student submissions are not requested." />
      {error && <AdminError error={error} retry={retry} />}
      <AdminAcademicFilters data={data} filters={filters} setFilters={setFilters} />
      <AdminRecords title="Study materials" items={visible(data.materials)} render={(item) => <span>{item.title} · {item.material_type} · {item.status} · {offeringLabel(item.subject_offering_id)}</span>} />
      <AdminRecords title="Assignments" items={visible(data.assignments)} render={(item) => <span>{item.title} · {item.status} · Due {item.due_at || 'not set'} · {offeringLabel(item.subject_offering_id)}</span>} />
      <AdminRecords title="Attendance sessions" items={visible(data.attendanceSessions)} render={(item) => <span>{item.session_date} · {item.status} · {item.topic || 'Topic not specified'} · {offeringLabel(item.subject_offering_id)}</span>} />
      <AdminRecords title="Examinations" items={visible(data.examinations)} render={(item) => <span>{item.title} · {item.status} · {item.exam_date} · {offeringLabel(item.subject_offering_id)}</span>} />
      <AdminRecords title="Online tests" items={visible(data.onlineTests)} render={(item) => <span>{item.title} · {item.status} · Results {item.results_released ? 'released' : 'not released'} · {offeringLabel(item.subject_offering_id)}</span>} />
    </div>
  );
}

const filterGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' };
