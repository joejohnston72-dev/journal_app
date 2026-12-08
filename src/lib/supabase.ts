import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * null when the server is not configured: the app runs local-only.
 * detectSessionInUrl + implicit flow: the "choose a password" email link opens
 * in Safari, not in the app that asked for it, so it must carry the session
 * itself (PKCE would need a secret kept by the asking browser). It only acts on
 * links with an access token, so prompt-import links (#import…) are untouched.
 */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
      })
    : null;
