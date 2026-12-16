import React, { useMemo, useState } from 'react';
import { Megaphone, Pencil, Plus, Send, Eye, EyeOff } from 'lucide-react';
import { getSharedApi } from '../../../api/shared.js';
import { useAuth } from '../../../context/AuthContext';
import { useNotification } from '../../../context/NotificationContext';
import { toInstitutionalDateTimeInput, toInstitutionalTimestamp } from '../../../lib/institutionalTime.js';
import { CONTENT_AUDIENCES } from '../../../lib/sharedCore.js';
import { useSharedRequest } from '../useSharedRequest.js';

const EMPTY_LIST = [];
const emptyForm = {
  title: '',
  message: '',
  audience: 'COLLEGE',
  departmentId: '',
  classDivisionId: '',
  offeringId: '',
  priority: 'NORMAL',
  isPinned: false,
  isPublished: true,
  expiresAt: '',
};

function announcementFormFrom(record) {
  return {
    ...emptyForm,
    title: record.title || '',
    message: record.message || '',
    audience: record.audience || 'COLLEGE',
    departmentId: record.department_id || '',
    classDivisionId: record.class_division_id || '',
    offeringId: record.subject_offering_id || '',
    priority: record.priority || 'NORMAL',
    isPinned: record.is_pinned === true,
    isPublished: record.is_published === true,
    expiresAt: record.expires_at ? toInstitutionalDateTimeInput(record.expires_at) : '',
  };
}

