const REGISTRATION_ROLES = new Set(['STUDENT', 'FACULTY']);
const ACCOUNT_ROLES = new Set(['STUDENT', 'FACULTY', 'HOD', 'ADMIN']);
const ACCOUNT_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']);
const REGISTRATION_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function normalizePortalRole(role) {
  return typeof role === 'string' ? role.replace(/^ROLE_/, '') : '';
}

export function getPortalLoginPath(role) {
  const normalized = normalizePortalRole(role);
  return {
    STUDENT: '/student/login',
    FACULTY: '/faculty/login',
    HOD: '/hod/login',
    ADMIN: '/admin/login',
  }[normalized] || '/';
}

export function getSafePortalReturnPath(returnPath, role) {
  if (typeof returnPath !== 'string' || !returnPath.startsWith('/') || returnPath.startsWith('//')) {
    return null;
  }
  const normalized = normalizePortalRole(role);
  const portalPath = {
    STUDENT: '/student',
    FACULTY: '/faculty',
    HOD: '/hod',
    ADMIN: '/admin',
  }[normalized];
  return portalPath && (returnPath === portalPath || returnPath.startsWith(`${portalPath}/`))
    ? returnPath
    : null;
}

export function isSupabaseEmailVerified(session) {
  return Boolean(session?.user?.email_confirmed_at);
}

export function validateCredentials({ email, password, confirmPassword }) {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return 'Enter a valid email address.';
  }
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function validateRegistration({
  email,
  password,
  confirmPassword,
  role,
  admissionType,
}) {
  const credentialsError = validateCredentials({ email, password, confirmPassword });
  if (credentialsError) return credentialsError;
  if (!REGISTRATION_ROLES.has(role)) {
    return 'Only student and faculty self-registration is available.';
  }
  if (role === 'STUDENT' && !['REGULAR', 'DSY'].includes(admissionType)) {
    return 'Choose regular or DSY student admission.';
  }
  return null;
}

export function validateInstitutionRegistration(fields, currentYear = new Date().getFullYear()) {
  const { fullName, role, departmentId, rollOrEmployeeNumber } = fields;
  if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 150) {
    return 'Enter a full name between 2 and 150 characters.';
  }
  if (!REGISTRATION_ROLES.has(role)) {
    return 'Only student and faculty self-registration is available.';
  }
  if (!isUuid(departmentId)) {
    return 'Choose a valid department.';
  }
  if (typeof rollOrEmployeeNumber !== 'string' || rollOrEmployeeNumber.trim().length < 1 || rollOrEmployeeNumber.trim().length > 100) {
    return 'Enter a valid roll or employee number.';
  }
  if (role === 'FACULTY') return null;

  if (!isUuid(fields.programId)) return 'Choose a valid program.';
  if (!isUuid(fields.classDivisionId)) return 'Choose a valid class division.';
  if (!Number.isInteger(Number(fields.admissionYear)) || Number(fields.admissionYear) < 2000 || Number(fields.admissionYear) > currentYear) {
    return `Admission year must be between 2000 and ${currentYear}.`;
  }
  if (!['REGULAR', 'DSY'].includes(fields.admissionType)) return 'Choose regular or DSY admission.';
  if (fields.admissionType === 'DSY') {
    if (fields.allowsDsy !== true) return 'DSY admission is not available for this program.';
    if (!Number.isInteger(Number(fields.semesterNumber)) || Number(fields.semesterNumber) < 3) {
      return 'DSY students must select semester 3 or higher.';
    }
  }
  return null;
}

export function mapSubmitRegistrationArgs(fields) {
  const validationError = validateInstitutionRegistration(fields);
  if (validationError) throw new Error(validationError);

  const args = {
    p_full_name: fields.fullName.trim(),
    p_requested_role: fields.role,
    p_department_id: fields.departmentId,
    p_roll_or_employee_number: fields.rollOrEmployeeNumber.trim(),
    p_program_id: null,
    p_class_division_id: null,
    p_admission_year: null,
    p_admission_type: null,
  };
  if (fields.role === 'STUDENT') {
    args.p_program_id = fields.programId;
    args.p_class_division_id = fields.classDivisionId;
    args.p_admission_year = Number(fields.admissionYear);
    args.p_admission_type = fields.admissionType;
  }
  return args;
}

