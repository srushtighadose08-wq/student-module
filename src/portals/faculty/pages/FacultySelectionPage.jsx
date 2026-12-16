import React, { useMemo, useState } from 'react';
import { getFacultyApi } from '../../../api/faculty';
import { useFacultyRequest } from '../useFacultyRequest';
import { FacultyEmpty, FacultyError, FacultyHeader, FacultyLoading } from './FacultyPageStates';

export function FacultySelectionPage() {
  const [termId, setTermId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [programFilter, setProgramFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [requestNote, setRequestNote] = useState('');
  const [busyOfferingId, setBusyOfferingId] = useState('');
  const [actionError, setActionError] = useState('');
  const { data, error, loading, retry } = useFacultyRequest(async () => {
    const api = getFacultyApi();
    const [terms, departments] = await Promise.all([api.getAcademicTerms(), api.getDepartments()]);
    const selectedTermId = termId || terms.find((term) => term.status === 'SELECTION_OPEN')?.id
      || terms.find((term) => term.status === 'ACTIVE')?.id || '';
    const [offerings, selections] = selectedTermId
      ? await Promise.all([
        api.getAvailableOfferings(selectedTermId, departmentId || null),
        api.getMyFacultySelections(selectedTermId),
      ])
      : [[], []];
    return { terms, departments, selectedTermId, offerings, selections };
  }, `faculty-selections:${termId}:${departmentId}`);

  const filteredOfferings = useMemo(() => (data?.offerings || []).filter((offering) => (
    (programFilter === 'ALL' || offering.program === programFilter)
    && (semesterFilter === 'ALL' || String(offering.semester) === semesterFilter)
  )), [data, programFilter, semesterFilter]);
  const programs = [...new Set((data?.offerings || []).map((offering) => offering.program).filter(Boolean))];
  const semesters = [...new Set((data?.offerings || []).map((offering) => String(offering.semester)).filter(Boolean))].sort((a, b) => Number(a) - Number(b));

  const submit = async (offering) => {
    if (offering.has_pending_request || offering.has_active_allocation) return;
    setBusyOfferingId(offering.offering_id);
    setActionError('');
    try {
      await getFacultyApi().submitFacultySelection(offering.offering_id, requestNote);
      setRequestNote('');
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The subject request was not submitted.');
    } finally {
      setBusyOfferingId('');
    }
  };

  const cancel = async (selection) => {
    if (!selection.can_cancel) return;
    if (!window.confirm('Cancel this pending subject-selection request?')) return;
    setBusyOfferingId(selection.request_id);
    setActionError('');
    try {
      await getFacultyApi().cancelFacultySelection(selection.request_id);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The request could not be cancelled.');
    } finally {
      setBusyOfferingId('');
    }
  };

  if (loading && !data) return <FacultyLoading label="Loading available faculty selections..." />;
  if (error && !data) return <FacultyError error={error} retry={retry} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <FacultyHeader title="Subject selection" description="Requests are subject to selection windows and HOD approvals for cross-department teaching.">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => setTermId(event.target.value)} aria-label="Academic term">
            {(data?.terms || []).length === 0 && <option value="">No eligible terms</option>}
            {(data?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name} ({term.status})</option>)}
          </select>
          <select className="form-select" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} aria-label="Department filter">
            <option value="">All departments</option>
            {(data?.departments || []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
        </div>
      </FacultyHeader>
      {error && <FacultyError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}

      <section className="card">
        <FacultyHeader title="Available offerings" description="Select the teaching component and division you are requesting." />
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' }}>
          <select className="form-select" value={programFilter} onChange={(event) => setProgramFilter(event.target.value)} aria-label="Program filter">
            <option value="ALL">All programs</option>
            {programs.map((program) => <option key={program} value={program}>{program}</option>)}
          </select>
          <select className="form-select" value={semesterFilter} onChange={(event) => setSemesterFilter(event.target.value)} aria-label="Semester filter">
            <option value="ALL">All semesters</option>
            {semesters.map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}
          </select>
        </div>
        <label style={{ display: 'block', marginBottom: '12px' }}>
          Request note (optional)
          <textarea className="form-textarea" maxLength={1000} value={requestNote} onChange={(event) => setRequestNote(event.target.value)} />
        </label>
        {!data?.selectedTermId ? <FacultyEmpty>No selection-open or active academic terms are configured.</FacultyEmpty>
          : filteredOfferings.length === 0 ? <FacultyEmpty>No available offerings match these filters.</FacultyEmpty>
            : <div style={{ display: 'grid', gap: '10px' }}>
              {filteredOfferings.map((offering) => {
                const disabled = offering.has_pending_request || offering.has_active_allocation || busyOfferingId === offering.offering_id;
                return (
                  <article className="card" key={offering.offering_id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                      <div>
                        <strong>{offering.subject_code} · {offering.subject_name}</strong>
                        <div style={{ color: '#64748b', fontSize: '13px', marginTop: '4px' }}>
                          {offering.component_type} · {offering.department} · {offering.program}, semester {offering.semester} · {offering.division}
                        </div>
                      </div>
                      <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => submit(offering)}>
                        {offering.has_active_allocation ? 'Already allocated' : offering.has_pending_request ? 'Request pending' : busyOfferingId === offering.offering_id ? 'Submitting…' : 'Request allocation'}
                      </button>
                    </div>
                    {offering.is_cross_department && <span className="badge badge-info" style={{ marginTop: '8px', display: 'inline-block' }}>Cross-department request · HOD approval required</span>}
                  </article>
                );
              })}
            </div>}
      </section>

      <section className="card">
        <FacultyHeader title="My requests" description="Approval progress and backend eligibility determine whether a request can be cancelled." />
        {!data?.selections?.length ? <FacultyEmpty>No selection requests for this term.</FacultyEmpty>
          : <div style={{ display: 'grid', gap: '10px', marginTop: '12px' }}>
            {data.selections.map((selection) => (
              <article className="card" key={selection.request_id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <div>
                    <strong>{selection.subject_code} · {selection.subject_name} · {selection.component_type}</strong>
                    <p style={{ color: '#64748b', fontSize: '13px' }}>{selection.program}, semester {selection.semester} · {selection.division} · {selection.status}</p>
                    {selection.request_note && <p>{selection.request_note}</p>}
                    {selection.rejection_reason && <p role="alert" style={{ color: '#b91c1c' }}>Reason: {selection.rejection_reason}</p>}
                    {Array.isArray(selection.approvals) && selection.approvals.map((approval) => (
                      <p key={`${selection.request_id}:${approval.department_id}`} style={{ color: '#64748b', fontSize: '12px' }}>
                        {approval.department}: {approval.status}{approval.review_note ? ` · ${approval.review_note}` : ''}
                      </p>
                    ))}
                  </div>
                  {selection.can_cancel && (
                    <button type="button" className="btn btn-sm btn-secondary" disabled={busyOfferingId === selection.request_id} onClick={() => cancel(selection)}>
                      Cancel pending request
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>}
      </section>
    </div>
  );
}
