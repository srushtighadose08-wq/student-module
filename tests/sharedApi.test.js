import test from 'node:test';
import assert from 'node:assert/strict';
import { createSharedApi } from '../src/api/shared.js';
import {
  CALENDAR_EVENT_TYPES,
  CONTENT_AUDIENCES,
  LIBRARY_COPY_STATUSES,
  LIBRARY_LOAN_STATUSES,
  NOTIFICATION_TYPES,
  mapCreateAnnouncementArgs,
  mapCreateCalendarEventArgs,
  mapLibraryCatalogueArgs,
  mapProfileUpdateArgs,
} from '../src/lib/sharedCore.js';
import {
  formatInstitutionalDateTime,
  getInstitutionalMonthRange,
  toInstitutionalDateTimeInput,
  toInstitutionalTimestamp,
} from '../src/lib/institutionalTime.js';

const userId = '123e4567-e89b-42d3-a456-426614174000';
const bookId = '223e4567-e89b-42d3-a456-426614174000';
const loanId = '323e4567-e89b-42d3-a456-426614174000';
const divisionId = '423e4567-e89b-42d3-a456-426614174000';
const offeringId = '523e4567-e89b-42d3-a456-426614174000';
const termId = '623e4567-e89b-42d3-a456-426614174000';
const notificationId = '723e4567-e89b-42d3-a456-426614174000';
const fileId = '823e4567-e89b-42d3-a456-426614174000';

function makeApi(responses = {}, client = {}) {
  const calls = [];
  const invoke = async (name, args) => {
    calls.push({ name, args });
    if (responses[name] instanceof Error) throw responses[name];
    return Object.prototype.hasOwnProperty.call(responses, name) ? responses[name] : userId;
  };
  return { api: createSharedApi(client, invoke, () => fileId), calls };
}

test('shared catalogue, enum and calendar helpers use contract values and timezone boundaries', () => {
  assert.deepEqual(CONTENT_AUDIENCES, ['COLLEGE', 'DEPARTMENT', 'DIVISION', 'SUBJECT']);
  assert.deepEqual(CALENDAR_EVENT_TYPES, ['ACADEMIC', 'HOLIDAY', 'EXAMINATION', 'WORKSHOP', 'SEMINAR', 'SPORTS', 'CULTURAL', 'PLACEMENT', 'OTHER']);
  assert.deepEqual(LIBRARY_COPY_STATUSES, ['AVAILABLE', 'ISSUED', 'MAINTENANCE', 'LOST', 'RETIRED']);
  assert.deepEqual(LIBRARY_LOAN_STATUSES, ['REQUESTED', 'ISSUED', 'RETURNED', 'REJECTED', 'CANCELLED']);
  assert.deepEqual(NOTIFICATION_TYPES, ['SYSTEM', 'REGISTRATION', 'FACULTY_ALLOCATION', 'ACADEMIC', 'ASSIGNMENT', 'ATTENDANCE', 'EXAMINATION', 'GRADE', 'TEST', 'ANNOUNCEMENT', 'CALENDAR', 'LIBRARY']);
  assert.deepEqual(mapLibraryCatalogueArgs({ search: '  compiler  ', availableOnly: true }), {
    p_search: 'compiler',
    p_department_id: null,
    p_available_only: true,
    p_limit: 50,
    p_offset: 0,
  });
  assert.equal(toInstitutionalTimestamp('2026-03-01T10:00'), '2026-03-01T04:30:00.000Z');
  assert.equal(toInstitutionalDateTimeInput('2026-03-01T04:30:00.000Z'), '2026-03-01T10:00');
  assert.match(formatInstitutionalDateTime('2026-03-01T04:30:00.000Z'), /2026|1 Mar|Mar/);
  assert.deepEqual(getInstitutionalMonthRange(new Date(2026, 2, 1)), {
    from: '2026-02-28T18:30:00.000Z',
    until: '2026-03-31T18:30:00.000Z',
  });
  assert.throws(() => toInstitutionalTimestamp('2026-02-30T10:00'), /valid calendar date/);
});

