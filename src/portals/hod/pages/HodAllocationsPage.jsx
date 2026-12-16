import React, { useState } from 'react';
import { getHodApi } from '../../../api/hod';
import { useAuth } from '../../../context/AuthContext';
import { useHodRequest } from '../useHodRequest';
import { HodEmpty, HodError, HodHeader, HodLoading } from './HodPageStates';

export function HodAllocationsPage() {
  const { account } = useAuth();
  const [termId, setTermId] = useState('');
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionResult, setActionResult] = useState(null);
  const [exceptionalForm, setExceptionalForm] = useState({
    offeringId: '',
    facultyId: '',
    replacesAllocationId: '',
    reason: '',
  });
  const { data, error, loading, retry } = useHodRequest(async () => {
    const api = getHodApi();
    const catalogue = await api.getAcademicCatalogue(account?.department_id);
    const selectedTermId = termId || catalogue.terms.find((term) => term.status === 'ACTIVE')?.id
      || catalogue.terms.find((term) => term.status === 'SELECTION_OPEN')?.id || '';
    if (!selectedTermId) return {
      catalogue,
      selectedTermId,
      requests: [],
      approvedRequests: [],
      rejectedRequests: [],
      allocations: [],
      exceptional: [],
      offerings: [],
      faculty: [],
    };
    const [requests, approvedRequests, rejectedRequests, allocations, exceptional, offerings, faculty] = await Promise.all([
      api.getDepartmentSelectionRequests(selectedTermId, 'PENDING'),
      api.getDepartmentSelectionRequests(selectedTermId, 'APPROVED'),
      api.getDepartmentSelectionRequests(selectedTermId, 'REJECTED'),
      api.getDepartmentFacultyAllocations(selectedTermId),
      api.getExceptionalAllocations(selectedTermId),
      api.getDepartmentOfferings(selectedTermId),
      api.getDepartmentFaculty(),
    ]);
    return { catalogue, selectedTermId, requests, approvedRequests, rejectedRequests, allocations, exceptional, offerings, faculty };
  }, `hod-allocations:${account?.department_id}:${termId}`);

  const review = async (item, decision, kind) => {
    let note = '';
    if (decision === 'REJECTED') {
      note = window.prompt('Enter the rejection reason:') || '';
      if (!note.trim()) return;
    }
    if (!window.confirm(`${decision === 'APPROVED' ? 'Approve' : 'Reject'} this ${kind === 'selection' ? 'faculty selection' : 'exceptional allocation'}?`)) return;
    setBusy(item.request_id);
    setActionError('');
    setActionResult(null);
    try {
      const api = getHodApi();
      const response = kind === 'selection'
        ? await api.reviewFacultySelection(item.request_id, decision, note)
        : await api.reviewExceptionalAllocation(item.request_id, decision, note);
      setActionResult({ kind, response });
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Allocation review failed.');
    } finally {
      setBusy('');
    }
  };

  const revoke = async (allocation) => {
    const reason = window.prompt('Enter the reason for revoking this allocation:') || '';
    if (!reason.trim()) return;
    if (!window.confirm('Revoke this active teaching allocation?')) return;
    setBusy(allocation.allocation_id);
    setActionError('');
    setActionResult(null);
    try {
      await getHodApi().revokeFacultyAllocation(allocation.allocation_id, reason);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Allocation revocation failed.');
    } finally {
      setBusy('');
    }
  };

  const submitExceptionalRequest = async (event) => {
    event.preventDefault();
    const selectedFaculty = candidates.find((candidate) => candidate.faculty_id === exceptionalForm.facultyId);
    const selectedOffering = eligibleOfferings.find((offering) => offering.offering_id === exceptionalForm.offeringId);
    if (!selectedFaculty || !selectedOffering) return;
    const crossDepartment = selectedFaculty.home_department_id !== account?.department_id;
    const description = crossDepartment
      ? 'This request records the offering department HOD approval and remains pending for the faculty member’s home-department HOD. No allocation is created until that approval.'
      : 'The contract records the offering department HOD approval and creates the allocation immediately for a same-department faculty member.';
    if (!window.confirm(`${description}\n\nSubmit this exceptional allocation request?`)) return;
    setBusy('exceptional-request');
    setActionError('');
    setActionResult(null);
    try {
      const response = await getHodApi().requestExceptionalAllocation(
        selectedFaculty.faculty_id,
        selectedOffering.offering_id,
        exceptionalForm.reason,
        exceptionalForm.replacesAllocationId || null
      );
      setActionResult({ kind: 'exceptional-request', response });
      setExceptionalForm((previous) => ({ ...previous, reason: '' }));
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'Exceptional allocation request failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <HodLoading label="Loading department allocations..." />;
  if (error && !data) return <HodError error={error} retry={retry} />;
  const terms = data?.catalogue?.terms || [];
  const selectedTerm = terms.find((term) => term.id === (termId || data?.selectedTermId));
  const requests = data?.requests || [];
  const exceptional = data?.exceptional || [];
  const allocations = data?.allocations || [];
  const eligibleOfferings = (data?.offerings || []).filter((offering) => (
    offering.is_active && offering.component_active && offering.subject_active && offering.division_active
  ));
  const facultyById = new Map();
  for (const member of data?.faculty || []) {
    facultyById.set(member.user_id, {
      faculty_id: member.user_id,
      full_name: member.full_name,
      employee_number: member.employee_number,
      home_department_id: account?.department_id,
      source: 'Approved faculty in this department',
    });
  }
  for (const allocation of allocations) {
    if (allocation.status === 'ACTIVE' && !facultyById.has(allocation.faculty_id)) {
      facultyById.set(allocation.faculty_id, {
        faculty_id: allocation.faculty_id,
        full_name: allocation.faculty_name,
        employee_number: allocation.employee_number,
        home_department_id: allocation.home_department_id,
        source: 'Faculty with an active allocation in this department',
      });
    }
  }
  for (const request of requests) {
    if (!facultyById.has(request.faculty_id)) {
      facultyById.set(request.faculty_id, {
        faculty_id: request.faculty_id,
        full_name: request.faculty_name,
        employee_number: request.employee_number,
        home_department_id: request.home_department_id,
        source: 'Faculty with a pending selection in this department',
      });
    }
  }
  const candidates = [...facultyById.values()];
  const activeOfferAllocation = allocations.filter((allocation) => (
    allocation.offering_id === exceptionalForm.offeringId && allocation.status === 'ACTIVE'
  ));
  const replacementAllocations = allocations.filter((allocation) => (
    allocation.offering_id === exceptionalForm.offeringId && ['ACTIVE', 'REVOKED'].includes(allocation.status)
  ));
  const replacementAllocation = replacementAllocations.find((allocation) => (
    allocation.allocation_id === exceptionalForm.replacesAllocationId
  ));
  const eligibleFaculty = candidates.filter((candidate) => (
    !requests.some((request) => request.faculty_id === candidate.faculty_id
      && request.offering_id === exceptionalForm.offeringId)
      && !activeOfferAllocation.some((allocation) => allocation.faculty_id === candidate.faculty_id)
      && (!replacementAllocation || replacementAllocation.faculty_id !== candidate.faculty_id)
  ));
  const canInitiateExceptional = selectedTerm?.status === 'ACTIVE'
    && selectedTerm.academic_year?.is_active === true;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <HodHeader title="Teaching allocations" description="Cross-department requests preserve each department's separate HOD approval; historical allocations are read-only." >
        <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => {
          setTermId(event.target.value);
          setExceptionalForm({ offeringId: '', facultyId: '', replacesAllocationId: '', reason: '' });
          setActionResult(null);
        }} aria-label="Academic term">
          <option value="">Select term</option>
          {terms.map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name} ({term.status})</option>)}
        </select>
      </HodHeader>
      {error && <HodError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      {actionResult && <AllocationActionResult {...actionResult} />}
      {!data?.selectedTermId && <HodEmpty>No academic terms are configured.</HodEmpty>}
      <section className="card">
        <HodHeader title="Pending faculty selections" description="Partial approvals remain pending and are not listed as allocations; final status and allocation creation come from the RPC response." />
        {!requests.length ? <HodEmpty>No pending faculty selection requests for this term.</HodEmpty>
          : requests.map((item) => (
            <article key={item.request_id} style={recordStyle}>
              <strong>{item.faculty_name} · {item.employee_number || 'Employee number unavailable'}</strong>
              <p>{item.subject_code} · {item.subject_name} · {item.component_type}</p>
              <p>{item.program} · Semester {item.semester} · {item.division}</p>
              <p>{item.home_department} → {item.offering_department}{item.is_cross_department ? ' · Cross-department' : ''}</p>
              {item.request_note && <p>Request: {item.request_note}</p>}
              <small>Submitted {formatDate(item.submitted_at)} · {selectionStatus(item)}</small>
              {item.rejection_reason && <p>Rejection: {item.rejection_reason}</p>}
              {item.can_review && item.request_status === 'PENDING' && <ReviewActions busy={busy === item.request_id} onReview={(decision) => review(item, decision, 'selection')} />}
              {!item.can_review && <p><small>This HOD does not have an approval action for this request.</small></p>}
            </article>
          ))}
      </section>
      <section className="card">
        <HodHeader title="Finalized faculty selection reviews" description="Approved and rejected requests are queried by their actual backend status." />
        {!(data?.approvedRequests?.length || data?.rejectedRequests?.length) ? <HodEmpty>No finalized faculty selection reviews are recorded for this term.</HodEmpty>
          : [...(data.approvedRequests || []), ...(data.rejectedRequests || [])].map((item) => (
            <article key={item.request_id} style={recordStyle}>
              <strong>{item.faculty_name} · {item.subject_code} · {item.subject_name}</strong>
              <p>{item.program} · Semester {item.semester} · {item.division} · {item.home_department} → {item.offering_department}</p>
              <p>Status: {item.request_status === 'APPROVED' ? 'Final approval' : 'Rejected'}</p>
              {item.rejection_reason && <p>Reason: {item.rejection_reason}</p>}
              <small>Reviewed {formatDate(item.reviewed_at)}</small>
            </article>
          ))}
      </section>
      <section className="card">
        <HodHeader title="Initiate exceptional allocation" description="The RPC validates faculty, active offering/term, replacement eligibility and department approvals. It creates any allocation itself." />
        {!canInitiateExceptional ? <HodEmpty>Exceptional allocations can only be initiated during an ACTIVE term in an active academic year.</HodEmpty>
          : !eligibleOfferings.length ? <HodEmpty>No active department offerings are available in this term.</HodEmpty>
            : <form onSubmit={submitExceptionalRequest} style={formGrid}>
              <label>Active subject offering
                <select className="form-select" required value={exceptionalForm.offeringId} onChange={(event) => setExceptionalForm({ offeringId: event.target.value, facultyId: '', replacesAllocationId: '', reason: '' })}>
                  <option value="">Select an offering</option>
                  {eligibleOfferings.map((offering) => <option key={offering.offering_id} value={offering.offering_id}>{offering.subject_code} · {offering.component_type} · {offering.division}</option>)}
                </select>
              </label>
              <label>Approved faculty
                <select className="form-select" required value={exceptionalForm.facultyId} onChange={(event) => setExceptionalForm({ ...exceptionalForm, facultyId: event.target.value })}>
                  <option value="">Select faculty</option>
                  {eligibleFaculty.map((candidate) => <option key={candidate.faculty_id} value={candidate.faculty_id}>{candidate.full_name} · {candidate.employee_number || candidate.source} · {candidate.home_department_id === account?.department_id ? 'Same department' : 'Cross-department candidate'}</option>)}
                </select>
              </label>
              <label>Replace allocation (optional)
                <select className="form-select" value={exceptionalForm.replacesAllocationId} onChange={(event) => setExceptionalForm({ ...exceptionalForm, replacesAllocationId: event.target.value })}>
                  <option value="">No replacement</option>
                  {replacementAllocations.map((allocation) => <option key={allocation.allocation_id} value={allocation.allocation_id}>{allocation.faculty_name} · {allocation.status}</option>)}
                </select>
              </label>
              <label>Reason (required, up to 1,000 characters)
                <textarea className="form-textarea" required maxLength={1000} value={exceptionalForm.reason} onChange={(event) => setExceptionalForm({ ...exceptionalForm, reason: event.target.value })} />
              </label>
              <button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !exceptionalForm.offeringId || !exceptionalForm.facultyId}>
                Submit exceptional request
              </button>
              <p style={{ color: '#64748b', fontSize: '12px' }}>
                Faculty choices include the approved department directory and faculty from this department's active allocations or pending selection requests. The RPC revalidates account eligibility and cross-department authority.
              </p>
            </form>}
      </section>
      <section className="card">
        <HodHeader title="Exceptional allocation requests" description="Only authorized requests that can be reviewed are actionable." />
        {!exceptional.length ? <HodEmpty>No exceptional allocation requests for this term.</HodEmpty>
          : exceptional.map((item) => (
            <article key={item.request_id} style={recordStyle}>
              <strong>{item.faculty_name} · {item.subject_code} · {item.subject_name}</strong>
              <p>{item.component_type} · {item.program || ''} · {item.division}</p>
              <p>Department: {item.home_department_id === account?.department_id ? 'Your department' : 'Other department'} · Status: {item.status}</p>
              <p>{item.reason}</p>
              {item.rejection_reason && <p>Review: {item.rejection_reason}</p>}
              <small>Submitted {formatDate(item.submitted_at)} · Finalized {formatDate(item.finalized_at)}</small>
              {item.can_review && item.status === 'PENDING' && <ReviewActions busy={busy === item.request_id} onReview={(decision) => review(item, decision, 'exceptional')} />}
            </article>
          ))}
      </section>
      <section className="card">
        <HodHeader title="Department allocation history" description="COMPLETED and REVOKED records are displayed as read-only; only active rows offer the authorized revoke action." />
        {!allocations.length ? <HodEmpty>No faculty allocations are recorded for this term.</HodEmpty>
          : allocations.map((item) => (
            <article key={item.allocation_id} style={recordStyle}>
              <strong>{item.faculty_name} · {item.subject_code} · {item.subject_name}</strong>
              <p>{item.component_type} · {item.program} · Semester {item.semester} · {item.division}</p>
              <p>{item.is_cross_department ? 'Cross-department allocation' : 'Department allocation'} · Status: {item.status}</p>
              <small>Allocated {formatDate(item.allocated_at)} · Ended {formatDate(item.ended_at)} · Locked {formatDate(item.locked_at)}</small>
              {item.revocation_reason && <p>Revocation reason: {item.revocation_reason}</p>}
              {item.status === 'ACTIVE' && <button className="btn btn-sm btn-secondary" type="button" disabled={Boolean(busy)} onClick={() => revoke(item)}>Revoke allocation</button>}
            </article>
          ))}
      </section>
    </div>
  );
}

