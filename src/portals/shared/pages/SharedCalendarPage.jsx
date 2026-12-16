import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Eye, EyeOff, XCircle } from 'lucide-react';
import { getSharedApi } from '../../../api/shared.js';
import { useAuth } from '../../../context/AuthContext';
import { useNotification } from '../../../context/NotificationContext';
import {
  formatInstitutionalDateTime,
  getInstitutionalMonthRange,
  toInstitutionalTimestamp,
} from '../../../lib/institutionalTime.js';
import { CALENDAR_EVENT_TYPES, CONTENT_AUDIENCES } from '../../../lib/sharedCore.js';
import { useSharedRequest } from '../useSharedRequest.js';

const EMPTY_LIST = [];
const formDefaults = {
  title: '',
  description: '',
  eventType: 'ACADEMIC',
  audience: 'COLLEGE',
  departmentId: '',
  classDivisionId: '',
  offeringId: '',
  academicTermId: '',
  startsAt: '',
  endsAt: '',
  location: '',
  isAllDay: false,
  isPublished: true,
};

function currentInstitutionalMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(Number(fields.year), Number(fields.month) - 1, 1);
}

function normalizeEvent(event) {
  return { ...event, event_id: event.event_id || event.id };
}

export function SharedCalendarPage() {
  const { user } = useAuth();
  const { showToast } = useNotification();
  const [month, setMonth] = useState(currentInstitutionalMonth);
  const [showEditor, setShowEditor] = useState(false);
  const [form, setForm] = useState(formDefaults);
  const [saving, setSaving] = useState(false);
  const role = user?.role;
  const canManage = role !== 'ROLE_STUDENT';
  const { from, until } = getInstitutionalMonthRange(month);
  const requestKey = `${role}:${user?.id || ''}:${from}`;
  const load = async () => {
    const api = getSharedApi();
    const [published, managed, catalogue] = await Promise.all([
      api.getMyCalendar(from, until),
      canManage ? api.getManagedCalendarEvents(role, user?.id) : Promise.resolve(EMPTY_LIST),
      canManage ? api.getAudienceCatalogue(role, user) : Promise.resolve({ departments: EMPTY_LIST, divisions: EMPTY_LIST, offerings: EMPTY_LIST, terms: EMPTY_LIST }),
    ]);
    const byId = new Map();
    [...managed, ...published].forEach((event) => byId.set(event.event_id || event.id, normalizeEvent(event)));
    const events = [...byId.values()].filter((event) => event.starts_at >= from && event.starts_at < until);
    return { events, catalogue };
  };
  const { data, error, loading, retry } = useSharedRequest(requestKey, load, null);
  const events = data?.events || EMPTY_LIST;
  const catalogue = data?.catalogue || {};
  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-01T00:00:00+05:30`));
  const calendarDays = useMemo(() => ({
    firstDay: new Date(month.getFullYear(), month.getMonth(), 1).getDay(),
    count: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(),
  }), [month]);

  const runMutation = async (operation, success) => {
    setSaving(true);
    try {
      await operation();
      showToast(success);
      setShowEditor(false);
      retry();
    } catch (mutationError) {
      showToast(mutationError.message || 'Calendar update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const submitEvent = (event) => {
    event.preventDefault();
    const payload = {
      ...form,
      startsAt: toInstitutionalTimestamp(form.startsAt),
      endsAt: toInstitutionalTimestamp(form.endsAt),
    };
    void runMutation(() => getSharedApi().createCalendarEvent(payload), 'Calendar event saved.');
  };

  const toggleVisibility = (event) => {
    void runMutation(
      () => getSharedApi().setCalendarEventVisibility(event.event_id, !event.is_published),
      event.is_published ? 'Calendar event unpublished.' : 'Calendar event published.'
    );
  };

  const cancelEvent = (event) => {
    if (!window.confirm(`Cancel "${event.title}"? This action is recorded by the calendar service.`)) return;
    void runMutation(() => getSharedApi().cancelCalendarEvent(event.event_id), 'Calendar event cancelled.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <header className="shared-page-header">
        <div><h2><CalendarDays size={20} /> Academic Calendar</h2><p>Events authorized for your account.</p></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button type="button" className="btn btn-sm btn-secondary" aria-label="Previous month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
          <strong>{monthLabel}</strong>
          <button type="button" className="btn btn-sm btn-secondary" aria-label="Next month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
          {canManage && <button type="button" className="btn btn-primary" onClick={() => { setForm({ ...formDefaults }); setShowEditor(true); }}><Plus size={16} /> New event</button>}
        </div>
      </header>

      {loading ? <div className="card" role="status">Loading calendar events...</div>
        : error ? <div className="card" role="alert" style={{ color: '#b91c1c' }}>{error.message} <button type="button" className="btn btn-sm btn-secondary" onClick={retry}>Retry</button></div>
          : <section className="card">
            <div className="calendar-days-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px' }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <strong key={day} style={{ textAlign: 'center', padding: '6px' }}>{day}</strong>)}
              {Array.from({ length: calendarDays.firstDay }, (_, index) => <div key={`empty-${index}`} aria-hidden="true" />)}
              {Array.from({ length: calendarDays.count }, (_, index) => {
                const day = index + 1;
                const dayEvents = events.filter((event) => {
                  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(event.starts_at));
                  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
                  return Number(values.day) === day && Number(values.month) === month.getMonth() + 1 && Number(values.year) === month.getFullYear();
                });
                return <div key={day} style={{ minHeight: '86px', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px', overflowWrap: 'anywhere' }}>
                  <strong style={{ fontSize: '12px' }}>{day}</strong>
                  {dayEvents.map((event) => <div key={event.event_id} title={event.title} style={{ marginTop: '5px', padding: '4px', borderRadius: '5px', background: event.is_cancelled ? '#fee2e2' : '#ecfdf5', color: event.is_cancelled ? '#991b1b' : '#065f46', fontSize: '10px' }}>{event.title}{event.is_cancelled ? ' (Cancelled)' : ''}</div>)}
                </div>;
              })}
            </div>
            {!events.length && <p role="status" style={{ marginTop: '16px', color: '#64748b' }}>No events are scheduled in this month.</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
              {events.map((event) => {
                const canManageEvent = role === 'ROLE_ADMIN' || role === 'ROLE_HOD' || event.created_by === user?.id;
                return <article key={event.event_id} style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <div>
                      <strong>{event.title}</strong>
                      <div style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>
                        {formatInstitutionalDateTime(event.starts_at)}{event.ends_at ? ` – ${formatInstitutionalDateTime(event.ends_at)}` : ''} · {event.event_type}
                        {event.location ? ` · ${event.location}` : ''}{event.is_cancelled ? ' · Cancelled' : ''}
                      </div>
                      {event.description && <p style={{ marginTop: '5px', whiteSpace: 'pre-wrap' }}>{event.description}</p>}
                      {event.author_name && <small style={{ color: '#64748b' }}>Posted by {event.author_name}</small>}
                    </div>
                    {canManageEvent && !event.is_cancelled && <div style={{ display: 'flex', gap: '8px' }}>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => toggleVisibility(event)} aria-label={`${event.is_published ? 'Unpublish' : 'Publish'} ${event.title}`}>
                        {event.is_published ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => cancelEvent(event)} aria-label={`Cancel ${event.title}`}><XCircle size={14} /></button>
                    </div>}
                  </div>
                </article>;
              })}
            </div>
          </section>}

      {showEditor && <div className="modal-overlay" onClick={() => !saving && setShowEditor(false)}>
        <section className="modal-content" onClick={(event) => event.stopPropagation()}>
          <header className="modal-header"><h3>Create calendar event</h3></header>
          <form className="modal-body" onSubmit={submitEvent}>
            <label className="form-label">Title<input className="form-input" required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
            <label className="form-label">Event type<select className="form-input" value={form.eventType} onChange={(event) => setForm({ ...form, eventType: event.target.value })}>{CALENDAR_EVENT_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
            <label className="form-label">Audience<select className="form-input" value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value, departmentId: '', classDivisionId: '', offeringId: '' })}>{CONTENT_AUDIENCES.map((audience) => <option key={audience}>{audience}</option>)}</select></label>
            {form.audience === 'DEPARTMENT' && <TargetSelect label="Department" value={form.departmentId} rows={catalogue.departments || EMPTY_LIST} labelOf={(row) => `${row.code} — ${row.name}`} onChange={(value) => setForm({ ...form, departmentId: value })} />}
            {form.audience === 'DIVISION' && <TargetSelect label="Division" value={form.classDivisionId} rows={catalogue.divisions || EMPTY_LIST} labelOf={(row) => row.display_name || row.division_code} onChange={(value) => setForm({ ...form, classDivisionId: value })} />}
            {form.audience === 'SUBJECT' && <TargetSelect label="Subject offering" value={form.offeringId} rows={catalogue.offerings || EMPTY_LIST} labelOf={(row) => `${row.subject?.code || ''} ${row.subject?.name || ''} · ${row.component?.component_type || ''}`} onChange={(value) => setForm({ ...form, offeringId: value })} />}
            <label className="form-label">Academic term<select className="form-input" value={form.academicTermId} onChange={(event) => setForm({ ...form, academicTermId: event.target.value })}><option value="">Not term-specific</option>{(catalogue.terms || EMPTY_LIST).map((term) => <option key={term.id} value={term.id}>{term.name} · {term.status}</option>)}</select></label>
            <div className="grid-2">
              <label className="form-label">Starts (Asia/Kolkata)<input className="form-input" type="datetime-local" required value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} /></label>
              <label className="form-label">Ends (Asia/Kolkata)<input className="form-input" type="datetime-local" required value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} /></label>
            </div>
            <label className="form-label">Location<input className="form-input" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label>
            <label className="form-label">Description<textarea className="form-input" rows="3" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
            <label><input type="checkbox" checked={form.isAllDay} onChange={(event) => setForm({ ...form, isAllDay: event.target.checked })} /> All-day event</label>
            <label><input type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} /> Publish now</label>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setShowEditor(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save event'}</button>
            </div>
          </form>
        </section>
      </div>}
    </div>
  );
}

function TargetSelect({ label, value, rows, labelOf, onChange }) {
  return <label className="form-label">{label}<select className="form-input" required value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">Select {label.toLowerCase()}</option>{rows.map((row) => <option key={row.id} value={row.id}>{labelOf(row)}</option>)}
  </select>{rows.length === 0 && <small role="status">No eligible {label.toLowerCase()} entries are available to this account.</small>}</label>;
}