export function SharedAnnouncementsPage() {
  const { user } = useAuth();
  const { showToast } = useNotification();
  const [query, setQuery] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const role = user?.role;
  const canManage = role !== 'ROLE_STUDENT';
  const requestKey = `${role}:${user?.id || ''}`;
  const load = async () => {
    const api = getSharedApi();
    const [published, managed, catalogue] = await Promise.all([
      api.getMyAnnouncements(100, 0),
      canManage ? api.getManagedAnnouncements(role, user?.id) : Promise.resolve(EMPTY_LIST),
      canManage ? api.getAudienceCatalogue(role, user) : Promise.resolve({ departments: EMPTY_LIST, divisions: EMPTY_LIST, offerings: EMPTY_LIST }),
    ]);
    return { published, managed, catalogue };
  };
  const { data, error, loading, retry } = useSharedRequest(requestKey, load, null);
  const filtered = useMemo(() => (data?.published || []).filter((item) =>
    `${item.title || ''} ${item.message || ''}`.toLowerCase().includes(query.trim().toLowerCase())
  ), [data, query]);
  const departments = data?.catalogue?.departments || EMPTY_LIST;
  const divisions = data?.catalogue?.divisions || EMPTY_LIST;
  const offerings = data?.catalogue?.offerings || EMPTY_LIST;

  const beginCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm });
    setShowEditor(true);
  };

  const beginEdit = (record) => {
    setEditing(record);
    setForm(announcementFormFrom(record));
    setShowEditor(true);
  };

  const runMutation = async (operation, successMessage) => {
    setSaving(true);
    try {
      await operation();
      setShowEditor(false);
      setEditing(null);
      showToast(successMessage);
      retry();
    } catch (mutationError) {
      showToast(mutationError.message || 'Announcement update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const payload = {
      ...form,
      expiresAt: form.expiresAt ? toInstitutionalTimestamp(form.expiresAt) : null,
    };
    void runMutation(
      () => editing
        ? getSharedApi().updateAnnouncement(editing.id, payload)
        : getSharedApi().createAnnouncement(payload),
      editing ? 'Announcement updated.' : 'Announcement created.'
    );
  };

  const toggleVisibility = (record) => {
    const id = record.id || record.announcement_id;
    void runMutation(
      () => getSharedApi().setAnnouncementVisibility(id, !record.is_published),
      record.is_published ? 'Announcement unpublished.' : 'Announcement published.'
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <header className="shared-page-header">
        <div>
          <h2><Megaphone size={20} /> Notice Board</h2>
          <p>Published announcements authorized for your account.</p>
        </div>
        {canManage && <button className="btn btn-primary" type="button" onClick={beginCreate}><Plus size={16} /> New announcement</button>}
      </header>

      {canManage && (data?.managed || []).length > 0 && (
        <section className="card">
          <div className="card-header"><h3 className="card-title">Announcement management</h3></div>
          {(data.managed).map((record) => {
            const canEdit = role === 'ROLE_ADMIN' || role === 'ROLE_HOD' || record.created_by === user?.id;
            return (
              <article key={record.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderTop: '1px solid #e2e8f0', padding: '12px 0' }}>
                <div>
                  <strong>{record.title}</strong>
                  <div style={{ color: '#64748b', fontSize: '12px' }}>{record.audience} · {record.is_published ? 'Published' : 'Draft'}</div>
                </div>
                {canEdit && <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => beginEdit(record)} aria-label={`Edit ${record.title}`}><Pencil size={14} /></button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => toggleVisibility(record)} aria-label={`${record.is_published ? 'Unpublish' : 'Publish'} ${record.title}`}>
                    {record.is_published ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>}
              </article>
            );
          })}
        </section>
      )}

      <input className="form-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search published notices" aria-label="Search announcements" />
      {loading ? <div className="card" role="status">Loading announcements...</div>
        : error ? <div className="card" role="alert" style={{ color: '#b91c1c' }}>{error.message} <button type="button" className="btn btn-sm btn-secondary" onClick={retry}>Retry</button></div>
          : !filtered.length ? <div className="card" role="status">No published announcements match this search.</div>
            : filtered.map((item) => (
              <article className="card" key={item.id || item.announcement_id} style={{ borderLeft: `4px solid ${item.priority === 'URGENT' ? '#ef4444' : '#10b981'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                  <h3>{item.title}</h3>
                  {item.is_pinned && <span className="badge badge-info">Pinned</span>}
                </div>
                <p style={{ whiteSpace: 'pre-wrap', marginTop: '10px' }}>{item.message}</p>
                <small style={{ display: 'block', color: '#64748b', marginTop: '12px' }}>
                  {item.author_name || 'Institution'}{item.author_role ? ` · ${item.author_role}` : ''}{item.published_at ? ` · ${formatDate(item.published_at)}` : ''}
                </small>
              </article>
            ))}

      {showEditor && (
        <div className="modal-overlay" onClick={() => !saving && setShowEditor(false)}>
          <section className="modal-content" onClick={(event) => event.stopPropagation()}>
            <header className="modal-header"><h3>{editing ? 'Edit announcement' : 'Create announcement'}</h3></header>
            <form className="modal-body" onSubmit={handleSubmit}>
              <label className="form-label">Title<input className="form-input" required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
              <label className="form-label">Message<textarea className="form-input" rows="5" required value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} /></label>
              {!editing && <>
                <label className="form-label">Audience
                  <select className="form-input" value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value, departmentId: '', classDivisionId: '', offeringId: '' })}>
                    {CONTENT_AUDIENCES.map((audience) => <option key={audience} value={audience}>{audience}</option>)}
                  </select>
                </label>
                {form.audience === 'DEPARTMENT' && <TargetSelect label="Department" value={form.departmentId} rows={departments} getLabel={(row) => `${row.code} — ${row.name}`} onChange={(value) => setForm({ ...form, departmentId: value })} />}
                {form.audience === 'DIVISION' && <TargetSelect label="Division" value={form.classDivisionId} rows={divisions} getLabel={(row) => row.display_name || row.division_code} onChange={(value) => setForm({ ...form, classDivisionId: value })} />}
                {form.audience === 'SUBJECT' && <TargetSelect label="Subject offering" value={form.offeringId} rows={offerings} getLabel={(row) => `${row.subject?.code || ''} ${row.subject?.name || ''} · ${row.component?.component_type || ''}`} onChange={(value) => setForm({ ...form, offeringId: value })} />}
              </>}
              <label className="form-label">Priority<input className="form-input" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} /></label>
              <label className="form-label">Expires at (Asia/Kolkata)<input className="form-input" type="datetime-local" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} /></label>
              <label><input type="checkbox" checked={form.isPinned} onChange={(event) => setForm({ ...form, isPinned: event.target.checked })} /> Pin announcement</label>
              <label><input type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} /> Publish now</label>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setShowEditor(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}><Send size={14} />{saving ? 'Saving...' : 'Save'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function TargetSelect({ label, value, rows, getLabel, onChange }) {
  return (
    <label className="form-label">{label}
      <select className="form-input" required value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Select {label.toLowerCase()}</option>
        {rows.map((row) => <option key={row.id} value={row.id}>{getLabel(row)}</option>)}
      </select>
      {rows.length === 0 && <small role="status">No eligible {label.toLowerCase()} entries are available to this account.</small>}
    </label>
  );
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}
