/**
 * Lightweight browser cache manager for Designforge Portal & Admin.
 * Prevents localStorage/sessionStorage bloat, auto-recovers from QuotaExceededError,
 * and prunes stale legacy keys on startup without touching Supabase auth tokens.
 */

const LEGACY_LOCAL_PREFIXES = [
  'df_telemetry_',
  'df_cached_published_tests_v1',
  'df_cached_published_tests_v2',
  'df_exam_counts_v1',
  'df_exam_counts_v2',
];

const LEGACY_SESSION_PREFIXES = [
  'df_telemetry_v1_',
  'df_telemetry_v2_',
  'df_telemetry_v3_',
  'df_cached_published_tests_v1',
  'df_cached_published_tests_v2',
  'df_exam_counts_v1',
  'df_exam_counts_v2',
];

let cleanupExecuted = false;

export function runStartupCacheCleanup(): void {
  if (cleanupExecuted || typeof window === 'undefined') return;
  cleanupExecuted = true;

  try {
    for (const k of Object.keys(localStorage)) {
      if (LEGACY_LOCAL_PREFIXES.some(p => k.startsWith(p))) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {}

  try {
    const telemetryKeys: string[] = [];
    for (const k of Object.keys(sessionStorage)) {
      if (LEGACY_SESSION_PREFIXES.some(p => k.startsWith(p))) {
        sessionStorage.removeItem(k);
      } else if (k.startsWith('df_telemetry_')) {
        telemetryKeys.push(k);
      }
    }
    // Keep at most 3 telemetry entries in sessionStorage
    if (telemetryKeys.length > 3) {
      telemetryKeys.slice(0, telemetryKeys.length - 3).forEach(k => sessionStorage.removeItem(k));
    }
  } catch (e) {}
}

export function safeSessionSet(key: string, value: string, maxPrefixMatches = 3, prefixToLimit?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (prefixToLimit) {
      const matching = Object.keys(sessionStorage).filter(k => k.startsWith(prefixToLimit) && k !== key);
      if (matching.length >= maxPrefixMatches) {
        matching.slice(0, matching.length - maxPrefixMatches + 1).forEach(k => sessionStorage.removeItem(k));
      }
    }
    sessionStorage.setItem(key, value);
  } catch (e) {
    // QuotaExceededError recovery: prune df_telemetry_ and df_qb_ caches first
    try {
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith('df_telemetry_') || k.startsWith('df_master_') || k.startsWith('df_qb_hist_')) {
          sessionStorage.removeItem(k);
        }
      }
      sessionStorage.setItem(key, value);
    } catch (e2) {}
  }
}

export function safeLocalSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    // QuotaExceededError recovery: prune non-auth df_ caches (never sb-* auth tokens)
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('df_cached_') || k.startsWith('df_exam_counts_') || k.startsWith('df_telemetry_')) {
          localStorage.removeItem(k);
        }
      }
      localStorage.setItem(key, value);
    } catch (e2) {}
  }
}

export function clearDesignforgeCaches(includeCandidateProfile = false): void {
  if (typeof window === 'undefined') return;
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('df_') && !k.startsWith('df_device_id') && (includeCandidateProfile || !k.startsWith('df_candidate_'))) {
        localStorage.removeItem(k);
      }
    }
    for (const k of Object.keys(sessionStorage)) {
      if (k.startsWith('df_')) {
        sessionStorage.removeItem(k);
      }
    }
  } catch (e) {}
}
