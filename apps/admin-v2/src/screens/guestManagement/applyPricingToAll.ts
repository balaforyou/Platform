import type { Branch } from './types';

export type PricingBody = {
  guestStandardRate: number;
  guestPeakRate: number | null;
  guestPeakWindows: { start: string; end: string }[];
};

export type ApplyResult = { branchId: string; name: string; ok: boolean; error?: string };

/**
 * The values currently SAVED for a branch, as the one body `PATCH /tenant/branches/:id/guest-pricing`
 * accepts. Null when the branch has no standard rate saved (nothing meaningful to copy).
 */
export function savedPricingBody(branch: Branch | undefined): PricingBody | null {
  if (!branch || branch.guestStandardRate == null || branch.guestStandardRate === '') return null;
  const windows = (branch.guestPeakWindows ?? []).map((w) => ({ start: w.start, end: w.end }));
  const peak = branch.guestPeakRate == null || branch.guestPeakRate === '' ? null : Number(branch.guestPeakRate);
  return { guestStandardRate: Number(branch.guestStandardRate), guestPeakRate: peak, guestPeakWindows: windows };
}

/** Plain-language lines for the confirmation dialog: exactly what will be copied. */
export function describePricing(body: PricingBody): string[] {
  const lines = [`Standard rate: ₹${body.guestStandardRate} per hour`];
  lines.push(body.guestPeakRate == null ? 'Peak rate: none' : `Peak rate: ₹${body.guestPeakRate} per hour`);
  lines.push(
    body.guestPeakWindows.length === 0
      ? 'Peak hours: none'
      : `Peak hours: ${body.guestPeakWindows.map((w) => `${w.start} to ${w.end}`).join(', ')}`,
  );
  return lines;
}

/**
 * Sends the body to each target branch ONE AFTER ANOTHER (never in parallel), recording a
 * per-branch result. A failure does not stop the remaining branches, and the PATCH is idempotent,
 * so a partial failure is safe to repeat.
 */
export async function applyPricingToBranches(
  targets: { id: string; name: string }[],
  body: PricingBody,
  patch: (branchId: string, body: PricingBody) => Promise<unknown>,
  onProgress?: (results: ApplyResult[]) => void,
): Promise<ApplyResult[]> {
  const results: ApplyResult[] = [];
  for (const t of targets) {
    try {
      await patch(t.id, body);
      results.push({ branchId: t.id, name: t.name, ok: true });
    } catch (e) {
      results.push({ branchId: t.id, name: t.name, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
    onProgress?.([...results]);
  }
  return results;
}
