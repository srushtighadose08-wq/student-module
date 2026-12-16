import React, { useEffect, useMemo, useState } from 'react';
import { getAdminApi } from '../../../api/admin';
import {
  formatInstitutionalDateTime,
  getNextAcademicTermStatus,
  getSelectionWindowState,
  toInstitutionalDateTimeInput,
} from '../../../lib/adminCore';
import { useAdminRequest } from '../useAdminRequest';
import { AdminEmpty, AdminError, AdminHeader, AdminLoading, AdminRecords, formGrid } from './AdminPageStates';

export function AdminAcademicYearsPage() {
  const { data: years, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getAcademicManagement(),
    'admin-academic-years'
  );
  const [form, setForm] = useState({ name: '', startDate: '', endDate: '' });
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');

  const createYear = async (event) => {
    event.preventDefault();
    setBusy('create');
    setActionError('');
    setMessage('');
    try {
      const id = await getAdminApi().createAcademicYear(form);
      setForm({ name: '', startDate: '', endDate: '' });
      setMessage(`Academic year created: ${id}`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Academic year creation failed.');
    } finally {
      setBusy('');
    }
  };

  const activateYear = async (year) => {
    if (!window.confirm(`Activate ${year.name}? Only one academic year may be active. Another academic year with an open term can prevent activation.`)) return;
    setBusy(year.academic_year_id);
    setActionError('');
    setMessage('');
    try {
      const id = await getAdminApi().activateAcademicYear(year.academic_year_id);
      setMessage(`Academic year activated: ${id}`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Academic year activation failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !years) return <AdminLoading label="Loading academic years..." />;
  if (error && !years) return <AdminError error={error} retry={retry} />;

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Academic years" description="Years are created inactive. Activation is an authorized lifecycle RPC; direct table writes are not permitted." />
      {error && <AdminError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {message && <div role="status" className="alert alert-success">{message}</div>}
      <section className="card">
        <h3>Create an academic year</h3>
        <p style={{ marginTop: '5px', color: '#64748b', fontSize: '13px' }}>Name: 3–50 characters. Dates must be valid and the end date must follow the start date. Overlapping years are rejected by the backend.</p>
        <form onSubmit={createYear} style={formGrid}>
          <label>Academic year name<input className="form-input" required minLength={3} maxLength={50} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Start date<input className="form-input" required type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></label>
          <label>End date<input className="form-input" required type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} /></label>
          <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>{busy === 'create' ? 'Creating…' : 'Create academic year'}</button>
        </form>
      </section>
      <AdminRecords title="Academic year history" items={years || []} emptyText="No academic years have been configured."
        render={(year) => (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <strong>{year.name}{year.is_active ? ' · Active' : ''}</strong>
              <p style={{ color: '#64748b', fontSize: '13px' }}>{year.start_date} – {year.end_date} · {year.terms?.length || 0} terms</p>
            </div>
            {!year.is_active && <button className="btn btn-secondary" type="button" disabled={Boolean(busy)} onClick={() => activateYear(year)}>
              {busy === year.academic_year_id ? 'Activating…' : 'Activate'}
            </button>}
          </div>
        )} />
    </div>
  );
}

const TRANSITION_PREREQUISITES = {
  SELECTION_OPEN: 'The academic year must be active, this term’s selection window must currently be open, and no other term may be open.',
  ACTIVE: 'The academic year must be active, the selection window must be closed, and all faculty selection requests must be resolved.',
  COMPLETED: 'The backend will cancel unresolved selection requests and mark active faculty allocations completed.',
  ARCHIVED: 'Only a completed term can be archived.',
};

function flattenTerms(years = []) {
  return years.flatMap((year) => (year.terms || []).map((term) => ({ ...term, academic_year: year })));
}

export function AdminAcademicTermsPage() {
  const { data: years, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getAcademicManagement(),
    'admin-academic-terms'
  );
  const [form, setForm] = useState({
    academicYearId: '',
    name: '',
    termType: 'ODD',
    startDate: '',
    endDate: '',
    selectionOpenAt: '',
    selectionCloseAt: '',
  });
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');

  const terms = useMemo(() => flattenTerms(years || []), [years]);

  const createTerm = async (event) => {
    event.preventDefault();
    const academicYear = years?.find((year) => year.academic_year_id === form.academicYearId);
    setBusy('create');
    setActionError('');
    setMessage('');
    try {
      const id = await getAdminApi().createAcademicTerm({
        ...form,
        academicYearId: academicYear?.academic_year_id,
        academicYear: academicYear && {
          id: academicYear.academic_year_id,
          start_date: academicYear.start_date,
          end_date: academicYear.end_date,
        },
      });
      setMessage(`Academic term created in PLANNED state: ${id}`);
      setForm({ ...form, name: '', startDate: '', endDate: '', selectionOpenAt: '', selectionCloseAt: '' });
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Academic term creation failed.');
    } finally {
      setBusy('');
    }
  };

  const advanceTerm = async (term) => {
    const nextStatus = getNextAcademicTermStatus(term.status);
    if (!nextStatus) return;
    if (!window.confirm(`Move ${term.name} from ${term.status} to ${nextStatus}?\n\n${TRANSITION_PREREQUISITES[nextStatus]}`)) return;
    setBusy(term.academic_term_id);
    setActionError('');
    setMessage('');
    try {
      const result = await getAdminApi().transitionAcademicTerm(term.academic_term_id, term.status, nextStatus);
      const outcome = result.changed
        ? `Term moved to ${result.status}. Cancelled requests: ${result.cancelled_requests ?? 0}; completed allocations: ${result.completed_allocations ?? 0}.`
        : `Backend reports that the term remains ${result.status}.`;
      setMessage(outcome);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Academic term transition failed. Review the backend lifecycle prerequisites and refresh the term state.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !years) return <AdminLoading label="Loading academic terms..." />;
  if (error && !years) return <AdminError error={error} retry={retry} />;

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Academic terms" description="Term type is ODD or EVEN. Terms must fit within the selected academic year; overlap restrictions are enforced by the database." />
      {error && <AdminError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {message && <div role="status" className="alert alert-success">{message}</div>}
      <section className="card">
        <h3>Create a term</h3>
        {!years?.length ? <AdminEmpty>Create an academic year before adding a term.</AdminEmpty>
          : <form onSubmit={createTerm} style={formGrid}>
            <label>Academic year<select className="form-select" required value={form.academicYearId} onChange={(event) => setForm({ ...form, academicYearId: event.target.value })}>
              <option value="">Select a year</option>
              {years.map((year) => <option key={year.academic_year_id} value={year.academic_year_id}>{year.name} ({year.start_date}–{year.end_date})</option>)}
            </select></label>
            <label>Term name<input className="form-input" required minLength={2} maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
            <label>Term type<select className="form-select" value={form.termType} onChange={(event) => setForm({ ...form, termType: event.target.value })}><option value="ODD">ODD</option><option value="EVEN">EVEN</option></select></label>
            <label>Start date<input className="form-input" required type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></label>
            <label>End date<input className="form-input" required type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} /></label>
            <label>Selection opens (Asia/Kolkata, optional)<input className="form-input" type="datetime-local" value={form.selectionOpenAt} onChange={(event) => setForm({ ...form, selectionOpenAt: event.target.value })} /></label>
            <label>Selection closes (Asia/Kolkata, optional)<input className="form-input" type="datetime-local" value={form.selectionCloseAt} onChange={(event) => setForm({ ...form, selectionCloseAt: event.target.value })} /></label>
            <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>{busy === 'create' ? 'Creating…' : 'Create planned term'}</button>
          </form>}
      </section>
      <AdminRecords title="Academic term lifecycle" items={terms} emptyText="No academic terms have been configured."
        render={(term) => {
          const nextStatus = getNextAcademicTermStatus(term.status);
          return (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <strong>{term.academic_year?.name} · {term.name} ({term.term_type}) · {term.status}</strong>
                <p style={{ color: '#64748b', fontSize: '13px' }}>{term.start_date} – {term.end_date}</p>
                <p style={{ color: '#64748b', fontSize: '12px' }}>
                  Selection: {formatInstitutionalDateTime(term.selection_open_at)} – {formatInstitutionalDateTime(term.selection_close_at)}
                </p>
                <p style={{ color: '#64748b', fontSize: '12px' }}>{TRANSITION_PREREQUISITES[nextStatus] || 'No later transition is supported.'}</p>
              </div>
              {nextStatus && <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => advanceTerm(term)}>
                {busy === term.academic_term_id ? 'Transitioning…' : `Advance to ${nextStatus}`}
              </button>}
            </div>
          );
        }} />
      <section className="card">
        <strong>Pending faculty selection prerequisite</strong>
        <p style={{ color: '#64748b', marginTop: '5px' }}>The Admin contract does not authorize the HOD-only pending selection request RPC. When a term transition requires all requests resolved, the backend enforces that requirement and its error is shown here.</p>
      </section>
    </div>
  );
}

export function AdminSelectionWindowsPage() {
  const { data: years, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getAcademicManagement(),
    'admin-selection-windows'
  );
  const terms = useMemo(() => flattenTerms(years || []), [years]);
  const configurableTerms = terms.filter((term) => ['PLANNED', 'SELECTION_OPEN'].includes(term.status));
  const [termId, setTermId] = useState('');
  const [openAt, setOpenAt] = useState('');
  const [closeAt, setCloseAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');
  const term = configurableTerms.find((item) => item.academic_term_id === termId);

  useEffect(() => {
    if (!configurableTerms.some((item) => item.academic_term_id === termId)) {
      setTermId(configurableTerms[0]?.academic_term_id || '');
    }
  }, [termId, configurableTerms]);

  useEffect(() => {
    setOpenAt(toInstitutionalDateTimeInput(term?.selection_open_at));
    setCloseAt(toInstitutionalDateTimeInput(term?.selection_close_at));
  }, [term?.academic_term_id, term?.selection_open_at, term?.selection_close_at]);

  const saveWindow = async (event) => {
    event.preventDefault();
    if (!term) return;
    setBusy(true);
    setActionError('');
    setMessage('');
    try {
      const id = await getAdminApi().configureSelectionWindow({
        termId: term.academic_term_id,
        status: term.status,
        openAt,
        closeAt,
        currentOpenAt: term.selection_open_at,
        currentCloseAt: term.selection_close_at,
      });
      setMessage(`Selection window saved for term ${id}.`);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Selection-window update failed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !years) return <AdminLoading label="Loading faculty selection windows..." />;
  if (error && !years) return <AdminError error={error} retry={retry} />;

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Faculty selection windows" description="Selection timestamps are entered and displayed in Asia/Kolkata. Browser time is not used to transition terms." />
      {error && <AdminError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {message && <div role="status" className="alert alert-success">{message}</div>}
      <section className="card">
        {!configurableTerms.length ? <AdminEmpty>No PLANNED or SELECTION_OPEN terms are available for window configuration.</AdminEmpty>
          : <form onSubmit={saveWindow} style={formGrid}>
            <label>Academic term<select className="form-select" value={termId} onChange={(event) => setTermId(event.target.value)}>
              {configurableTerms.map((item) => <option key={item.academic_term_id} value={item.academic_term_id}>{item.academic_year?.name} · {item.name} · {item.status}</option>)}
            </select></label>
            <label>Opening date and time<input className="form-input" required type="datetime-local" value={openAt} disabled={term?.status === 'SELECTION_OPEN'} onChange={(event) => setOpenAt(event.target.value)} /></label>
            <label>Closing date and time<input className="form-input" required type="datetime-local" value={closeAt} onChange={(event) => setCloseAt(event.target.value)} /></label>
            <button type="submit" className="btn btn-primary" disabled={busy || !term}>{busy ? 'Saving…' : 'Save selection window'}</button>
            {term?.status === 'SELECTION_OPEN' && <p style={{ gridColumn: '1 / -1', color: '#64748b', fontSize: '12px' }}>The opening time is fixed after selection begins; the closing time may only be extended.</p>}
          </form>}
      </section>
      <AdminRecords title="Configured and historical windows" items={terms} emptyText="No academic terms have been configured."
        render={(item) => {
          const state = getSelectionWindowState(item);
          return (
            <>
              <strong>{item.academic_year?.name} · {item.name} · {item.status}</strong>
              <p style={{ color: '#64748b', fontSize: '13px' }}>
                {formatInstitutionalDateTime(item.selection_open_at)} – {formatInstitutionalDateTime(item.selection_close_at)}
              </p>
              <p style={{ color: '#64748b', fontSize: '12px' }}>
                Window: {state === 'OPEN' ? 'Open according to the backend' : state.replace(/_/g, ' ').toLowerCase()}
              </p>
            </>
          );
        }} />
      <p style={{ color: '#64748b', fontSize: '12px' }}>After a window opens, the backend prevents changing its opening time and prevents shortening its closing time. The server remains authoritative for whether selection is open.</p>
    </div>
  );
}
