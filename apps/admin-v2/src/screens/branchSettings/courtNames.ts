export const COURT_NAME_MAX = 60;

/**
 * Client-side mirror of `PATCH /slot-engine/resource-pools/:id/resources/:resourceId`'s rules
 * (trim, 1-60 characters, unique within the pool ignoring case) so the form can show the problem
 * before a round trip. The server stays authoritative and answers 409 RESOURCE_NAME_TAKEN.
 * Returns an error message, or null when the name is acceptable.
 */
export function validateCourtName(
  raw: string,
  courtId: string,
  siblings: { id: string; name: string }[],
): string | null {
  const name = raw.trim();
  if (name.length === 0) return 'Enter a court name.';
  if (name.length > COURT_NAME_MAX) return `Keep the name to ${COURT_NAME_MAX} characters or fewer.`;
  const clash = siblings.some((s) => s.id !== courtId && s.name.trim().toLowerCase() === name.toLowerCase());
  return clash ? 'Another court in this group already has that name.' : null;
}