function selectionStatus(item) {
  if (item.request_status === 'REJECTED' || item.my_approval_status === 'REJECTED') return 'Rejected';
  if (item.request_status === 'APPROVED') return 'Final approval';
  if (item.my_approval_status === 'APPROVED') return 'Partially approved · awaiting the other department';
  if (item.can_review) return 'Pending this department’s approval';
  return 'Pending approval';
}

function AllocationActionResult({ kind, response }) {
  const title = kind === 'selection' ? 'Faculty selection review response'
    : kind === 'exceptional' ? 'Exceptional allocation review response'
      : 'Exceptional allocation request response';
  const status = response.status;
  const detail = response.allocation_created
    ? `Allocation created by the backend${response.allocation_id ? ` (${response.allocation_id})` : ''}.`
    : status === 'PENDING'
      ? `Approval pending: ${response.received_approvals} of ${response.required_approvals} required approvals received. No allocation has been created.`
      : 'No allocation was created.';
  return <section role="status" className="card">
    <strong>{title}: {status}</strong>
    <p>{detail}</p>
    <small>Request ID: {response.request_id}</small>
  </section>;
}

function ReviewActions({ busy, onReview }) {
  return <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
    <button className="btn btn-sm btn-primary" type="button" disabled={busy} onClick={() => onReview('APPROVED')}>Approve</button>
    <button className="btn btn-sm btn-secondary" type="button" disabled={busy} onClick={() => onReview('REJECTED')}>Reject</button>
  </div>;
}

const recordStyle = { borderBottom: '1px solid #e2e8f0', padding: '12px 0', display: 'grid', gap: '4px' };
const formGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginTop: '12px', alignItems: 'end' };

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
