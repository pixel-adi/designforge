import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase credentials not configured. Backend features will be unavailable.');
}

function extractProjectRef(url?: string): string {
  if (!url) return '';
  const match = url.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return match ? match[1] : '';
}

function getJwtIssuer(token?: string | null): string {
  if (!token) return '';
  const parts = token.split('.');
  if (parts.length !== 3) return '';
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(base64));
    return typeof json?.iss === 'string' ? json.iss : '';
  } catch {
    return '';
  }
}

export const ACTIVE_PROJECT_REF = extractProjectRef(supabaseUrl);
export const ACTIVE_AUTH_STORAGE_KEY = ACTIVE_PROJECT_REF
  ? `sb-${ACTIVE_PROJECT_REF}-auth-token`
  : '';

/**
 * Returns true only when localStorage holds a non-empty session token
 * for the CURRENT configured Supabase project (ignoring stale tokens from migrated projects).
 */
export function hasActiveSupabaseToken(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (ACTIVE_AUTH_STORAGE_KEY) {
      return Boolean(window.localStorage.getItem(ACTIVE_AUTH_STORAGE_KEY));
    }
    return Object.keys(window.localStorage).some(
      (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
    );
  } catch {
    return false;
  }
}

/**
 * Pre-initialization migration hygiene:
 * 1. Purges leftover `sb-<oldProjectRef>-*` tokens from pre-migration Supabase projects.
 * 2. Strips `#access_token=...` URL hashes minted by a different Supabase project BEFORE
 *    `createClient` runs `detectSessionInUrl`, preventing 403 `bad_jwt` storms on `/auth/v1/user`.
 */
function sanitizeForeignProjectTokens(): void {
  if (typeof window === 'undefined' || !ACTIVE_PROJECT_REF) return;

  try {
    let purgedLegacyProjectToken = false;

    for (const storage of [window.localStorage, window.sessionStorage]) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key) continue;
        if (key.startsWith('sb-') && !key.startsWith(`sb-${ACTIVE_PROJECT_REF}-`)) {
          keysToRemove.push(key);
        } else if (key === 'supabase.auth.token') {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        storage.removeItem(key);
        purgedLegacyProjectToken = true;
      }
    }

    // Validate active storage token issuer if present
    if (ACTIVE_AUTH_STORAGE_KEY) {
      const rawSession = window.localStorage.getItem(ACTIVE_AUTH_STORAGE_KEY);
      if (rawSession) {
        try {
          const parsed = JSON.parse(rawSession);
          const token = parsed?.access_token || parsed?.currentSession?.access_token;
          const iss = getJwtIssuer(token);
          if (iss && !iss.includes(ACTIVE_PROJECT_REF)) {
            window.localStorage.removeItem(ACTIVE_AUTH_STORAGE_KEY);
            purgedLegacyProjectToken = true;
          }
        } catch {
          window.localStorage.removeItem(ACTIVE_AUTH_STORAGE_KEY);
        }
      }
    }

    // If user only had an old-region token and has no active-region token, clear cached role/candidate IDs
    if (purgedLegacyProjectToken && !hasActiveSupabaseToken()) {
      window.sessionStorage.removeItem('df_admin_role_cache_v1');
      window.sessionStorage.removeItem('df_candidate_id');
      window.localStorage.removeItem('df_candidate_id');
    }

    // Strip foreign `#access_token=...` hash (e.g. OAuth started in a pre-migration tab)
    if (window.location.hash && window.location.hash.includes('access_token=')) {
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const hashToken = hashParams.get('access_token');
      const iss = getJwtIssuer(hashToken);
      if (iss && !iss.includes(ACTIVE_PROJECT_REF)) {
        console.warn('[Auth Migration] Cleared OAuth hash from retired Supabase project.');
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search
        );
      }
    }
  } catch {
    // Ignore storage access errors in restricted private browsing contexts
  }
}

sanitizeForeignProjectTokens();

// Always create a client — with valid creds it works, with empty strings
// Supabase calls will simply fail gracefully (caught by try/catch in components)
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      // Prevent navigator.locks deadlocks across tabs / concurrent mounts that stall getSession()
      lock: async <R>(_name: string, _acquireTimeout: number, fn: () => Promise<R>): Promise<R> => {
        return await fn();
      },
    },
  }
);
