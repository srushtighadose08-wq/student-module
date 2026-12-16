import { requireUuid } from './studentCore.js';
import {
  formatInstitutionalDateTime,
  toInstitutionalDateTimeInput,
  toInstitutionalTimestamp,
} from './institutionalTime.js';

export { formatInstitutionalDateTime, toInstitutionalDateTimeInput, toInstitutionalTimestamp };
const NEXT_TERM_STATUS = Object.freeze({
  PLANNED: 'SELECTION_OPEN',
  SELECTION_OPEN: 'ACTIVE',
  ACTIVE: 'COMPLETED',
  COMPLETED: 'ARCHIVED',
});

function requireText(value, label, minLength, maxLength) {
  if (typeof value !== 'string') throw new TypeError(`${label} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new TypeError(`${label} must be between ${minLength} and ${maxLength} characters.`);
  }
  return trimmed;
}

function requireDateRange(startDate, endDate, label) {
  const start = requireCalendarDate(startDate, `${label} start date`);
  const end = requireCalendarDate(endDate, `${label} end date`);
  if (end <= start) throw new TypeError(`${label} end date must be after its start date.`);
  return { start, end };
}

function requireCalendarDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(`${label} must be a valid calendar date.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new TypeError(`${label} must be a valid calendar date.`);
  }
  return value;
}

export function getSelectionWindowState(term, now = Date.now()) {
  if (!term?.selection_open_at || !term?.selection_close_at) return 'NOT_CONFIGURED';
  if (term.selection_available === true) return 'OPEN';
  const opensAt = new Date(term.selection_open_at).getTime();
  const closesAt = new Date(term.selection_close_at).getTime();
  if (!Number.isFinite(opensAt) || !Number.isFinite(closesAt)) return 'INVALID';
  if (now < opensAt) return 'UPCOMING';
  if (now >= closesAt) return 'EXPIRED';
  return 'NOT_REPORTED_OPEN';
}

export function getNextAcademicTermStatus(status) {
  return NEXT_TERM_STATUS[status] || null;
}

export function filterAdminDepartments(departments, search = '', status = 'ALL') {
  const term = search.trim().toLowerCase();
  return departments.filter((department) => {
    const matchesText = `${department.code} ${department.name}`.toLowerCase().includes(term);
    return matchesText && (status === 'ALL' || String(department.is_active) === status);
  });
}

export function filterAdminPrograms(programs, departmentId = 'ALL', search = '') {
  const term = search.trim().toLowerCase();
  return programs.filter((program) => (departmentId === 'ALL' || program.department_id === departmentId)
    && `${program.code} ${program.name} ${program.degree_type}`.toLowerCase().includes(term));
}

export function getProgramSemesters(semesters, programId) {
  return semesters.filter((semester) => semester.program_id === programId)
    .sort((a, b) => a.semester_number - b.semester_number);
}

export function mapCreateAcademicYearArgs(fields) {
  const name = requireText(fields.name, 'Academic year name', 3, 50);
  const { start, end } = requireDateRange(fields.startDate, fields.endDate, 'Academic year');
  return { p_name: name, p_start_date: start, p_end_date: end };
}

export function mapCreateAcademicTermArgs(fields) {
  const academicYearId = requireUuid(fields.academicYearId, 'Academic year ID');
  const name = requireText(fields.name, 'Academic term name', 2, 100);
  if (!['ODD', 'EVEN'].includes(fields.termType)) {
    throw new TypeError('Term type must be ODD or EVEN.');
  }
  const year = fields.academicYear;
  if (!year || year.id !== academicYearId) throw new TypeError('Select a valid academic year.');
  const { start, end } = requireDateRange(fields.startDate, fields.endDate, 'Academic term');
  const yearStart = requireCalendarDate(year.start_date, 'Academic year start date');
  const yearEnd = requireCalendarDate(year.end_date, 'Academic year end date');
  if (start < yearStart || end > yearEnd) {
    throw new TypeError('Academic term dates must fall within the selected academic year.');
  }

  const hasOpen = Boolean(fields.selectionOpenAt);
  const hasClose = Boolean(fields.selectionCloseAt);
  if (hasOpen !== hasClose) throw new TypeError('Provide both selection-window dates or leave both empty.');
  const selectionOpenAt = hasOpen ? toInstitutionalTimestamp(fields.selectionOpenAt) : null;
  const selectionCloseAt = hasClose ? toInstitutionalTimestamp(fields.selectionCloseAt) : null;
  if (selectionOpenAt && selectionCloseAt <= selectionOpenAt) {
    throw new TypeError('Selection closing time must be after its opening time.');
  }

  return {
    p_academic_year_id: academicYearId,
    p_name: name,
    p_term_type: fields.termType,
    p_start_date: start,
    p_end_date: end,
    p_selection_open_at: selectionOpenAt,
    p_selection_close_at: selectionCloseAt,
  };
}

export function mapSelectionWindowArgs(fields) {
  const termId = requireUuid(fields.termId, 'Academic term ID');
  if (!['PLANNED', 'SELECTION_OPEN'].includes(fields.status)) {
    throw new TypeError('Selection windows can only be configured for PLANNED or SELECTION_OPEN terms.');
  }
  const currentCloseInput = toInstitutionalDateTimeInput(fields.currentCloseAt);
  const openAt = fields.status === 'SELECTION_OPEN'
    ? fields.currentOpenAt
    : toInstitutionalTimestamp(fields.openAt);
  if (!openAt || Number.isNaN(Date.parse(openAt))) {
    throw new TypeError('The current selection opening time is unavailable.');
  }
  const closeAt = fields.closeAt === currentCloseInput
    ? fields.currentCloseAt
    : toInstitutionalTimestamp(fields.closeAt);
  if (Date.parse(closeAt) <= Date.parse(openAt)) {
    throw new TypeError('Selection closing time must be after its opening time.');
  }
  if (Date.parse(closeAt) <= Date.now()) {
    throw new TypeError('Selection closing time must be in the future.');
  }
  if (fields.status === 'SELECTION_OPEN') {
    if (Date.parse(closeAt) < Date.parse(fields.currentCloseAt)) {
      throw new TypeError('An open selection window may only be extended.');
    }
  }
  return { p_academic_term_id: termId, p_open_at: openAt, p_close_at: closeAt };
}
