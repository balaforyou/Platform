export const LOGO_MAX_LENGTH = 500;

/**
 * Client mirror of tenant-management's logo validation (the server stays authoritative):
 * an https URL, or a site path starting with a single "/", no spaces, at most 500 characters.
 * Empty is valid here and means "remove the logo". Returns an error message or null.
 */
export function logoInputError(raw: string): string | null {
  const value = raw.trim();
  if (value === '') return null;
  if (value.length > LOGO_MAX_LENGTH) return `Keep the logo address to ${LOGO_MAX_LENGTH} characters or fewer.`;
  if (/\s/.test(value)) return 'The logo address cannot contain spaces.';
  if (/^\/(?!\/)/.test(value)) return null;
  if (/^https:\/\/[^/]/i.test(value)) return null;
  return 'Use an https:// address, or a site path that starts with /, for example /tenants/csc/logo-1.png.';
}
