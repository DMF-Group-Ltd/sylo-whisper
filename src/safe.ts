// Small checks shared by the server and the banner. No Node or Next imports, so it is safe in the browser.

export const KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isValidKey(value: unknown): value is string {
  return typeof value === 'string' && KEY_PATTERN.test(value);
}

const isPath = (v: string) => v.startsWith('/') && !v.startsWith('//');

/**
 * Decides whether an address from SYLO may be used as a link or a redirect target. The result is always a path on
 * this site: a string starting with a single "/" (no backslash, no control characters). If an absolute http(s)
 * address arrives, only its path and query are used; the host is never compared or followed. Anything else returns null.
 */
export function safeSiteTarget(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return null;
  if (value.startsWith('/')) return isPath(value) ? value : null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const path = url.pathname + url.search;
  return isPath(path) ? path : null;
}

/** The review address is shown only when it is an https address. */
export function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
