import { createRpcInvoker, getSupabaseClient } from '../lib/supabase.js';
import { requireRpcArray, requireRpcRecord, requireUuid, sanitizeSubmissionFilename } from '../lib/studentCore.js';
import {
  mapAddBookArgs,
  mapAddBookCopyArgs,
  mapAnnouncementVisibilityArgs,
  mapCalendarVisibilityArgs,
  mapCancelCalendarEventArgs,
  mapCancelLibraryRequestArgs,
  mapCreateAnnouncementArgs,
  mapCreateCalendarEventArgs,
  mapIssueBookArgs,
  mapLibraryCatalogueArgs,
  mapLibraryRequestArgs,
  mapNotificationPreferenceArgs,
  mapProfileUpdateArgs,
  mapRejectLibraryRequestArgs,
  mapReturnLibraryBookArgs,
  mapUpdateAnnouncementArgs,
  mapUpdateLibraryCoverArgs,
  requireCatalogueArray,
  validateCalendarRange,
} from '../lib/sharedCore.js';

const PRIVATE_IMAGE_BUCKETS = new Set(['library-covers', 'profile-avatars']);
const PRIVATE_SIGNED_BUCKETS = new Set([
  ...PRIVATE_IMAGE_BUCKETS,
  'assignment-attachments',
  'student-submissions',
  'study-materials',
]);
const PRIVATE_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PRIVATE_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_PAGE_SIZE = 50;

function throwQueryError(operation, error) {
  if (!error) return;
  const failure = new Error(`${operation} failed: ${error.message || 'Supabase request failed.'}`);
  failure.code = error.code;
  failure.cause = error;
  throw failure;
}

