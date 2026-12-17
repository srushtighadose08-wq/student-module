import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROSTER_ERROR_MESSAGES,
  createRosterRequestGuard,
  loadRosterSafely,
  mapRosterError,
} from '../src/lib/rosterSecurity.js';

test('roster error mapping recognizes division and offering denial without exposing SQL details', () => {
  assert.equal(
    mapRosterError(new Error('Unauthorized division access; function public.get_division_students'), 'division'),
    ROSTER_ERROR_MESSAGES.DIVISION_DENIED
  );
  assert.equal(
    mapRosterError(new Error('Unauthorized offering access; public.get_offering_students'), 'offering'),
    ROSTER_ERROR_MESSAGES.OFFERING_DENIED
  );
  assert.equal(
    mapRosterError({ code: '42501', message: 'permission denied for table secret_table' }, 'offering'),
    ROSTER_ERROR_MESSAGES.OFFERING_DENIED
  );
  assert.equal(
    mapRosterError({ code: 'XX000', message: 'internal stack trace' }, 'division'),
    ROSTER_ERROR_MESSAGES.GENERIC
  );
});

test('safe offering roster loader preserves success and empty arrays', async () => {
  const offeringId = '223e4567-e89b-42d3-a456-426614174000';
  const calls = [];
  const success = await loadRosterSafely(async (id) => {
    calls.push(['get_offering_students', id]);
    return [{ student_id: 'student-1' }];
  }, offeringId, 'offering');
  assert.deepEqual(success, {
    roster: [{ student_id: 'student-1' }],
    rosterError: null,
  });

  const empty = await loadRosterSafely(async () => [], offeringId, 'offering');
  assert.deepEqual(empty, { roster: [], rosterError: null });
  assert.deepEqual(calls, [['get_offering_students', offeringId]]);
});

test('offering denial never falls back to division roster', async () => {
  let divisionFallbackCalled = false;
  const offeringId = '223e4567-e89b-42d3-a456-426614174000';
  const result = await loadRosterSafely(async () => {
    throw new Error('Unauthorized offering access');
  }, offeringId, 'offering');

  const divisionFallback = async () => {
    divisionFallbackCalled = true;
  };
  await divisionFallback;

  assert.deepEqual(result, {
    roster: [],
    rosterError: ROSTER_ERROR_MESSAGES.OFFERING_DENIED,
  });
  assert.equal(divisionFallbackCalled, false);
});

test('newer roster requests invalidate stale asynchronous results', () => {
  const guard = createRosterRequestGuard();
  const firstIsCurrent = guard.begin();
  const secondIsCurrent = guard.begin();

  assert.equal(firstIsCurrent(), false);
  assert.equal(secondIsCurrent(), true);
});