test('announcement and calendar mutations map only exact database RPC parameters', async () => {
  const announcementFields = {
    title: 'Exam schedule',
    message: 'Please review the dates.',
    audience: 'DIVISION',
    classDivisionId: divisionId,
    priority: 'HIGH',
    isPinned: true,
    isPublished: false,
    expiresAt: null,
  };
  assert.deepEqual(mapCreateAnnouncementArgs(announcementFields), {
    p_title: 'Exam schedule',
    p_message: 'Please review the dates.',
    p_audience: 'DIVISION',
    p_department_id: null,
    p_class_division_id: divisionId,
    p_subject_offering_id: null,
    p_priority: 'HIGH',
    p_is_pinned: true,
    p_publish: false,
    p_expires_at: null,
  });
  const calendarFields = {
    title: 'Semester seminar',
    eventType: 'SEMINAR',
    audience: 'SUBJECT',
    offeringId,
    academicTermId: termId,
    startsAt: '2026-03-01T10:00',
    endsAt: '2026-03-01T11:00',
    isAllDay: false,
    isPublished: true,
  };
  assert.deepEqual(mapCreateCalendarEventArgs(calendarFields), {
    p_title: 'Semester seminar',
    p_description: null,
    p_event_type: 'SEMINAR',
    p_audience: 'SUBJECT',
    p_starts_at: '2026-03-01T04:30:00.000Z',
    p_ends_at: '2026-03-01T05:30:00.000Z',
    p_is_all_day: false,
    p_location: null,
    p_academic_term_id: termId,
    p_department_id: null,
    p_class_division_id: null,
    p_subject_offering_id: offeringId,
    p_publish: true,
  });
  assert.throws(() => mapCreateAnnouncementArgs({ ...announcementFields, audience: 'PROGRAM' }), /supported audience/);
  assert.throws(() => mapCreateCalendarEventArgs({ ...calendarFields, eventType: 'MEETING' }), /supported calendar event type/);
  assert.throws(() => mapCreateCalendarEventArgs({ ...calendarFields, endsAt: '2026-03-01T09:00' }), /after start time/);

  const { api, calls } = makeApi();
  await api.createAnnouncement(announcementFields);
  await api.updateAnnouncement(loanId, announcementFields);
  await api.setAnnouncementVisibility(loanId, true);
  await api.createCalendarEvent(calendarFields);
  await api.setCalendarEventVisibility(loanId, false);
  await api.cancelCalendarEvent(loanId);
  assert.deepEqual(calls.map(({ name }) => name), [
    'create_announcement',
    'update_announcement',
    'set_announcement_visibility',
    'create_calendar_event',
    'set_calendar_event_visibility',
    'cancel_calendar_event',
  ]);
  assert.deepEqual(calls[1].args, {
    p_announcement_id: loanId,
    p_title: announcementFields.title,
    p_message: announcementFields.message,
    p_priority: announcementFields.priority,
    p_is_pinned: true,
    p_expires_at: null,
  });
  assert.deepEqual(calls[2].args, { p_announcement_id: loanId, p_publish: true });
  assert.deepEqual(calls[4].args, { p_event_id: loanId, p_publish: false });
  assert.deepEqual(calls[5].args, { p_event_id: loanId });
});

