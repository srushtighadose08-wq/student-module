export const ROSTER_ERROR_MESSAGES = Object.freeze({
  DIVISION_DENIED: 'You do not have permission to view this division.',
  OFFERING_DENIED: 'You do not have permission to view this offering.',
  GENERIC: 'Unable to load the student roster. Please try again.',
});

export function mapRosterError(error, resource = 'offering') {
  const code = error?.code || error?.cause?.code || error?.cause?.cause?.code;
  const message = [
    error?.message,
    error?.cause?.message,
  ].filter((value) => typeof value === 'string').join(' ').toLowerCase();

  if (message.includes('unauthorized division access') || (code === '42501' && resource === 'division')) {
    return ROSTER_ERROR_MESSAGES.DIVISION_DENIED;
  }
  if (message.includes('unauthorized offering access') || (code === '42501' && resource === 'offering')) {
    return ROSTER_ERROR_MESSAGES.OFFERING_DENIED;
  }
  if (code === '42501') {
    return resource === 'division'
      ? ROSTER_ERROR_MESSAGES.DIVISION_DENIED
      : ROSTER_ERROR_MESSAGES.OFFERING_DENIED;
  }
  return ROSTER_ERROR_MESSAGES.GENERIC;
}

export async function loadRosterSafely(load, identifier, resource = 'offering') {
  try {
    return {
      roster: await load(identifier),
      rosterError: null,
    };
  } catch (error) {
    return {
      roster: [],
      rosterError: mapRosterError(error, resource),
    };
  }
}

export function createRosterRequestGuard() {
  let sequence = 0;
  return {
    begin() {
      sequence += 1;
      const requestId = sequence;
      return () => sequence === requestId;
    },
  };
}
