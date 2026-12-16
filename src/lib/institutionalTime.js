const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function requireCalendarDate(value, label) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    throw new TypeError(`${label} must be a valid calendar date.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new TypeError(`${label} must be a valid calendar date.`);
  }
  return value;
}

export function toInstitutionalTimestamp(value) {
  if (typeof value !== 'string' || !LOCAL_DATE_TIME_PATTERN.test(value)) {
    throw new TypeError('Enter a valid date and time in Asia/Kolkata.');
  }
  const [date, time] = value.split('T');
  requireCalendarDate(date, 'Date');
  const [hour, minute] = time.split(':').map(Number);
  if (hour > 23 || minute > 59) throw new TypeError('Enter a valid date and time in Asia/Kolkata.');
  const [year, month, day] = date.split('-').map(Number);
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day);
  utc.setUTCHours(hour, minute, 0, 0);
  return new Date(utc.getTime() - (330 * 60 * 1000)).toISOString();
}

export function toInstitutionalDateTimeInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const fields = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

export function formatInstitutionalDateTime(value, options = {}) {
  if (!value) return 'Not configured';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invalid timestamp';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
    ...options,
  }).format(date);
}

export function getInstitutionalMonthRange(monthDate) {
  const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const nextMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1);
  const toInput = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T00:00`;
  return {
    from: toInstitutionalTimestamp(toInput(firstDay)),
    until: toInstitutionalTimestamp(toInput(nextMonth)),
  };
}
