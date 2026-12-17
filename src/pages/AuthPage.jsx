import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, GraduationCap, Presentation, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  fetchDivisions,
  fetchProgramSemesters,
  fetchPrograms,
  fetchRegistrationCatalogue,
} from '../lib/academicCatalog';
import { getSupabaseClient } from '../lib/supabase';
import { validateCredentials } from '../lib/authCore';
import { getPortalPathForRole } from '../lib/accessControl';

const currentYear = new Date().getFullYear();

export const AuthPage = () => {
  const {
    account,
    authError,
    authState,
    logout,
    passwordRecovery,
    refreshStatus,
    registration,
    requestPasswordReset,
    resendVerification,
    session,
    signIn,
    signUp,
    submitRegistration,
    updatePassword,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isStudentRegistration = location.pathname === '/student/register';
  const isFacultyRegistration = location.pathname === '/faculty/register';
  const isRoleRegistration = isStudentRegistration || isFacultyRegistration;
  const fixedRegistrationRole = isStudentRegistration ? 'STUDENT' : isFacultyRegistration ? 'FACULTY' : null;
  const portalConfig = {
    '/student/login': { role: 'ROLE_STUDENT', heading: 'Student Portal', description: 'Sign in to access subjects, materials, assignments, attendance, examinations and tests.', icon: GraduationCap },
    '/student/register': { role: 'ROLE_STUDENT', heading: 'Student Portal', description: 'Create a student account and complete institutional registration.', icon: GraduationCap },
    '/faculty/login': { role: 'ROLE_FACULTY', heading: 'Faculty Portal', description: 'Sign in to manage teaching activities and academic workflows.', icon: Presentation },
    '/faculty/register': { role: 'ROLE_FACULTY', heading: 'Faculty Portal', description: 'Create a faculty account and complete institutional registration.', icon: Presentation },
    '/hod/login': { role: 'ROLE_HOD', heading: 'HOD Portal', description: 'Department administration for academic oversight and approvals.', icon: Building2 },
    '/admin/login': { role: 'ROLE_ADMIN', heading: 'Admin Portal', description: 'Institutional administration and academic configuration oversight.', icon: ShieldCheck },
  }[location.pathname] || { role: null, heading: 'College LMS', description: 'Sign in or register for an institutional account.', icon: GraduationCap };
  const activeTab = location.pathname === '/register' || isRoleRegistration ? 'register' : 'login';
  const isExplicitRoleLogin = Boolean(portalConfig.role);
  const resetMode = location.pathname === '/auth/reset-password';
  const [regRole, setRegRole] = useState('STUDENT');
  const [admissionType, setAdmissionType] = useState('REGULAR');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [programId, setProgramId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [classDivisionId, setClassDivisionId] = useState('');
  const [rollOrEmployeeNumber, setRollOrEmployeeNumber] = useState('');
  const [admissionYear, setAdmissionYear] = useState(String(currentYear));
  const [catalogue, setCatalogue] = useState({ departments: [], academicYears: [], eligibleTerms: [] });
  const [programs, setPrograms] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [selectionLoading, setSelectionLoading] = useState(false);
  const [catalogueError, setCatalogueError] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const selectionRequestRef = useRef(0);

  const selectedProgram = useMemo(
    () => programs.find((program) => program.id === programId) || null,
    [programId, programs]
  );
  const visibleSemesters = useMemo(
    () => admissionType === 'DSY'
      ? semesters.filter((semester) => semester.semester_number >= 3)
      : semesters,
    [admissionType, semesters]
  );

  const clearMessages = () => {
    setErrorMsg('');
    setSuccessMsg('');
  };

  useEffect(() => {
    if (!['registration_incomplete', 'registration_rejected'].includes(authState)
      || !session?.user?.email_confirmed_at) return undefined;
    let active = true;
    selectionRequestRef.current += 1;
    setSelectionLoading(false);
    setCatalogueLoading(true);
    setCatalogueError('');
    setCatalogue({ departments: [], academicYears: [], eligibleTerms: [] });
    setPrograms([]);
    setSemesters([]);
    setDivisions([]);
    setDepartmentId('');
    setProgramId('');
    setSemesterId('');
    setClassDivisionId('');
    fetchRegistrationCatalogue(getSupabaseClient()).then((data) => {
      if (active) setCatalogue(data);
    }).catch((error) => {
      if (active) setCatalogueError(error.message || 'Unable to load the academic catalogue.');
    }).finally(() => {
      if (active) setCatalogueLoading(false);
    });
    return () => {
      active = false;
    };
  }, [authState, session?.user?.id, session?.user?.email_confirmed_at]);

  useEffect(() => {
    setFullName(account?.full_name || '');
    setRegRole(
      fixedRegistrationRole
      || (registration?.requested_role === 'FACULTY' ? 'FACULTY' : 'STUDENT')
    );
  }, [session?.user?.id, account, registration, fixedRegistrationRole]);

  useEffect(() => {
    setDepartmentId('');
    setProgramId('');
    setSemesterId('');
    setClassDivisionId('');
    setRollOrEmployeeNumber('');
    setAdmissionYear(String(currentYear));
    setAdmissionType('REGULAR');
  }, [session?.user?.id]);

  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    clearMessages();
    setLoading(true);
    try {
      await signIn(email, password);
    } catch (error) {
      setErrorMsg(error.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (event) => {
    event.preventDefault();
    clearMessages();
    const validationError = validateCredentials({
      email,
      password,
      confirmPassword,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setLoading(true);
    try {
      const { user: registeredUser, session: registeredSession } = await signUp(email, password);
      if (!registeredUser) throw new Error('Supabase did not return a user after signup.');
      setSuccessMsg(registeredSession
        ? 'Email signup succeeded. Verify your email to continue with institutional registration.'
        : 'Check your email to verify your address. You can complete institutional registration after verification.');
      navigate(fixedRegistrationRole === 'STUDENT'
        ? '/student/register'
        : fixedRegistrationRole === 'FACULTY'
          ? '/faculty/register'
          : '/register');
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setErrorMsg(error.message || 'Signup failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (event) => {
    event.preventDefault();
    clearMessages();
    setLoading(true);
    try {
      await requestPasswordReset(email);
      setSuccessMsg('If the address is registered, Supabase will send a password reset email.');
      navigate('/login');
    } catch (error) {
      setErrorMsg(error.message || 'Unable to request a password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordUpdate = async (event) => {
    event.preventDefault();
    clearMessages();
    if (newPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmNewPassword('');
      setSuccessMsg('Password updated.');
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update your password.');
    } finally {
      setLoading(false);
    }
  };

  const handleDepartmentChange = async (event) => {
    const nextDepartmentId = event.target.value;
    setDepartmentId(nextDepartmentId);
    setProgramId('');
    setSemesterId('');
    setClassDivisionId('');
    setPrograms([]);
    setSemesters([]);
    setDivisions([]);
    const requestId = ++selectionRequestRef.current;
    setSelectionLoading(false);
    if (!nextDepartmentId) return;
    setSelectionLoading(true);
    setCatalogueError('');
    try {
      const data = await fetchPrograms(getSupabaseClient(), nextDepartmentId);
      if (requestId === selectionRequestRef.current) setPrograms(data);
    } catch (error) {
      if (requestId === selectionRequestRef.current) setCatalogueError(error.message || 'Unable to load programs.');
    } finally {
      if (requestId === selectionRequestRef.current) setSelectionLoading(false);
    }
  };

  const handleProgramChange = async (event) => {
    const nextProgramId = event.target.value;
    setProgramId(nextProgramId);
    setSemesterId('');
    setClassDivisionId('');
    setSemesters([]);
    setDivisions([]);
    const requestId = ++selectionRequestRef.current;
    setSelectionLoading(false);
    if (admissionType === 'DSY' && !programs.find((program) => program.id === nextProgramId)?.allows_dsy) {
      setAdmissionType('REGULAR');
    }
    if (!nextProgramId) return;
    setSelectionLoading(true);
    setCatalogueError('');
    try {
      const data = await fetchProgramSemesters(getSupabaseClient(), nextProgramId);
      if (requestId === selectionRequestRef.current) setSemesters(data);
    } catch (error) {
      if (requestId === selectionRequestRef.current) setCatalogueError(error.message || 'Unable to load semesters.');
    } finally {
      if (requestId === selectionRequestRef.current) setSelectionLoading(false);
    }
  };

  const handleSemesterChange = async (event) => {
    const nextSemesterId = event.target.value;
    setSemesterId(nextSemesterId);
    setClassDivisionId('');
    setDivisions([]);
    const requestId = ++selectionRequestRef.current;
    setSelectionLoading(false);
    const selectedSemester = semesters.find((semester) => semester.id === nextSemesterId);
    if (!selectedSemester) return;
    setSelectionLoading(true);
    setCatalogueError('');
    try {
      const data = await fetchDivisions(
        getSupabaseClient(),
        [selectedSemester],
        catalogue.eligibleTerms
      );
      if (requestId === selectionRequestRef.current) setDivisions(data);
    } catch (error) {
      if (requestId === selectionRequestRef.current) setCatalogueError(error.message || 'Unable to load class divisions.');
    } finally {
      if (requestId === selectionRequestRef.current) setSelectionLoading(false);
    }
  };

  const handleInstitutionRegistration = async (event) => {
    event.preventDefault();
    clearMessages();
    const selectedSemester = semesters.find((semester) => semester.id === semesterId);
    setLoading(true);
    try {
      const requestId = await submitRegistration({
        fullName,
        role: regRole,
        departmentId,
        rollOrEmployeeNumber,
        programId,
        classDivisionId,
        admissionYear,
        admissionType,
        semesterNumber: selectedSemester?.semester_number,
        allowsDsy: selectedProgram?.allows_dsy === true,
      });
      setSuccessMsg(`Registration submitted. Request ID: ${requestId}`);
      try {
        await refreshStatus();
      } catch (error) {
        setErrorMsg(`Registration was submitted, but account status could not be refreshed: ${error.message}`);
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to submit registration.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    clearMessages();
    setLoading(true);
    try {
      await resendVerification(session?.user?.email || email);
      setSuccessMsg('If the address is eligible, Supabase will send a verification email.');
    } catch (error) {
      setErrorMsg(error.message || 'Unable to resend verification email.');
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshStatus = async () => {
    clearMessages();
    setLoading(true);
    try {
      await refreshStatus();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to refresh account status.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    clearMessages();
    try {
      await logout();
      navigate('/', { replace: true });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to sign out.');
    }
  };

  const renderInstitutionForm = () => (
    <form onSubmit={handleInstitutionRegistration}>
      <div className="form-group">
        <label className="form-label">Full Name</label>
        <input className="form-input" value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={150} required />
      </div>
      <div className="form-group">
        <label className="form-label">Requested Role</label>
        <select className="form-select" value={fixedRegistrationRole || regRole} disabled={Boolean(fixedRegistrationRole)} onChange={(event) => {
          setRegRole(event.target.value);
          setProgramId('');
          setSemesterId('');
          setClassDivisionId('');
          setDivisions([]);
        }}>
          <option value="STUDENT">Student</option>
          <option value="FACULTY">Faculty</option>
        </select>
      </div>
      <div className="form-group">
        <label className="form-label">Department</label>
        <select className="form-select" value={departmentId} onChange={handleDepartmentChange} required disabled={catalogueLoading || !catalogue.departments.length}>
          <option value="">{catalogue.departments.length ? 'Select department' : 'No active departments available'}</option>
          {catalogue.departments.map((department) => (
            <option key={department.id} value={department.id}>{department.code} - {department.name}</option>
          ))}
        </select>
      </div>

      {regRole === 'STUDENT' && (
        <>
          <div className="form-group">
            <label className="form-label">Program</label>
            <select className="form-select" value={programId} onChange={handleProgramChange} required disabled={!departmentId || selectionLoading || !programs.length}>
              <option value="">{programs.length ? 'Select program' : 'No active programs available'}</option>
              {programs.map((program) => (
                <option key={program.id} value={program.id}>{program.code} - {program.name}</option>
              ))}
            </select>
          </div>
          <div className="grid-2" style={{ gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">Admission Type</label>
              <select className="form-select" value={admissionType} onChange={(event) => {
                setAdmissionType(event.target.value);
                setSemesterId('');
                setClassDivisionId('');
                setDivisions([]);
              }}>
                <option value="REGULAR">Regular</option>
                <option value="DSY" disabled={!selectedProgram?.allows_dsy}>Direct Second Year (DSY)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Admission Year</label>
              <input className="form-input" type="number" min="2000" max={currentYear} value={admissionYear} onChange={(event) => setAdmissionYear(event.target.value)} required />
            </div>
          </div>
          <div className="grid-2" style={{ gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">Semester</label>
              <select className="form-select" value={semesterId} onChange={handleSemesterChange} required disabled={!programId || selectionLoading || !visibleSemesters.length}>
                <option value="">{visibleSemesters.length ? 'Select semester' : 'No semesters available'}</option>
                {visibleSemesters.map((semester) => (
                  <option key={semester.id} value={semester.id}>Semester {semester.semester_number}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Class Division</label>
              <select className="form-select" value={classDivisionId} onChange={(event) => setClassDivisionId(event.target.value)} required disabled={!semesterId || selectionLoading || !divisions.length}>
                <option value="">{divisions.length ? 'Select division' : catalogue.eligibleTerms.length ? 'No active divisions available' : 'No eligible academic terms available'}</option>
                {divisions.map((division) => {
                  const term = catalogue.eligibleTerms.find((item) => item.id === division.academic_term_id);
                  const termYear = catalogue.academicYears.find((year) => year.id === term?.academic_year_id)?.name;
                  return (
                    <option key={division.id} value={division.id}>
                      {division.display_name} ({division.division_code}){term ? ` - ${term.name}` : ''}{termYear ? ` ${termYear}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        </>
      )}

      <div className="form-group">
        <label className="form-label">{regRole === 'STUDENT' ? 'Roll Number' : 'Employee Number'}</label>
        <input className="form-input" value={rollOrEmployeeNumber} onChange={(event) => setRollOrEmployeeNumber(event.target.value)} maxLength={100} required />
      </div>

      {catalogueError && <div className="alert alert-danger"><AlertCircle size={18} /><span>{catalogueError}</span></div>}
      {!catalogueLoading && !catalogueError && regRole === 'STUDENT' && !catalogue.eligibleTerms.length && (
        <div className="alert alert-danger"><AlertCircle size={18} /><span>No active academic terms are open for registration. Please try again later.</span></div>
      )}
      <button className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={loading || catalogueLoading || Boolean(catalogueError)}>
        {loading ? 'Submitting...' : authState === 'registration_rejected' ? 'Resubmit Registration' : 'Submit Registration'}
      </button>
    </form>
  );

  const renderAccountStatus = () => {
    if (authState === 'initial_loading' || authState === 'loading_account') {
      return <div role="status" className="alert alert-success">Checking your account status...</div>;
    }
    if (authState === 'email_verification_required') {
      return (
        <div>
          <div className="alert alert-danger"><AlertCircle size={18} /><span>Verify your email address before continuing.</span></div>
          <button type="button" className="btn btn-primary" onClick={handleResendVerification} disabled={loading}>Resend verification email</button>
          <button type="button" className="auth-tab-btn" onClick={handleLogout}>Sign out</button>
        </div>
      );
    }
    if (authState === 'registration_pending') {
      return (
        <div>
          <div className="alert alert-success"><CheckCircle2 size={18} /><span>Your registration is pending review. Portal access is not available until it is approved.</span></div>
          <button type="button" className="btn btn-primary" onClick={handleRefreshStatus} disabled={loading}>Refresh status</button>
          <button type="button" className="auth-tab-btn" onClick={handleLogout}>Sign out</button>
        </div>
      );
    }
    if (authState === 'account_suspended') {
      return (
        <div>
          <div className="alert alert-danger"><AlertCircle size={18} /><span>This account is suspended. Contact the institution for assistance.</span></div>
          <button type="button" className="btn btn-primary" onClick={handleRefreshStatus} disabled={loading}>Refresh status</button>
          <button type="button" className="auth-tab-btn" onClick={handleLogout}>Sign out</button>
        </div>
      );
    }
    if (authState === 'account_load_error') {
      return (
        <div>
          <div className="alert alert-danger"><AlertCircle size={18} /><span>{authError || 'Unable to verify your institutional account.'}</span></div>
          <button type="button" className="btn btn-primary" onClick={handleRefreshStatus} disabled={loading}>Retry account check</button>
          <button type="button" className="auth-tab-btn" onClick={handleLogout}>Sign out</button>
        </div>
      );
    }
    if (authState === 'registration_rejected') {
      return (
        <div>
          <div className="alert alert-danger"><AlertCircle size={18} /><span>Registration rejected{registration?.rejection_reason ? `: ${registration.rejection_reason}` : '.'} You may submit a new request if permitted.</span></div>
          {renderInstitutionForm()}
          <button type="button" className="auth-tab-btn" onClick={handleRefreshStatus} disabled={loading}>Refresh status</button>
          <button type="button" className="auth-tab-btn" onClick={handleLogout}>Sign out</button>
        </div>
      );
    }
    if (authState === 'registration_incomplete') {
      return (
        <div>
          <div className="alert alert-success"><CheckCircle2 size={18} /><span>Your email is verified. Complete your institutional registration to request portal access.</span></div>
          {renderInstitutionForm()}
          <button type="button" className="auth-tab-btn" onClick={handleLogout}>Sign out</button>
        </div>
      );
    }
    return null;
  };

  if (authState !== 'unauthenticated' && authState !== 'password_recovery' && authState !== 'approved') {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <div className="auth-header">
            <div className="auth-logo">{React.createElement(portalConfig.icon, { size: 32 })}</div>
            <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a' }}>{portalConfig.heading}</h2>
            <p style={{ fontSize: '13px', color: '#64748b', marginTop: '4px' }}>Institutional account status</p>
          </div>
          {(errorMsg || authError) && <div className="alert alert-danger"><AlertCircle size={18} /><span>{errorMsg || authError}</span></div>}
          {successMsg && <div className="alert alert-success"><CheckCircle2 size={18} /><span>{successMsg}</span></div>}
          {renderAccountStatus()}
        </div>
      </div>
    );
  }

  const roleMismatch = authState === 'approved'
    && portalConfig.role
    && user?.role
    && user.role !== portalConfig.role;
  const authorizedPortalPath = roleMismatch ? getPortalPathForRole(user.role) : null;

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo">{React.createElement(portalConfig.icon, { size: 32 })}</div>
          <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a' }}>{portalConfig.heading}</h2>
          <p style={{ fontSize: '13px', color: '#64748b', marginTop: '4px' }}>
            {passwordRecovery ? 'Choose a new password' : resetMode ? 'Reset your password' : portalConfig.description}
          </p>
        </div>

        {roleMismatch ? (
          <div>
            <div className="alert alert-danger">
              <AlertCircle size={18} />
              <span>This account is authorized for a different portal. It cannot access {portalConfig.heading}.</span>
            </div>
            {authorizedPortalPath && (
              <button type="button" className="btn btn-primary btn-lg" style={{ width: '100%', marginBottom: '10px' }} onClick={() => navigate(`${authorizedPortalPath}/dashboard`)}>
                Continue to your authorized portal
              </button>
            )}
            <button type="button" className="auth-tab-btn" onClick={handleLogout}>Sign Out</button>
          </div>
        ) : !resetMode && !passwordRecovery && (
          <div className="auth-tabs">
            {isExplicitRoleLogin && !isRoleRegistration ? (
              <>
                <span className="auth-tab-btn active" aria-current="page">Login</span>
              </>
            ) : isRoleRegistration ? (
              <span className="auth-tab-btn active" aria-current="page">Register</span>
            ) : (
              <>
                <button type="button" className={`auth-tab-btn ${activeTab === 'login' ? 'active' : ''}`} onClick={() => { navigate('/login'); clearMessages(); }}>Login</button>
                <button type="button" className={`auth-tab-btn ${activeTab === 'register' ? 'active' : ''}`} onClick={() => { navigate('/register'); clearMessages(); }}>Register</button>
              </>
            )}
          </div>
        )}

        {!roleMismatch && (
          <>
            {(errorMsg || authError) && <div className="alert alert-danger"><AlertCircle size={18} /><span>{errorMsg || authError}</span></div>}
            {successMsg && <div className="alert alert-success"><CheckCircle2 size={18} /><span>{successMsg}</span></div>}

        {passwordRecovery ? (
          <form onSubmit={handlePasswordUpdate}>
            <div className="form-group">
              <label className="form-label">New Password</label>
              <input className="form-input" type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm New Password</label>
              <input className="form-input" type="password" autoComplete="new-password" value={confirmNewPassword} onChange={(event) => setConfirmNewPassword(event.target.value)} required />
            </div>
            <button className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={loading}>{loading ? 'Updating...' : 'Update Password'}</button>
          </form>
        ) : resetMode ? (
          <form onSubmit={handleResetSubmit}>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input className="form-input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <button className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={loading}>{loading ? 'Sending...' : 'Send Reset Email'}</button>
            <button type="button" className="auth-tab-btn" onClick={() => { navigate('/login'); clearMessages(); }}>Back to login</button>
          </form>
        ) : activeTab === 'login' ? (
          <form onSubmit={handleLoginSubmit}>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input className="form-input" type="email" autoComplete="email" placeholder="name@example.edu" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <div className="password-input-wrapper">
                <input className="form-input" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} required />
                <button type="button" className="password-toggle-btn" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            <button className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: '8px' }} disabled={loading}>{loading ? 'Authenticating...' : 'Sign In to Portal'}</button>
            <button type="button" className="auth-tab-btn" style={{ marginTop: '10px' }} onClick={() => { navigate('/auth/reset-password'); clearMessages(); }}>Forgot password?</button>
            {email && <button type="button" className="auth-tab-btn" onClick={handleResendVerification} disabled={loading}>Resend verification email</button>}
            {!isExplicitRoleLogin && (
              <button type="button" className="auth-tab-btn" onClick={() => navigate('/')}>Select a Portal</button>
            )}
            {isExplicitRoleLogin && (
              <>
                {isStudentRegistration === false && location.pathname === '/student/login' && (
                  <button type="button" className="auth-tab-btn" onClick={() => navigate('/student/register')}>Student Registration</button>
                )}
                {location.pathname === '/faculty/login' && (
                  <button type="button" className="auth-tab-btn" onClick={() => navigate('/faculty/register')}>Faculty Registration</button>
                )}
                <button type="button" className="auth-tab-btn" onClick={() => navigate('/')}>Change Portal</button>
              </>
            )}
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit}>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input className="form-input" type="email" autoComplete="email" placeholder="name@example.edu" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="grid-2" style={{ gap: '12px' }}>
              <div className="form-group">
                <label className="form-label">Password</label>
                <div className="password-input-wrapper">
                  <input className="form-input" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
                  <button type="button" className="password-toggle-btn" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Confirm Password</label>
                <input className="form-input" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
              </div>
            </div>
            <button className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={loading}>{loading ? 'Creating Account...' : 'Create Account & Verify Email'}</button>
            {isRoleRegistration && (
              <>
                <button type="button" className="auth-tab-btn" style={{ marginTop: '10px' }} onClick={() => navigate(location.pathname.replace('/register', '/login'))}>Back to Login</button>
                <button type="button" className="auth-tab-btn" onClick={() => navigate('/')}>Change Portal</button>
              </>
            )}
          </form>
        )}
          </>
        )}
      </div>
    </div>
  );
};
