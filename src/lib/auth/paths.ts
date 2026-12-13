/** Routes reachable without a session. Everything else requires sign-in (BR-01.6). */
// `/help` is the member guide: it holds no band data and must be readable before signing in.
const PUBLIC_EXACT = new Set(['/login', '/setup', '/no-access', '/help', '/api/health']);
const PUBLIC_PREFIXES = ['/join/', '/reset/'];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

/**
 * Where to go after sign-in. Only same-site relative paths are honoured, so a crafted
 * `?next=` cannot redirect to another site (open-redirect guard).
 */
export function safeNextPath(value: string | null | undefined, fallback = '/home'): string {
  if (!value) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  return value;
}