async function invokeUuidRpc(invokeRpc, name, args, label) {
  return requireRpcId(await invokeRpc(name, args), label);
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

function requireRole(role, allowed, action) {
  if (!allowed.includes(role)) throw new TypeError(`This role cannot ${action}.`);
}

function requireRpcId(value, label) {
  if (typeof value !== 'string') throw new Error(`Supabase returned an invalid ${label}.`);
  return requireUuid(value, label);
}

function requireCount(value) {
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Supabase returned an invalid unread notification count.');
  return count;
}

function validatePage(limit, offset, label, maximum = 200) {
  if (!Number.isInteger(limit) || limit < 1 || limit > maximum
    || !Number.isInteger(offset) || offset < 0) {
    throw new TypeError(`${label} pagination is invalid.`);
  }
}

function validateNotificationPreferences(value) {
  return requireRpcArray(value, 'notification preferences').map((preference) => {
    if (typeof preference.notification_type !== 'string'
      || typeof preference.in_app_enabled !== 'boolean'
      || typeof preference.is_locked !== 'boolean') {
      throw new Error('Supabase returned an invalid notification preference.');
    }
    return preference;
  });
}

function validateNotificationRows(value) {
  return requireRpcArray(value, 'notifications').map((notification) => {
    requireRpcId(notification.id, 'Notification ID');
    requireRpcId(notification.recipient_id, 'Notification recipient ID');
    if (typeof notification.is_read !== 'boolean'
      || typeof notification.title !== 'string'
      || typeof notification.message !== 'string') {
      throw new Error('Supabase returned an invalid notification.');
    }
    return notification;
  });
}

function validateLibraryBook(book) {
  requireRpcId(book.id, 'Book ID');
  if (typeof book.title !== 'string' || typeof book.author !== 'string'
    || !Number.isSafeInteger(Number(book.total_copies))
    || !Number.isSafeInteger(Number(book.available_copies))
    || Number(book.total_copies) < 0
    || Number(book.available_copies) < 0
    || Number(book.available_copies) > Number(book.total_copies)) {
    throw new Error('Supabase returned an invalid library book record.');
  }
  if (book.cover_path !== null && book.cover_path !== undefined && typeof book.cover_path !== 'string') {
    throw new Error('Supabase returned an invalid library cover path.');
  }
  return {
    ...book,
    total_copies: Number(book.total_copies),
    available_copies: Number(book.available_copies),
  };
}

function validateBorrowerLoan(loan) {
  requireRpcId(loan.loan_id, 'Library loan ID');
  requireRpcId(loan.book_id, 'Book ID');
  if (typeof loan.title !== 'string' || typeof loan.author !== 'string'
    || !['REQUESTED', 'ISSUED', 'RETURNED', 'REJECTED', 'CANCELLED'].includes(loan.status)
    || typeof loan.is_overdue !== 'boolean') {
    throw new Error('Supabase returned an invalid library loan record.');
  }
  return loan;
}

function requireImage(file) {
  if (!file || typeof file !== 'object') throw new TypeError('Select an image file.');
  if (!PRIVATE_IMAGE_MIME_TYPES.has(file.type)) {
    throw new TypeError('Images must be JPEG, PNG, or WebP.');
  }
  if (!Number.isInteger(file.size) || file.size < 1 || file.size > MAX_PRIVATE_IMAGE_BYTES) {
    throw new TypeError('Images must be no larger than 5 MiB.');
  }
  if (typeof file.name !== 'string' || !file.name.trim()) throw new TypeError('The image filename is required.');
  return sanitizeSubmissionFilename(file.name);
}

function validateStoragePath(path) {
  if (typeof path !== 'string' || !path.trim() || path.startsWith('/') || path.includes('\\')
    || path.includes('..') || /^https?:\/\//i.test(path)
    || path.split('/').some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new TypeError('A valid private storage path is required.');
  }
  return path;
}

export function createSharedApi(client, invokeRpc = createRpcInvoker(client), uuidFactory = createUuid) {
  const getMyAnnouncements = async (limit = DEFAULT_PAGE_SIZE, offset = 0) => {
    validatePage(limit, offset, 'Announcement');
    const value = await invokeRpc('get_my_announcements', { p_limit: limit, p_offset: offset });
    return requireRpcArray(value, 'announcements').map((record) => {
      const announcement = requireRpcRecord(record, 'announcement');
      requireRpcId(announcement.id, 'Announcement ID');
      if (typeof announcement.title !== 'string' || typeof announcement.message !== 'string') {
        throw new Error('Supabase returned an invalid announcement record.');
      }
      return announcement;
    });
  };

  const getMyCalendar = async (from, until) => {
    const args = validateCalendarRange(from, until);
    const value = await invokeRpc('get_my_calendar', args);
    return requireRpcArray(value, 'calendar events').map((record) => {
      const event = requireRpcRecord(record, 'calendar event');
      requireRpcId(event.event_id, 'Calendar event ID');
      if (typeof event.title !== 'string' || typeof event.event_type !== 'string'
        || typeof event.is_cancelled !== 'boolean') {
        throw new Error('Supabase returned an invalid calendar event.');
      }
      return event;
    });
  };

  const getLibraryCatalogue = async (filters = {}) => {
    const value = await invokeRpc('get_library_catalogue', mapLibraryCatalogueArgs(filters));
    return requireCatalogueArray(value, 'library')
      .map((book) => validateLibraryBook(requireRpcRecord(book, 'library book')));
  };

  const getMyLibraryLoans = async () =>
    requireRpcArray(await invokeRpc('get_my_library_loans'), 'library loans')
      .map((loan) => validateBorrowerLoan(requireRpcRecord(loan, 'library loan')));

  const getLibraryManagement = async (role, status = null, limit = 100, offset = 0) => {
    requireRole(role, ['ROLE_ADMIN'], 'manage the library');
    validatePage(limit, offset, 'Library management');
    const value = await invokeRpc('get_library_management', {
      p_status: status,
      p_limit: limit,
      p_offset: offset,
    });
    return requireCatalogueArray(value, 'library management').map((record) => {
      const loan = requireRpcRecord(record, 'library record');
      requireRpcId(loan.loan_id, 'Library loan ID');
      requireRpcId(loan.book_id, 'Book ID');
      requireRpcId(loan.borrower_id, 'Borrower ID');
      if (typeof loan.title !== 'string'
        || !['REQUESTED', 'ISSUED', 'RETURNED', 'REJECTED', 'CANCELLED'].includes(loan.status)
        || typeof loan.is_overdue !== 'boolean') {
        throw new Error('Supabase returned an invalid library management record.');
      }
      return loan;
    });
  };

  const getLibraryCopies = async (role) => {
    requireRole(role, ['ROLE_ADMIN'], 'view library copies');
    return queryRows(
      client.from('library_book_copies')
        .select('id,book_id,accession_number,shelf_location,status')
        .order('accession_number'),
      'Loading library copies'
    );
  };

  const getLibraryBooksForAdmin = async (role) => {
    requireRole(role, ['ROLE_ADMIN'], 'manage library books');
    return queryRows(
      client.from('library_books')
        .select('id,title,author,isbn,publisher,edition,publication_year,category,description,cover_path,department_id,is_active')
        .order('title'),
      'Loading library books'
    );
  };

  const getMyNotifications = async (unreadOnly = false, limit = DEFAULT_PAGE_SIZE, offset = 0) => {
    if (typeof unreadOnly !== 'boolean') throw new TypeError('Unread-only filter must be boolean.');
    validatePage(limit, offset, 'Notification');
    return validateNotificationRows(await invokeRpc('get_my_notifications', {
      p_unread_only: unreadOnly === true,
      p_limit: limit,
      p_offset: offset,
    }));
  };

  const getUnreadNotificationCount = async () =>
    requireCount(await invokeRpc('get_unread_notification_count'));

  const getNotificationPreferences = async () =>
    validateNotificationPreferences(await invokeRpc('get_notification_preferences'));

  const markNotificationRead = async (notificationId) =>
    invokeUuidRpc(invokeRpc, 'mark_notification_read', {
      p_notification_id: requireUuid(notificationId, 'Notification ID'),
    }, 'Notification ID');

  const markAllNotificationsRead = async () => {
    const result = await invokeRpc('mark_all_notifications_read');
    if (!Number.isInteger(result) || result < 0) throw new Error('Supabase returned an invalid mark-all result.');
    return result;
  };

  const updateNotificationPreference = async (notificationType, enabled) =>
    invokeRpc('update_notification_preference', mapNotificationPreferenceArgs(notificationType, enabled))
      .then((result) => {
        if (typeof result !== 'boolean') throw new Error('Supabase returned an invalid notification preference result.');
        return result;
      });

  const getProfileSupplement = async (role, userId) => {
    const id = requireUuid(userId, 'Authenticated user ID');
    if (role === 'ROLE_STUDENT') {
      const { data, error } = await client.from('student_profiles')
        .select('admission_type, admission_year, entry_semester, program_id, roll_number')
        .eq('user_id', id)
        .maybeSingle();
      throwQueryError('Loading student profile details', error);
      if (!data?.program_id) return data;
      const { data: program, error: programError } = await client.from('programs')
        .select('code, name')
        .eq('id', data.program_id)
        .maybeSingle();
      throwQueryError('Loading student program details', programError);
      return { ...data, program };
    }
    if (role === 'ROLE_FACULTY' || role === 'ROLE_HOD') {
      const { data, error } = await client.from('faculty_profiles')
        .select('designation, employee_number, qualification, specialization')
        .eq('user_id', id)
        .maybeSingle();
      throwQueryError('Loading faculty profile details', error);
      return data;
    }
    return null;
  };

  const getAudienceCatalogue = async (role = 'ROLE_ADMIN', user = {}) => {
    const [departments, divisions, offerings, components, subjects, terms] = await Promise.all([
      queryRows(client.from('departments').select('id, code, name, is_active').order('name'), 'Loading departments'),
      queryRows(client.from('class_divisions')
        .select('id, division_code, display_name, program_semester_id, academic_term_id, is_active')
        .order('display_name'), 'Loading divisions'),
      queryRows(client.from('subject_offerings')
        .select('id, class_division_id, subject_component_id, is_active')
        .order('id'), 'Loading subject offerings'),
      queryRows(client.from('subject_components')
        .select('id, subject_id, component_type')
        .order('component_type'), 'Loading subject components'),
      queryRows(client.from('subjects').select('id, subject_code, subject_name').order('subject_name'), 'Loading subjects'),
      queryRows(client.from('academic_terms').select('id, name, status').order('name'), 'Loading academic terms'),
    ]);
    const activeDepartments = departments.filter((row) => row.is_active === true);
    let allowedDivisionIds = null;
    let allowedOfferingIds = null;
    if (role === 'ROLE_FACULTY') {
      const [allocations, classTeacherAssignments] = await Promise.all([
        invokeRpc('get_my_faculty_allocations', { p_academic_term_id: null })
          .then((rows) => requireRpcArray(rows, 'faculty allocations')),
        queryRows(client.from('class_teacher_assignments')
          .select('class_division_id')
          .eq('faculty_id', requireUuid(user.id, 'Authenticated user ID'))
          .eq('is_active', true), 'Loading faculty class assignments'),
      ]);
      allowedOfferingIds = new Set(allocations.filter((row) => row.can_teach === true).map((row) => row.offering_id));
      allowedDivisionIds = new Set([
        ...classTeacherAssignments.map((row) => row.class_division_id),
        ...offerings.filter((offering) => allowedOfferingIds.has(offering.id)).map((offering) => offering.class_division_id),
      ]);
    } else if (role === 'ROLE_HOD') {
      const departmentId = requireUuid(user.departmentId, 'Department ID');
      const [programs, semesters] = await Promise.all([
        queryRows(client.from('programs').select('id, department_id'), 'Loading department programs'),
        queryRows(client.from('program_semesters').select('id, program_id'), 'Loading program semesters'),
      ]);
      const programIds = new Set(programs.filter((program) => program.department_id === departmentId).map((program) => program.id));
      const semesterIds = new Set(semesters.filter((semester) => programIds.has(semester.program_id)).map((semester) => semester.id));
      allowedDivisionIds = new Set(divisions
        .filter((division) => semesterIds.has(division.program_semester_id))
        .map((division) => division.id));
    }
    const activeDivisions = divisions.filter((row) => row.is_active === true
      && (!allowedDivisionIds || allowedDivisionIds.has(row.id)));
    const divisionIds = new Set(activeDivisions.map((row) => row.id));
    const componentById = new Map(components.map((row) => [row.id, row]));
    const subjectById = new Map(subjects.map((row) => [row.id, {
      ...row,
      code: row.subject_code,
      name: row.subject_name,
    }]));
    const activeOfferings = offerings
      .filter((row) => row.is_active === true && divisionIds.has(row.class_division_id))
      .filter((row) => !allowedOfferingIds || allowedOfferingIds.has(row.id))
      .map((offering) => {
        const component = componentById.get(offering.subject_component_id);
        const subject = component && subjectById.get(component.subject_id);
        return { ...offering, component, subject };
      })
      .filter((offering) => offering.subject);
    return {
      departments: role === 'ROLE_FACULTY' || role === 'ROLE_HOD'
        ? activeDepartments.filter((department) => department.id === user.departmentId)
        : activeDepartments,
      divisions: activeDivisions,
      offerings: activeOfferings,
      terms: terms.filter((row) => ['PLANNED', 'SELECTION_OPEN', 'ACTIVE'].includes(row.status)),
    };
  };

  const getManagedAnnouncements = async (role, userId) => {
    const records = await queryRows(
      client.from('announcements')
        .select('id,title,message,audience,department_id,class_division_id,subject_offering_id,priority,is_pinned,is_published,published_at,expires_at,created_by,created_at')
        .order('created_at', { ascending: false }),
      'Loading announcement management'
    );
    if (role === 'ROLE_FACULTY') {
      const id = requireUuid(userId, 'Authenticated user ID');
      return records.filter((record) => record.created_by === id);
    }
    return records;
  };

  const getManagedCalendarEvents = async (role, userId) => {
    const records = await queryRows(
      client.from('calendar_events')
        .select('id,title,description,event_type,audience,department_id,class_division_id,subject_offering_id,academic_term_id,starts_at,ends_at,is_all_day,location,is_published,is_cancelled,created_by,created_at')
        .order('starts_at', { ascending: false }),
      'Loading calendar management'
    );
    if (role === 'ROLE_FACULTY') {
      const id = requireUuid(userId, 'Authenticated user ID');
      return records.filter((record) => record.created_by === id);
    }
    return records;
  };

  const uploadPrivateImage = async (bucket, file) => {
    if (!PRIVATE_IMAGE_BUCKETS.has(bucket)) throw new TypeError('Unsupported private image bucket.');
    const safeName = requireImage(file);
    const ownerId = await getAuthenticatedUserId(client);
    const uniqueId = requireUuid(uuidFactory(), 'Unique file ID');
    const path = `${ownerId}/${uniqueId}-${safeName}`;
    const { data, error } = await client.storage.from(bucket).upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    throwQueryError(`Uploading ${bucket} image`, error);
    if (!data || data.path !== path) throw new Error(`Supabase did not confirm the ${bucket} upload path.`);
    return path;
  };

  const createSignedUrl = async (bucket, path, expiresIn = 300) => {
    if (!PRIVATE_SIGNED_BUCKETS.has(bucket)) throw new TypeError('Unsupported private storage bucket.');
    const safePath = validateStoragePath(path);
    if (!Number.isInteger(expiresIn) || expiresIn < 60 || expiresIn > 3600) {
      throw new TypeError('Signed URL expiry must be between 60 and 3,600 seconds.');
    }
    const { data, error } = await client.storage.from(bucket).createSignedUrl(safePath, expiresIn);
    throwQueryError(`Signing ${bucket} URL`, error);
    if (!data || typeof data.signedUrl !== 'string') throw new Error(`Supabase did not return a signed URL for ${bucket}.`);
    return data.signedUrl;
  };

  return {
    getMyAnnouncements,
    getMyCalendar,
    getLibraryCatalogue,
    getMyLibraryLoans,
    getLibraryManagement,
    getLibraryCopies,
    getLibraryBooksForAdmin,
    getMyNotifications,
    getUnreadNotificationCount,
    getNotificationPreferences,
    updateNotificationPreference,
    markNotificationRead,
    markAllNotificationsRead,
    getProfileSupplement,
    getAudienceCatalogue,
    getManagedAnnouncements,
    getManagedCalendarEvents,
    createAnnouncement: (fields) =>
      invokeUuidRpc(invokeRpc, 'create_announcement', mapCreateAnnouncementArgs(fields), 'Announcement ID'),
    updateAnnouncement: (id, fields) =>
      invokeUuidRpc(invokeRpc, 'update_announcement', mapUpdateAnnouncementArgs(id, fields), 'Announcement ID'),
    setAnnouncementVisibility: (id, publish) =>
      invokeUuidRpc(invokeRpc, 'set_announcement_visibility', mapAnnouncementVisibilityArgs(id, publish), 'Announcement ID'),
    createCalendarEvent: (fields) =>
      invokeUuidRpc(invokeRpc, 'create_calendar_event', mapCreateCalendarEventArgs(fields), 'Calendar event ID'),
    setCalendarEventVisibility: (id, publish) =>
      invokeUuidRpc(invokeRpc, 'set_calendar_event_visibility', mapCalendarVisibilityArgs(id, publish), 'Calendar event ID'),
    cancelCalendarEvent: (id) =>
      invokeUuidRpc(invokeRpc, 'cancel_calendar_event', mapCancelCalendarEventArgs(id), 'Calendar event ID'),
    requestLibraryBook: (bookId, role) =>
      invokeUuidRpc(invokeRpc, 'request_library_book', mapLibraryRequestArgs(bookId, role), 'Library loan ID'),
    cancelLibraryRequest: (loanId) =>
      invokeUuidRpc(invokeRpc, 'cancel_library_request', mapCancelLibraryRequestArgs(loanId), 'Library loan ID'),
    addLibraryBook: (role, fields) => {
      requireRole(role, ['ROLE_ADMIN'], 'add library books');
      return invokeUuidRpc(invokeRpc, 'add_library_book', mapAddBookArgs(fields), 'Book ID');
    },
    addLibraryBookCopy: (role, bookId, fields) => {
      requireRole(role, ['ROLE_ADMIN'], 'add library copies');
      return invokeUuidRpc(invokeRpc, 'add_library_book_copy', mapAddBookCopyArgs(bookId, fields), 'Book copy ID');
    },
    issueLibraryBook: (role, loanId, copyId, days) => {
      requireRole(role, ['ROLE_ADMIN'], 'issue library books');
      return invokeUuidRpc(invokeRpc, 'issue_library_book', mapIssueBookArgs(loanId, copyId, days), 'Library loan ID');
    },
    rejectLibraryRequest: (role, loanId, reason) => {
      requireRole(role, ['ROLE_ADMIN'], 'reject library requests');
      return invokeUuidRpc(invokeRpc, 'reject_library_request', mapRejectLibraryRequestArgs(loanId, reason), 'Library loan ID');
    },
    returnLibraryBook: (role, loanId) => {
      requireRole(role, ['ROLE_ADMIN'], 'return library books');
      return invokeUuidRpc(invokeRpc, 'return_library_book', mapReturnLibraryBookArgs(loanId), 'Library loan ID');
    },
    updateLibraryBookCover: (role, bookId, path) => {
      requireRole(role, ['ROLE_ADMIN'], 'update library covers');
      return invokeUuidRpc(invokeRpc, 'update_library_book_cover', mapUpdateLibraryCoverArgs(bookId, path), 'Book ID');
    },
    updateMyProfile: async (fields) =>
      requireRpcRecord(await invokeRpc('update_my_profile', mapProfileUpdateArgs(fields)), 'profile update'),
    uploadProfileAvatar: async (file) => {
      const path = await uploadPrivateImage('profile-avatars', file);
      try {
        const response = await invokeRpc('update_my_avatar', { p_storage_path: path });
        if (response !== path) throw new Error('Supabase did not confirm the uploaded avatar path.');
        return { response, path };
      } catch (error) {
        throw new Error(`The avatar uploaded to private storage, but the profile update failed. The object may remain at ${path}.`, {
          cause: error,
        });
      }
    },
    uploadLibraryCover: async (role, bookId, file) => {
      requireRole(role, ['ROLE_ADMIN'], 'upload library covers');
      const id = requireUuid(bookId, 'Book ID');
      const path = await uploadPrivateImage('library-covers', file);
      try {
        const response = await invokeUuidRpc(
          invokeRpc,
          'update_library_book_cover',
          mapUpdateLibraryCoverArgs(id, path),
          'Book ID'
        );
        return { response, path };
      } catch (error) {
        throw new Error(`The cover uploaded to private storage, but the book update failed. The object may remain at ${path}.`, {
          cause: error,
        });
      }
    },
    createSignedUrl,
    subscribeToNotifications(userId, onChange, onError, onStatus) {
      const id = requireUuid(userId, 'Authenticated user ID');
      if (typeof onChange !== 'function') throw new TypeError('A notification change handler is required.');
      const channel = client.channel(`notifications:${id}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${id}`,
        }, (payload) => {
          const record = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
          if (record?.recipient_id && record.recipient_id !== id) return;
          onChange();
        })
        .subscribe((status, error) => {
          if (typeof onStatus === 'function') onStatus(status);
          if ((error || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && typeof onError === 'function') {
            onError(error || new Error('Realtime notification subscription failed.'));
          }
        });
      return () => {
        if (typeof client.removeChannel === 'function') {
          void client.removeChannel(channel);
        } else {
          void channel.unsubscribe();
        }
      };
    },
  };
}

let sharedApi;

export function getSharedApi() {
  if (!sharedApi) {
    const client = getSupabaseClient();
    sharedApi = createSharedApi(client);
  }
  return sharedApi;
}
