import React, { useMemo, useState } from 'react';
import { getAdminApi } from '../../../api/admin';
import { filterAdminDepartments, filterAdminPrograms, getProgramSemesters } from '../../../lib/adminCore';
import { useAdminRequest } from '../useAdminRequest';
import { AdminEmpty, AdminError, AdminHeader, AdminLoading, AdminRecords } from './AdminPageStates';

export function AdminDepartmentsPage() {
  const { data, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getDirectoryCatalogue(),
    'admin-departments'
  );
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const departments = useMemo(() => filterAdminDepartments(data?.departments || [], search, status), [data, search, status]);

  if (loading && !data) return <AdminLoading label="Loading the department directory..." />;
  if (error && !data) return <AdminError error={error} retry={retry} />;

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Department directory" description="Read-only records from the departments table under authenticated RLS. No department mutation RPC is defined." />
      {error && <AdminError error={error} retry={retry} />}
      <div style={filtersStyle}>
        <label>Search departments<input className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Code or name" /></label>
        <label>Status<select className="form-select" value={status} onChange={(event) => setStatus(event.target.value)}><option value="ALL">All</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
      </div>
      {!departments.length ? <AdminEmpty>{data?.departments?.length ? 'No departments match these filters.' : 'No departments are configured.'}</AdminEmpty>
        : <div style={{ display: 'grid', gap: '10px' }}>{departments.map((department) => {
          const programs = (data.programs || []).filter((program) => program.department_id === department.id);
          return (
            <section className="card" key={department.id}>
              <strong>{department.code} · {department.name}</strong>
              <p style={{ color: '#64748b', fontSize: '13px' }}>Status: {department.is_active ? 'Active' : 'Inactive'} · Programs visible: {programs.length}</p>
              {!programs.length
                ? <p style={{ color: '#64748b', fontSize: '12px' }}>No degree program is associated with this department in the authorized catalogue.</p>
                : <ul style={{ margin: '8px 0 0 20px' }}>{programs.map((program) => <li key={program.id}>{program.code} · {program.name}</li>)}</ul>}
            </section>
          );
        })}</div>}
      <p style={{ color: '#64748b', fontSize: '12px' }}>Profiles are RLS-scoped to their own account, so assigned HOD names and institution-wide faculty/student counts are not exposed by the current public interfaces.</p>
    </div>
  );
}

export function AdminProgramsPage() {
  const { data, error, loading, retry } = useAdminRequest(
    () => getAdminApi().getDirectoryCatalogue(),
    'admin-programs'
  );
  const [departmentId, setDepartmentId] = useState('ALL');
  const [search, setSearch] = useState('');
  const programs = useMemo(() => filterAdminPrograms(data?.programs || [], departmentId, search), [data, departmentId, search]);
  const departmentById = new Map((data?.departments || []).map((item) => [item.id, item]));

  if (loading && !data) return <AdminLoading label="Loading programs and semester structure..." />;
  if (error && !data) return <AdminError error={error} retry={retry} />;

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="Programs and semesters" description="Program duration and semester structure come from the database, including three-year and four-year programs." />
      {error && <AdminError error={error} retry={retry} />}
      <div style={filtersStyle}>
        <label>Department<select className="form-select" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="ALL">All departments</option>{(data?.departments || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Search programs<input className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Code, name, or degree" /></label>
      </div>
      <AdminRecords title="Programs" items={programs} emptyText="No programs match these filters or none are configured."
        render={(program) => {
          const semesters = getProgramSemesters(data.semesters || [], program.id);
          return (
            <>
              <strong>{program.code} · {program.name}</strong>
              <p style={{ color: '#64748b', fontSize: '13px' }}>
                {departmentById.get(program.department_id)?.name || 'Department unavailable'} · {program.degree_type} · {program.duration_years} years · {program.total_semesters} total semesters · {program.allows_dsy ? 'DSY eligible' : 'No DSY'} · {program.is_active ? 'Active' : 'Inactive'}
              </p>
              {!semesters.length ? <p style={{ color: '#64748b', fontSize: '12px' }}>No semester records are configured for this program.</p>
                : <p style={{ color: '#64748b', fontSize: '12px' }}>Configured semesters: {semesters.map((semester) => `${semester.semester_number} (${semester.semester_type}${semester.year_number ? `, year ${semester.year_number}` : ''})`).join(' · ')}</p>}
            </>
          );
        }} />
      <p style={{ color: '#64748b', fontSize: '12px' }}>Program and semester creation/editing are not exposed because the contract contains no authorized Admin mutation RPCs for these records.</p>
    </div>
  );
}

export function AdminUsersPage() {
  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <AdminHeader title="User directory and registration oversight" description="User records and pending requests are not available through an authorized institution-wide Admin interface in this contract." />
      <section className="card">
        <h3>Why this directory is unavailable</h3>
        <ul style={{ margin: '10px 0 0 20px', color: '#475569', display: 'grid', gap: '7px' }}>
          <li>The profiles, student_profiles, faculty_profiles and registration_requests SELECT policies are scoped to the authenticated user’s own record.</li>
          <li>get_pending_registrations() is restricted to FACULTY and HOD roles; it does not authorize ADMIN.</li>
          <li>No authorized Admin-wide RPC or table read is available for institution-wide user search or pending-request listing. review_registration exists, but its private can_review_registration authorization helper is not included in the contract, so Admin review authority cannot be verified without a request listing interface.</li>
          <li>No public RPC is defined for account suspension/reactivation, role changes, department transfers or account deletion.</li>
          <li>Auth user records and authentication metadata are not queried from the browser.</li>
        </ul>
      </section>
      <section className="card">
        <h3>Privileged account provisioning</h3>
        <p style={{ color: '#64748b', marginTop: '6px' }}>HOD and Admin accounts must be provisioned by a trusted backend process. No browser provisioning path or private provisioning function is exposed here.</p>
      </section>
      <AdminEmpty>Directory search and registration review remain unavailable until an authorized Admin interface is provided by the backend.</AdminEmpty>
    </div>
  );
}

const filtersStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' };
