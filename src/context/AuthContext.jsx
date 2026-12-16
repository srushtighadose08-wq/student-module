import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createAuthService,
  fetchAuthoritativeInstitutionState,
  isSupabaseEmailVerified,
  isUuid,
  mapSubmitRegistrationArgs,
} from '../lib/authCore';
import { createRpcInvoker, getSupabaseClient } from '../lib/supabase';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [account, setAccount] = useState(null);
  const [registration, setRegistration] = useState(null);
  const [authState, setAuthState] = useState('initial_loading');
  const [initialLoading, setInitialLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const requestRef = useRef(null);
  const requestIdRef = useRef(0);
  const currentUserIdRef = useRef(null);
  const currentSessionRef = useRef(null);
  const passwordRecoveryRef = useRef(false);

  const hydrateSession = useCallback(async (nextSession, force = false) => {
    const previousUserId = currentUserIdRef.current;
    currentSessionRef.current = nextSession;
    setSession(nextSession);

    if (!nextSession) {
      requestIdRef.current += 1;
      requestRef.current = null;
      currentUserIdRef.current = null;
      setUser(null);
      setAccount(null);
      setRegistration(null);
      passwordRecoveryRef.current = false;
      setPasswordRecovery(false);
      setAuthError('');
      setAuthState('unauthenticated');
      return null;
    }

    currentUserIdRef.current = nextSession.user.id;
    if (!isSupabaseEmailVerified(nextSession)) {
      setUser(null);
      setAccount(null);
      setRegistration(null);
      setAuthError('');
      setAuthState('email_verification_required');
      return null;
    }

    if (previousUserId !== nextSession.user.id) {
      setUser(null);
      setAccount(null);
      setRegistration(null);
    }

    const token = nextSession.access_token;
    if (!force && requestRef.current?.token === token) {
      if (requestRef.current.promise) return requestRef.current.promise;
      if (requestRef.current.result) return requestRef.current.result;
    }

    const requestId = ++requestIdRef.current;
    setUser(null);
    setAuthError('');
    setAuthState('loading_account');
    const promise = (async () => {
      try {
        const invoker = createRpcInvoker(getSupabaseClient());
        const result = await fetchAuthoritativeInstitutionState(invoker);
        if (requestId === requestIdRef.current && currentUserIdRef.current === nextSession.user.id) {
          setAccount(result.account);
          setRegistration(result.registration);
          setUser(result.user);
          setAuthState(result.state);
          requestRef.current = { token, result };
        }
        return result;
      } catch (error) {
        if (requestId === requestIdRef.current && currentUserIdRef.current === nextSession.user.id) {
          setUser(null);
          setAccount(null);
          setRegistration(null);
          setAuthError(error.message || 'Unable to load your institutional account.');
          setAuthState('account_load_error');
          requestRef.current = null;
        }
        throw error;
      }
    })();
    requestRef.current = { token, promise };
    return promise;
  }, []);

  useEffect(() => {
    let active = true;
    let authService;
    let subscription;

    const processAuthEvent = (event, nextSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        passwordRecoveryRef.current = true;
        setPasswordRecovery(true);
        currentSessionRef.current = nextSession;
        currentUserIdRef.current = nextSession?.user?.id || null;
        setSession(nextSession);
        setUser(null);
        setAccount(null);
        setRegistration(null);
        setAuthState('password_recovery');
        setAuthError('');
        return;
      }
      if (event === 'INITIAL_SESSION' && passwordRecoveryRef.current && nextSession) {
        setPasswordRecovery(true);
        currentSessionRef.current = nextSession;
        setSession(nextSession);
        return;
      }
      if (event === 'INITIAL_SESSION' && !nextSession) passwordRecoveryRef.current = false;
      if (event === 'TOKEN_REFRESHED' && nextSession) {
        currentSessionRef.current = nextSession;
        setSession(nextSession);
        return;
      }
      if (event === 'SIGNED_OUT') passwordRecoveryRef.current = false;
      else if (event !== 'INITIAL_SESSION') passwordRecoveryRef.current = false;
      setPasswordRecovery(false);
      hydrateSession(nextSession).catch(() => {});
    };

    try {
      authService = createAuthService(getSupabaseClient());
      const stateChange = authService.onAuthStateChange((event, nextSession) => {
        if (event === 'PASSWORD_RECOVERY') passwordRecoveryRef.current = true;
        if (event === 'SIGNED_OUT') passwordRecoveryRef.current = false;
        Promise.resolve().then(() => processAuthEvent(event, nextSession));
      });
      subscription = stateChange.data.subscription;
      authService.getSession().then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        if (passwordRecoveryRef.current) return;
        return hydrateSession(data.session);
      }).catch((error) => {
        if (!active) return;
        setAuthError(error.message || 'Unable to restore the Supabase session.');
        setAuthState('account_load_error');
      }).finally(() => {
        if (active) setInitialLoading(false);
      });
    } catch (error) {
      setAuthError(error.message || 'Unable to initialize Supabase authentication.');
      setAuthState('account_load_error');
      setInitialLoading(false);
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [hydrateSession]);

  const signIn = async (email, password) => {
    passwordRecoveryRef.current = false;
    const auth = createAuthService(getSupabaseClient());
    const result = await auth.signIn(email, password);
    if (!result.session) {
      setAuthState('email_verification_required');
      throw new Error('No active session was returned. Verify your email before signing in.');
    }
    await hydrateSession(result.session);
    return result;
  };

  const signUp = async (email, password) => {
    passwordRecoveryRef.current = false;
    const auth = createAuthService(getSupabaseClient());
    const result = await auth.signUp(email, password, `${window.location.origin}/auth/callback`);
    if (result.session) await hydrateSession(result.session);
    return result;
  };

  const resendVerification = async (email) => {
    const auth = createAuthService(getSupabaseClient());
    return auth.resendVerification(email, `${window.location.origin}/auth/callback`);
  };

  const requestPasswordReset = async (email) => {
    const auth = createAuthService(getSupabaseClient());
    return auth.resetPassword(email, `${window.location.origin}/auth/reset-password`);
  };

  const updatePassword = async (password) => {
    const auth = createAuthService(getSupabaseClient());
    await auth.updatePassword(password);
    passwordRecoveryRef.current = false;
    setPasswordRecovery(false);
    if (currentSessionRef.current) await hydrateSession(currentSessionRef.current, true);
  };

  const refreshStatus = async () => {
    const auth = createAuthService(getSupabaseClient());
    const { data, error } = await auth.getSession();
    if (error) throw error;
    return hydrateSession(data.session, true);
  };

  const submitRegistration = async (fields) => {
    if (!currentSessionRef.current || !isSupabaseEmailVerified(currentSessionRef.current)) {
      throw new Error('Verify your email before submitting institution registration.');
    }
    if (!['registration_incomplete', 'registration_rejected'].includes(authState)) {
      throw new Error('Registration cannot be submitted for the current account state.');
    }
    const invoker = createRpcInvoker(getSupabaseClient());
    const requestId = await invoker('submit_registration', mapSubmitRegistrationArgs(fields));
    if (!isUuid(requestId)) {
      throw new Error('Supabase did not return the registration request UUID.');
    }
    return requestId;
  };

  const logout = async () => {
    const auth = createAuthService(getSupabaseClient());
    await auth.signOut();
    await hydrateSession(null);
  };

  const updateUser = (updates) => {
    const editableFields = ['fullName', 'email', 'departmentName', 'phoneNumber', 'avatarPath', 'classYear', 'rollOrEmpNumber'];
    setUser((previous) => {
      if (!previous) return previous;
      const safeUpdates = Object.fromEntries(
        editableFields
          .filter((field) => Object.prototype.hasOwnProperty.call(updates, field))
          .map((field) => [field, updates[field]])
      );
      return { ...previous, ...safeUpdates };
    });
  };

  return (
    <AuthContext.Provider value={{
      session,
      token: session?.access_token || null,
      user,
      account,
      registration,
      authState,
      loading: initialLoading,
      authError,
      passwordRecovery,
      signIn,
      signUp,
      resendVerification,
      requestPasswordReset,
      updatePassword,
      submitRegistration,
      refreshStatus,
      logout,
      updateUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