test('library RPC calls preserve backend statuses, enforce roles and reject invalid results', async () => {
  const loans = [{
    loan_id: loanId,
    book_id: bookId,
    title: 'Compiler',
    author: 'A. Writer',
    status: 'ISSUED',
    is_overdue: true,
  }];
  const { api, calls } = makeApi({
    get_library_catalogue: [{ id: bookId, title: 'Compiler', author: 'A. Writer', total_copies: 2, available_copies: 1 }],
    get_my_library_loans: loans,
    get_library_management: [{
      loan_id: loanId,
      book_id: bookId,
      borrower_id: userId,
      title: 'Compiler',
      status: 'REQUESTED',
      is_overdue: false,
    }],
  });
  const books = await api.getLibraryCatalogue({ search: 'compiler', limit: 25, offset: 5 });
  assert.equal(books[0].available_copies, 1);
  assert.deepEqual(calls[0], {
    name: 'get_library_catalogue',
    args: { p_search: 'compiler', p_department_id: null, p_available_only: false, p_limit: 25, p_offset: 5 },
  });
  assert.deepEqual(await api.getMyLibraryLoans(), loans);
  assert.equal((await api.getLibraryManagement('ROLE_ADMIN'))[0].status, 'REQUESTED');
  assert.equal(await api.requestLibraryBook(bookId, 'ROLE_STUDENT'), userId);
  assert.throws(() => api.requestLibraryBook(bookId, 'ROLE_ADMIN'), /cannot request/);
  await assert.rejects(api.getLibraryManagement('ROLE_HOD'), /cannot manage/);
  await assert.rejects(api.getLibraryCatalogue({ limit: 201 }), /page size/);
  await api.addLibraryBook('ROLE_ADMIN', {
    title: 'Systems',
    author: 'A. Writer',
    publicationYear: '2021',
  });
  await api.addLibraryBookCopy('ROLE_ADMIN', bookId, { accessionNumber: 'ACC-01' });
  await api.issueLibraryBook('ROLE_ADMIN', loanId, offeringId, '14');
  await api.rejectLibraryRequest('ROLE_ADMIN', loanId, 'Not currently available');
  await api.returnLibraryBook('ROLE_ADMIN', loanId);
  assert.deepEqual(calls.slice(-5), [
    { name: 'add_library_book', args: {
      p_title: 'Systems',
      p_author: 'A. Writer',
      p_isbn: null,
      p_publisher: null,
      p_edition: null,
      p_publication_year: 2021,
      p_category: null,
      p_description: null,
      p_department_id: null,
    } },
    { name: 'add_library_book_copy', args: { p_book_id: bookId, p_accession_number: 'ACC-01', p_shelf_location: null } },
    { name: 'issue_library_book', args: { p_loan_id: loanId, p_copy_id: offeringId, p_loan_days: 14 } },
    { name: 'reject_library_request', args: { p_loan_id: loanId, p_reason: 'Not currently available' } },
    { name: 'return_library_book', args: { p_loan_id: loanId } },
  ]);
  assert.deepEqual(mapProfileUpdateArgs({ fullName: 'Ada Lovelace' }), {
    p_full_name: 'Ada Lovelace',
    p_phone: null,
  });
  assert.deepEqual(mapProfileUpdateArgs({ fullName: 'Ada Lovelace', phone: '123' }), {
    p_full_name: 'Ada Lovelace',
    p_phone: '123',
  });
  assert.throws(() => mapProfileUpdateArgs({ fullName: 'A' }), /2 and 150/);
});

test('notification reads and mutations use the authenticated RPC contract and retain real results', async () => {
  const rows = [{
    id: notificationId,
    recipient_id: userId,
    notification_type: 'LIBRARY',
    title: 'Book issued',
    message: 'A copy has been issued.',
    is_read: false,
  }];
  const preferences = [{ notification_type: 'SYSTEM', in_app_enabled: true, is_locked: true }];
  const { api, calls } = makeApi({
    get_my_notifications: rows,
    get_unread_notification_count: 7,
    get_notification_preferences: preferences,
    update_notification_preference: true,
    mark_notification_read: notificationId,
    mark_all_notifications_read: 2,
  });
  assert.deepEqual(await api.getMyNotifications(false, 20, 10), rows);
  assert.equal(await api.getUnreadNotificationCount(), 7);
  assert.deepEqual(await api.getNotificationPreferences(), preferences);
  assert.equal(await api.updateNotificationPreference('LIBRARY', false), true);
  assert.equal(await api.markNotificationRead(notificationId), notificationId);
  assert.equal(await api.markAllNotificationsRead(), 2);
  assert.deepEqual(calls, [
    { name: 'get_my_notifications', args: { p_unread_only: false, p_limit: 20, p_offset: 10 } },
    { name: 'get_unread_notification_count', args: undefined },
    { name: 'get_notification_preferences', args: undefined },
    { name: 'update_notification_preference', args: { p_notification_type: 'LIBRARY', p_enabled: false } },
    { name: 'mark_notification_read', args: { p_notification_id: notificationId } },
    { name: 'mark_all_notifications_read', args: undefined },
  ]);
  const invalid = makeApi({ get_my_notifications: [{ id: notificationId }] }).api;
  await assert.rejects(invalid.getMyNotifications(false, 10, 0), /invalid Notification recipient/);
  const failed = makeApi({ get_unread_notification_count: new Error('RPC denied') }).api;
  await assert.rejects(failed.getUnreadNotificationCount(), /RPC denied/);
});

