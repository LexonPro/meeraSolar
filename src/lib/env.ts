/**
 * Server-safe environment variable validation helper.
 * Returns ONLY names and boolean readiness flags — NEVER returns or logs secret values.
 */

export interface EnvAuditResult {
  ready: boolean;
  missingRequired: string[];
  placeholderDetected: string[];
  present: string[];
}

const REQUIRED_RUNTIME_VARS = [
  'PUBLIC_SITE_URL',
  'PUBLIC_SUPABASE_URL',
  'PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'PUBLIC_WEB3FORMS_ACCESS_KEY',
] as const;

const PLACEHOLDER_PATTERN = /your[-_]|placeholder|example\.com/i;

function readRawEnv(name: string): string {
  const fromMeta = (import.meta.env as Record<string, string | undefined>)[name];
  const fromProc = typeof process !== 'undefined' ? process.env[name] : undefined;
  return (fromMeta ?? fromProc ?? '').trim();
}

export function auditRuntimeEnv(): EnvAuditResult {
  const missingRequired: string[] = [];
  const placeholderDetected: string[] = [];
  const present: string[] = [];

  for (const name of REQUIRED_RUNTIME_VARS) {
    const value = readRawEnv(name);
    if (!value) {
      missingRequired.push(name);
    } else if (PLACEHOLDER_PATTERN.test(value)) {
      placeholderDetected.push(name);
    } else {
      present.push(name);
    }
  }

  return {
    ready: missingRequired.length === 0 && placeholderDetected.length === 0,
    missingRequired,
    placeholderDetected,
    present,
  };
}
