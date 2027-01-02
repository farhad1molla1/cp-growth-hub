/**
 * Shared formatting helpers for consistent user-facing error and date display.
 * Do not log or return raw error objects containing sensitive payloads.
 */
export function formatErrorMessage(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';

  if (code === 'permission-denied') {
    return 'Access denied by Firestore Security Rules.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function formatDateTime(ms: number | null): string {
  if (ms === null) return '—';
  return new Date(ms).toLocaleString();
}
