import { requireUuid } from './studentCore.js';
import { toInstitutionalTimestamp } from './institutionalTime.js';

export const CONTENT_AUDIENCES = Object.freeze([
  'COLLEGE',
  'DEPARTMENT',
  'DIVISION',
  'SUBJECT',
]);

export const CALENDAR_EVENT_TYPES = Object.freeze([
  'ACADEMIC',
  'HOLIDAY',
  'EXAMINATION',
  'WORKSHOP',
  'SEMINAR',
  'SPORTS',
  'CULTURAL',
  'PLACEMENT',
  'OTHER',
]);

export const NOTIFICATION_TYPES = Object.freeze([
  'SYSTEM',
  'REGISTRATION',
  'FACULTY_ALLOCATION',
  'ACADEMIC',
  'ASSIGNMENT',
  'ATTENDANCE',
  'EXAMINATION',
  'GRADE',
  'TEST',
  'ANNOUNCEMENT',
  'CALENDAR',
  'LIBRARY',
]);

export const LIBRARY_REQUEST_ROLES = Object.freeze(['ROLE_STUDENT', 'ROLE_FACULTY', 'ROLE_HOD']);
export const LIBRARY_COPY_STATUSES = Object.freeze(['AVAILABLE', 'ISSUED', 'MAINTENANCE', 'LOST', 'RETIRED']);
export const LIBRARY_LOAN_STATUSES = Object.freeze([
  'REQUESTED',
  'ISSUED',
  'RETURNED',
  'REJECTED',
  'CANCELLED',
]);

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} is required.`);
  return value.trim();
}

function optionalText(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && !value.trim()) return null;
  return requiredText(value, 'Value');
}

function requireAudience(fields) {
  if (!CONTENT_AUDIENCES.includes(fields.audience)) {
    throw new TypeError('Select a supported audience.');
  }
  const departmentId = fields.audience === 'DEPARTMENT'
    ? requireUuid(fields.departmentId, 'Department ID')
    : null;
  const divisionId = fields.audience === 'DIVISION'
    ? requireUuid(fields.classDivisionId, 'Class division ID')
    : null;
  const offeringId = fields.audience === 'SUBJECT'
    ? requireUuid(fields.offeringId, 'Subject offering ID')
    : null;
  return { departmentId, divisionId, offeringId };
}

function requireTimestamp(value, label) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new TypeError(`${label} must be a valid date and time.`);
  }
  return new Date(value).toISOString();
}

export function mapCreateAnnouncementArgs(fields) {
  const title = requiredText(fields.title, 'Title');
  const message = requiredText(fields.message, 'Message');
  const audience = fields.audience;
  const targets = requireAudience(fields);
  const expiresAt = fields.expiresAt ? requireTimestamp(fields.expiresAt, 'Expiry') : null;
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) {
    throw new TypeError('Expiry must be in the future.');
  }
  return {
    p_title: title,
    p_message: message,
    p_audience: audience,
    p_department_id: targets.departmentId,
    p_class_division_id: targets.divisionId,
    p_subject_offering_id: targets.offeringId,
    p_priority: optionalText(fields.priority) || 'NORMAL',
    p_is_pinned: fields.isPinned === true,
    p_publish: fields.isPublished !== false,
    p_expires_at: expiresAt,
  };
}

export function mapUpdateAnnouncementArgs(announcementId, fields) {
  const expiresAt = fields.expiresAt ? requireTimestamp(fields.expiresAt, 'Expiry') : null;
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) {
    throw new TypeError('Expiry must be in the future.');
  }
  return {
    p_announcement_id: requireUuid(announcementId, 'Announcement ID'),
    p_title: requiredText(fields.title, 'Title'),
    p_message: requiredText(fields.message, 'Message'),
    p_priority: optionalText(fields.priority) || 'NORMAL',
    p_is_pinned: fields.isPinned === true,
    p_expires_at: expiresAt,
  };
}

export function mapAnnouncementVisibilityArgs(announcementId, isPublished) {
  if (typeof isPublished !== 'boolean') throw new TypeError('Publication state must be boolean.');
  return {
    p_announcement_id: requireUuid(announcementId, 'Announcement ID'),
    p_publish: isPublished,
  };
}

export function mapCreateCalendarEventArgs(fields) {
  const title = requiredText(fields.title, 'Title');
  const description = optionalText(fields.description);
  if (!CALENDAR_EVENT_TYPES.includes(fields.eventType)) {
    throw new TypeError('Select a supported calendar event type.');
  }
  const targets = requireAudience(fields);
  const startsAt = fields.startsAt ? toInstitutionalTimestamp(fields.startsAt) : requireTimestamp(fields.startsAtIso, 'Start time');
  const endsAt = fields.endsAt ? toInstitutionalTimestamp(fields.endsAt) : requireTimestamp(fields.endsAtIso, 'End time');
  if (Date.parse(endsAt) <= Date.parse(startsAt)) {
    throw new TypeError('End time must be after start time.');
  }
  return {
    p_title: title,
    p_description: description,
    p_event_type: fields.eventType,
    p_audience: fields.audience,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_is_all_day: fields.isAllDay === true,
    p_location: optionalText(fields.location),
    p_academic_term_id: fields.academicTermId ? requireUuid(fields.academicTermId, 'Academic term ID') : null,
    p_department_id: targets.departmentId,
    p_class_division_id: targets.divisionId,
    p_subject_offering_id: targets.offeringId,
    p_publish: fields.isPublished !== false,
  };
}

export function mapCalendarVisibilityArgs(eventId, isPublished) {
  if (typeof isPublished !== 'boolean') throw new TypeError('Publication state must be boolean.');
  return { p_event_id: requireUuid(eventId, 'Calendar event ID'), p_publish: isPublished };
}

export function mapCancelCalendarEventArgs(eventId) {
  return { p_event_id: requireUuid(eventId, 'Calendar event ID') };
}

export function mapLibraryCatalogueArgs(filters = {}) {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw new TypeError('Catalogue page size must be between 1 and 200.');
  }
  if (!Number.isInteger(offset) || offset < 0) throw new TypeError('Catalogue offset must be zero or greater.');
  if (filters.departmentId) requireUuid(filters.departmentId, 'Department ID');
  return {
    p_search: optionalText(filters.search),
    p_department_id: filters.departmentId || null,
    p_available_only: filters.availableOnly === true,
    p_limit: limit,
    p_offset: offset,
  };
}

export function mapLibraryRequestArgs(bookId, role) {
  if (!LIBRARY_REQUEST_ROLES.includes(role)) throw new TypeError('This role cannot request library books.');
  return { p_book_id: requireUuid(bookId, 'Book ID') };
}

export function mapCancelLibraryRequestArgs(loanId) {
  return { p_loan_id: requireUuid(loanId, 'Library loan ID') };
}

export function mapAddBookArgs(fields) {
  const publicationYear = fields.publicationYear === '' || fields.publicationYear == null
    ? null
    : Number(fields.publicationYear);
  if (publicationYear !== null && !Number.isInteger(publicationYear)) {
    throw new TypeError('Publication year must be a whole number.');
  }
  return {
    p_title: requiredText(fields.title, 'Title'),
    p_author: requiredText(fields.author, 'Author'),
    p_isbn: optionalText(fields.isbn),
    p_publisher: optionalText(fields.publisher),
    p_edition: optionalText(fields.edition),
    p_publication_year: publicationYear,
    p_category: optionalText(fields.category),
    p_description: optionalText(fields.description),
    p_department_id: fields.departmentId ? requireUuid(fields.departmentId, 'Department ID') : null,
  };
}

export function mapAddBookCopyArgs(bookId, fields) {
  return {
    p_book_id: requireUuid(bookId, 'Book ID'),
    p_accession_number: requiredText(fields.accessionNumber, 'Accession number'),
    p_shelf_location: optionalText(fields.shelfLocation),
  };
}

export function mapIssueBookArgs(loanId, copyId, loanDays) {
  const days = loanDays === '' || loanDays == null ? 14 : Number(loanDays);
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    throw new TypeError('Loan duration must be between 1 and 90 days.');
  }
  return {
    p_loan_id: requireUuid(loanId, 'Library loan ID'),
    p_copy_id: requireUuid(copyId, 'Book copy ID'),
    p_loan_days: days,
  };
}

export function mapRejectLibraryRequestArgs(loanId, reason) {
  const rejectionReason = requiredText(reason, 'Rejection reason');
  if (rejectionReason.length > 1000) throw new TypeError('Rejection reason must be 1,000 characters or fewer.');
  return { p_loan_id: requireUuid(loanId, 'Library loan ID'), p_reason: rejectionReason };
}

export function mapReturnLibraryBookArgs(loanId) {
  return { p_loan_id: requireUuid(loanId, 'Library loan ID') };
}

export function mapUpdateLibraryCoverArgs(bookId, storagePath) {
  return {
    p_book_id: requireUuid(bookId, 'Book ID'),
    p_storage_path: requiredText(storagePath, 'Cover storage path'),
  };
}

export function mapNotificationPreferenceArgs(notificationType, enabled) {
  if (!NOTIFICATION_TYPES.includes(notificationType)) {
    throw new TypeError('Select a supported notification type.');
  }
  if (typeof enabled !== 'boolean') throw new TypeError('Notification preference must be boolean.');
  return { p_notification_type: notificationType, p_enabled: enabled };
}

export function mapProfileUpdateArgs(fields) {
  const fullName = requiredText(fields.fullName, 'Full name');
  if (fullName.length < 2 || fullName.length > 150) {
    throw new TypeError('Full name must be between 2 and 150 characters.');
  }
  if (fields.phone !== undefined && fields.phone !== null && typeof fields.phone !== 'string') {
    throw new TypeError('Phone must be text.');
  }
  const phone = fields.phone?.trim() || null;
  if (phone && phone.length > 30) throw new TypeError('Phone must be 30 characters or fewer.');
  return {
    p_full_name: fullName,
    p_phone: phone,
  };
}

export function requireCatalogueArray(value, label) {
  if (Array.isArray(value)) return value;
  throw new Error(`Supabase returned an invalid ${label} catalogue.`);
}

export function requireCatalogueRecord(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Supabase returned an invalid ${label}.`);
  }
  return value;
}

export function validateCalendarRange(from, until) {
  const start = requireTimestamp(from, 'Calendar range start');
  const end = requireTimestamp(until, 'Calendar range end');
  const range = Date.parse(end) - Date.parse(start);
  if (range <= 0 || range > 366 * 24 * 60 * 60 * 1000) {
    throw new TypeError('Calendar range must be positive and no longer than 366 days.');
  }
  return { p_from: start, p_until: end };
}
