import { createClient } from '@supabase/supabase-js';

let supabase;
const NO_ARGUMENT_RPCS = new Set([
  'get_my_account',
  'get_my_registration',
  'get_my_enrollments',
  'get_pending_registrations',
  'get_academic_management',
  'get_my_library_loans',
  'get_unread_notification_count',
  'mark_all_notifications_read',
  'get_notification_preferences',
  'get_department_faculty',
  'get_department_subjects',
]);

export class SupabaseRpcError extends Error {
  constructor(functionName, cause) {
    super('The requested operation could not be completed. Please try again.');
    this.name = 'SupabaseRpcError';
    this.functionName = functionName;
    this.code = cause.code;
    this.cause = cause;
  }
}

export function getSupabaseClient() {
  if (supabase) return supabase;

  const url = import.meta.env.VITE_SUPABASE_URL;
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.'
    );
  }

  supabase = createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  });
  return supabase;
}

export function createRpcInvoker(client) {
  return async (functionName, args) => {
    if (typeof functionName !== 'string' || !functionName.trim()) {
      throw new TypeError('An RPC function name is required.');
    }
    if (args === undefined && NO_ARGUMENT_RPCS.has(functionName)) {
      const { data, error } = await client.rpc(functionName);
      if (error) throw new SupabaseRpcError(functionName, error);
      return data;
    }
    if (args === undefined || args === null || typeof args !== 'object' || Array.isArray(args)) {
      throw new TypeError(`Explicit argument object required for RPC "${functionName}".`);
    }

    const { data, error } = await client.rpc(functionName, args);
    if (error) throw new SupabaseRpcError(functionName, error);
    return data;
  };
}

export const rpc = (functionName, args) =>
  createRpcInvoker(getSupabaseClient())(functionName, args);