test('private image uploads bind storage paths to the authenticated user and never overwrite', async () => {
  const uploads = [];
  const rpcCalls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
    storage: {
      from(bucket) {
        return {
          upload: async (path, file, options) => {
            uploads.push({ bucket, path, file, options });
            return { data: { path }, error: null };
          },
          createSignedUrl: async (path, expiresIn) => ({ data: { signedUrl: `https://signed.example/${path}?expires=${expiresIn}` }, error: null }),
        };
      },
    },
  };
  const invoke = async (name, args) => {
    rpcCalls.push({ name, args });
    return name === 'update_my_avatar' ? args.p_storage_path : bookId;
  };
  const api = createSharedApi(client, invoke, () => fileId);
  const file = { name: 'portrait.png', type: 'image/png', size: 1024 };
  const result = await api.uploadProfileAvatar(file);
  assert.equal(result.path, `${userId}/${fileId}-portrait.png`);
  assert.equal(uploads[0].bucket, 'profile-avatars');
  assert.equal(uploads[0].options.upsert, false);
  assert.equal(uploads[0].options.contentType, 'image/png');
  assert.deepEqual(rpcCalls, [{ name: 'update_my_avatar', args: { p_storage_path: result.path } }]);
  const cover = await api.uploadLibraryCover('ROLE_ADMIN', bookId, file);
  assert.equal(cover.path, `${userId}/${fileId}-portrait.png`);
  assert.equal(uploads[1].bucket, 'library-covers');
  assert.equal(uploads[1].options.upsert, false);
  assert.deepEqual(rpcCalls[1], {
    name: 'update_library_book_cover',
    args: { p_book_id: bookId, p_storage_path: cover.path },
  });
  assert.equal(await api.createSignedUrl('profile-avatars', result.path), `https://signed.example/${result.path}?expires=300`);
  await assert.rejects(api.uploadProfileAvatar({ ...file, type: 'image/gif' }), /JPEG, PNG, or WebP/);
  await assert.rejects(api.uploadProfileAvatar({ ...file, size: 5 * 1024 * 1024 + 1 }), /5 MiB/);
  await assert.rejects(api.createSignedUrl('profile-avatars', '../private.png'), /valid private storage path/);
  await assert.rejects(api.uploadLibraryCover('ROLE_STUDENT', bookId, file), /cannot upload/);

  const orphanApi = createSharedApi(client, async () => { throw new Error('RPC denied'); }, () => fileId);
  await assert.rejects(orphanApi.uploadProfileAvatar(file), /uploaded to private storage.*object may remain/);
});

test('Realtime notification channel is recipient-filtered and cleanly unsubscribed', () => {
  const channelArgs = [];
  let handler;
  let removed = null;
  let subscriptionStatus;
  const statuses = [];
  const realtimeErrors = [];
  const channel = {
    on(event, filter, callback) {
      channelArgs.push({ event, filter });
      handler = callback;
      return this;
    },
    subscribe(callback) {
      subscriptionStatus = callback;
      callback('SUBSCRIBED');
      return this;
    },
  };
  const client = {
    channel(name) { channelArgs.push(name); return channel; },
    removeChannel(value) { removed = value; },
  };
  const { api } = makeApi({}, client);
  let refreshes = 0;
  const unsubscribe = api.subscribeToNotifications(
    userId,
    () => { refreshes += 1; },
    (error) => realtimeErrors.push(error),
    (status) => statuses.push(status)
  );
  handler({ new: { recipient_id: userId } });
  handler({ new: { recipient_id: '923e4567-e89b-42d3-a456-426614174000' } });
  assert.equal(refreshes, 1);
  subscriptionStatus('CHANNEL_ERROR');
  assert.deepEqual(statuses, ['SUBSCRIBED', 'CHANNEL_ERROR']);
  assert.match(realtimeErrors[0].message, /Realtime notification subscription failed/);
  assert.equal(channelArgs[0], `notifications:${userId}`);
  assert.deepEqual(channelArgs[1], {
    event: 'postgres_changes',
    filter: { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` },
  });
  unsubscribe();
  assert.equal(removed, channel);
});
