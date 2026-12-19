export const LOGO_MAX_LENGTH = 500;

/**
 * Step 3: Tenant.logo is rendered as an <img src>, written into the PWA manifest and cached for the
 * push icon, so it is validated on write. Accepts an https URL or a site-relative path starting with
 * a single "/" (never "//", which a browser reads as a protocol-relative URL on another host).
 * `javascript:` and `data:` are refused by construction (neither starts with https:// or "/"), and
 * control characters/whitespace are refused so a value cannot smuggle a second URL.
 * Returns an error message, or null when the value is acceptable. `null`/'' (clear the logo) is
 * handled by the caller.
 */
export function logoUrlError(value: unknown): string | null {
  if (typeof value !== 'string') return 'logo must be a string';
  if (value.length > LOGO_MAX_LENGTH) return `logo must be ${LOGO_MAX_LENGTH} characters or fewer`;
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return 'logo must not contain spaces or control characters';
  if (/^\/(?!\/)/.test(value)) return null;
  if (/^https:\/\/[^/]/i.test(value)) {
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && u.hostname) return null;
    } catch {
      /* fall through */
    }
  }
  return 'logo must be an https:// URL or a site path starting with /';
}
