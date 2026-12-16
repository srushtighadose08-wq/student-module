const ELIGIBLE_TERM_STATUSES = ['SELECTION_OPEN', 'ACTIVE'];

export class AcademicCatalogError extends Error {
  constructor(table, cause) {
    super(`Unable to load ${table} from the academic catalogue: ${cause.message}`);
    this.name = 'AcademicCatalogError';
    this.table = table;
    this.cause = cause;
  }
}

async function read(query, table) {
  const { data, error } = await query;
  if (error) throw new AcademicCatalogError(table, error);
  if (!Array.isArray(data)) {
    throw new AcademicCatalogError(table, new Error('Expected a row array.'));
  }
  return data;
}

export async function fetchRegistrationCatalogue(client) {
  const [departments, years, terms] = await Promise.all([
    read(
      client.from('departments')
        .select('id,code,name,is_active')
        .eq('is_active', true)
        .order('name'),
      'departments'
    ),
    read(
      client.from('academic_years')
        .select('id,name,start_date,end_date,is_active')
        .eq('is_active', true)
        .order('start_date', { ascending: false }),
      'academic_years'
    ),
    read(
      client.from('academic_terms')
        .select('id,academic_year_id,name,term_type,start_date,end_date,selection_open_at,selection_close_at,status')
        .in('status', ELIGIBLE_TERM_STATUSES)
        .order('start_date', { ascending: true }),
      'academic_terms'
    ),
  ]);

  return { departments, academicYears: years, eligibleTerms: terms };
}

export async function fetchPrograms(client, departmentId) {
  if (!departmentId) return [];
  return read(
    client.from('programs')
      .select('id,department_id,code,name,degree_type,duration_years,total_semesters,allows_dsy,is_active')
      .eq('department_id', departmentId)
      .eq('is_active', true)
      .order('name'),
    'programs'
  );
}

export async function fetchProgramSemesters(client, programId) {
  if (!programId) return [];
  return read(
    client.from('program_semesters')
      .select('id,program_id,semester_number,year_number,semester_type')
      .eq('program_id', programId)
      .order('semester_number'),
    'program_semesters'
  );
}

export async function fetchDivisions(client, programSemesters, eligibleTerms) {
  const semesterIds = programSemesters.map((semester) => semester.id);
  const termIds = eligibleTerms.map((term) => term.id);
  if (!semesterIds.length || !termIds.length) return [];
  return read(
    client.from('class_divisions')
      .select('id,program_semester_id,academic_term_id,division_code,display_name,capacity,is_active')
      .in('program_semester_id', semesterIds)
      .in('academic_term_id', termIds)
      .eq('is_active', true)
      .order('display_name'),
    'class_divisions'
  );
}