function requireRecord(value, label) {
  if (value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Unexpected ${label} response from Supabase.`);
  }
  return value;
}

export function resolveInstitutionState(rawAccount, rawRegistration) {
  const account = requireRecord(rawAccount, 'account');
  const registration = requireRecord(rawRegistration, 'registration');
  if (registration && !REGISTRATION_STATUSES.has(registration.status)) {
    throw new Error('Supabase returned an unknown registration status.');
  }
  if (account && !ACCOUNT_STATUSES.has(account.account_status)) {
    throw new Error('Supabase returned an unknown account status.');
  }
  if (!account && registration) {
    throw new Error('Registration data was returned without its institutional account.');
  }

  if (account?.account_status === 'SUSPENDED' || registration?.account_status === 'SUSPENDED') {
    return { state: 'account_suspended', account, registration, user: null };
  }
  if (registration?.status === 'PENDING') {
    return { state: 'registration_pending', account, registration, user: null };
  }
  if (account?.account_status === 'REJECTED' || registration?.status === 'REJECTED') {
    return { state: 'registration_rejected', account, registration, user: null };
  }
  if (account?.account_status === 'APPROVED') {
    if (!ACCOUNT_ROLES.has(account.role)) {
      throw new Error('Approved account has no recognized authoritative role.');
    }
    const privilegedWithoutRequest = ['HOD', 'ADMIN'].includes(account.role) && !registration;
    if (privilegedWithoutRequest || registration?.status === 'APPROVED') {
      return {
        state: 'approved',
        account,
        registration,
        user: {
          id: account.id,
          fullName: account.full_name,
          email: account.email,
          role: `ROLE_${account.role}`,
          accountStatus: account.account_status,
          departmentId: account.department_id,
          departmentName: account.department,
          phoneNumber: account.phone,
          avatarPath: account.avatar_path,
          approvedAt: account.approved_at,
        },
      };
    }
    return { state: 'registration_incomplete', account, registration, user: null };
  }
  if (!account || registration?.status === 'CANCELLED' || account.account_status === 'PENDING') {
    return { state: 'registration_incomplete', account, registration, user: null };
  }
  throw new Error('Supabase account and registration states are inconsistent.');
}

export async function fetchAuthoritativeInstitutionState(rpc) {
  const [account, registration] = await Promise.all([
    rpc('get_my_account'),
    rpc('get_my_registration'),
  ]);
  return resolveInstitutionState(account, registration);
}

export async function restoreSession(auth, loadAccount) {
  const { data, error } = await auth.getSession();
  if (error) throw error;
  if (!data.session) return { session: null, account: null };
  return {
    session: data.session,
    account: await loadAccount(data.session),
  };
}

export function createAuthService(client) {
  const auth = client.auth;
  const unwrap = (result) => {
    if (result.error) throw result.error;
    return result.data;
  };

  return {
    signIn: (email, password) =>
      auth.signInWithPassword({ email: email.trim(), password }).then(unwrap),
    signUp: (email, password, emailRedirectTo) =>
      auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo },
      }).then(unwrap),
    resendVerification: (email, emailRedirectTo) =>
      auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo } }).then(unwrap),
    signOut: () => auth.signOut().then(unwrap),
    resetPassword: (email, redirectTo) =>
      auth.resetPasswordForEmail(email.trim(), { redirectTo }).then(unwrap),
    updatePassword: (password) =>
      auth.updateUser({ password }).then(unwrap),
    getSession: () => auth.getSession(),
    onAuthStateChange: (callback) => auth.onAuthStateChange(callback),
  };
}
