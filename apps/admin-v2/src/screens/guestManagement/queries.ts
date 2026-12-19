import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APIError } from '@badminton/ui-shared';
import { useAdminApi } from '../../lib/useAdminApi';
import { useAdminAuth } from '../../auth/AdminAuthContext';
import { useAdminTenant } from '../../auth/AdminTenantContext';
import { branchScopes } from './helpers';
import { newIdempotencyKey } from './reservationHelpers';
import type {
  AvailabilityOverride,
  AvailabilityPattern,
  AvailabilitySlot,
  AvailabilityWindow,
  Branch,
  BookingGuestDetail,
  CancelPreview,
  GuestInventoryGrid,
  GuestLedgerRow,
  GuestLookupResult,
  GuestMonthSummary,
  Group,
  GuestOccupancyDashboard,
  ManualBookingResult,
  ManualPaymentMethod,
  ResourcePool,
  Tenant,
  WalkInResult,
} from './types';

/**
 * F-220: the config screen's read queries, adapted from admin-web's identically-named hooks.
 * The one substantive difference: the tenant id + roles come from admin-v2's own contexts
 * (`useAdminTenant` / `useAdminAuth`), not `ui-shared`'s hostname-bound `useTenant`/`useAuth`.
 *
 * Branch scoping is applied client-side after the fetch, exactly as admin-web does it: an
 * `owner` sees every branch; a `branch_manager:<id>` sees only the branches its roles name.
 */

export function useBranches() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  const { user } = useAdminAuth();
  const scopes = branchScopes(user?.roles || []);
  return useQuery({
    queryKey: ['court-groups', 'branches', tenant?.id],
    enabled: !!tenant?.id,
    queryFn: async () => {
      // Draft branches are an owner view. S1: a scoped manager must NOT send includeDraft=true:
      // tenant-management sets 403 before it swallows the owner-check failure, so the response is
      // `403` with the branch list in its body and the client rejects it - every screen's branch
      // list then fails for a manager (found live while building S1; backend defect described to
      // Chief, not fixed here). Without the flag it is a clean 200 with the ACTIVE branches.
      const isOwner = !!user?.roles?.includes('owner');
      const branches = await api.get<Branch[]>(`/tenant/tenants/${tenant?.id}/branches${isOwner ? '?includeDraft=true' : ''}`);
      return isOwner ? branches : branches.filter((branch) => scopes.includes(branch.id));
    },
  });
}

export function usePools(branchId?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['court-groups', 'pools', branchId],
    enabled: !!branchId,
    queryFn: () => api.get<ResourcePool[]>(`/slot-engine/branches/${branchId}/resource-pools`),
  });
}

export function usePatterns(poolId?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['court-groups', 'patterns', poolId],
    enabled: !!poolId,
    queryFn: () => api.get<AvailabilityPattern[]>(`/slot-engine/resource-pools/${poolId}/availability-patterns`),
  });
}

export function useOverrides(poolId?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['court-groups', 'overrides', poolId],
    enabled: !!poolId,
    queryFn: () => api.get<AvailabilityOverride[]>(`/slot-engine/resource-pools/${poolId}/availability-overrides`),
  });
}

export function useAvailability(poolId?: string, date?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['court-groups', 'availability', poolId, date],
    enabled: !!poolId && !!date,
    queryFn: () => api.get<AvailabilitySlot[]>(`/slot-engine/resource-pools/${poolId}/availability?date=${date}`),
  });
}

// ---------------------------------------------------------------------------
// F-229 Step 5 — walk-in reservation flow
// ---------------------------------------------------------------------------

/** `not-found` is a real UI state (enter a name → walk-in create), not an error. */
export type GuestLookupOutcome =
  | { status: 'found'; user: GuestLookupResult }
  | { status: 'not-found' };

/** Exactly one of phone or email identifies the target — same rule `GET /identity/users/lookup` enforces server-side. */
export type GuestLookupIdentifier = { phone: string } | { email: string };

/**
 * F-229 (phone), generalized F-228 Step 6 (email): look up a guest by phone or email.
 * `GET /identity/users/lookup` — owner/branch_manager JWT + tenant-matched. A 404
 * (`USER_NOT_FOUND`) resolves to a `not-found` outcome; every other failure rejects.
 */
export function useGuestLookup() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  return useMutation<GuestLookupOutcome, Error, GuestLookupIdentifier>({
    mutationFn: async (identifier: GuestLookupIdentifier) => {
      const query = 'phone' in identifier
        ? `phone=${encodeURIComponent(identifier.phone)}`
        : `email=${encodeURIComponent(identifier.email)}`;
      try {
        const user = await api.get<GuestLookupResult>(
          `/identity/users/lookup?tenantId=${tenant?.id}&${query}`,
        );
        return { status: 'found', user };
      } catch (err) {
        if (err instanceof APIError && err.statusCode === 404) return { status: 'not-found' };
        throw err;
      }
    },
  });
}

/**
 * F-228 Step 6: promote a found guest to MEMBER. `PATCH /identity/users/:id/type` — Step 5's
 * admin-JWT dual-path, tenant-scoped server-side against the target row's own tenantId.
 */
export function usePromoteToMember() {
  const api = useAdminApi();
  return useMutation<GuestLookupResult, Error, { userId: string }>({
    mutationFn: ({ userId }) => api.patch<GuestLookupResult>(`/identity/users/${userId}/type`, { userType: 'MEMBER' }),
  });
}

/** F-229: find-or-create the lightweight GUEST account for a walk-in (Step 2, no OTP). */
export function useCreateWalkIn() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  return useMutation<WalkInResult, Error, { phone: string; name: string }>({
    mutationFn: ({ phone, name }) =>
      api.post<WalkInResult>('/identity/users/walk-in', { phone, name, tenantId: tenant?.id }),
  });
}

/**
 * F-229 Step 6: the pool's guest ledger — every guest booking with its payment status joined
 * and the Cash/UPI/Link method already derived server-side (`GET /resource-pools/:id/guest-ledger`,
 * Step 4). Owner / branch_manager, pool-scoped.
 */
export function useGuestLedger(poolId?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['guest-ledger', poolId],
    enabled: !!poolId,
    queryFn: () => api.get<GuestLedgerRow[]>(`/slot-engine/resource-pools/${poolId}/guest-ledger`),
  });
}

/**
 * Step 2 (pay-at-venue): record cash / UPI received for a booking that is already HELD
 * (`POST /payment/bookings/:id/record-payment`). One Idempotency-Key per dialog attempt is
 * passed in by the caller so a retry of the same attempt cannot double-record.
 */
export function useRecordPayment(poolId?: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  return useMutation<
    ManualBookingResult,
    Error,
    { bookingId: string; paymentMethod: 'cash' | 'upi_qr'; upiTransactionId?: string; idempotencyKey: string }
  >({
    mutationFn: ({ bookingId, idempotencyKey, ...body }) =>
      api.post<ManualBookingResult>(`/payment/bookings/${bookingId}/record-payment`, body, {
        'Idempotency-Key': idempotencyKey,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['guest-ledger', poolId] }),
  });
}

/** F-229: record a manual / walk-in booking (Step 3 — cash / razorpay_link / upi_qr). */
export function useCreateManualBooking() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  return useMutation<
    ManualBookingResult,
    Error,
    {
      branchId: string;
      resourcePoolId: string;
      resourceId?: string;
      windowId: string;
      userId: string;
      negotiatedPrice: number;
      paymentMethod: ManualPaymentMethod;
      upiTransactionId?: string;
      /** F-276: set only for the "place a guest in this released slot" flow — see WalkInBookingFlow. */
      releaseGroupId?: string;
    }
  >({
    mutationFn: (body) =>
      api.post<ManualBookingResult>(
        '/payment/bookings/manual',
        { ...body, tenantId: tenant?.id },
        { 'Idempotency-Key': newIdempotencyKey() },
      ),
  });
}

/**
 * F-220 §3.2 / F-224 — save branch-wide guest Standard/Peak pricing. Partial update: pass only
 * the fields a given Save button owns (the Peak Hours block and the Rates block save
 * independently). Owner-only + GUEST_BOOKING-gated server-side (`tenant-management`).
 */
export function useSaveGuestPricing(branchId?: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  const { tenant } = useAdminTenant();
  return useMutation({
    mutationFn: (body: {
      guestStandardRate?: number;
      guestPeakRate?: number | null;
      guestPeakWindows?: { start: string; end: string }[];
    }) => api.patch<Branch>(`/tenant/branches/${branchId}/guest-pricing`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courtGroupsKeys.branches(tenant?.id) });
    },
  });
}

const tenantRatesKey = (tenantId?: string) => ['court-groups', 'tenant-rates', tenantId] as const;

/** F-133 §5: the two tenant-wide member batch pricing defaults. Tenant-scoped, not branch-scoped
 *  -- unlike `useSaveGuestPricing` above, no branchId. */
export function useTenantRates() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  return useQuery({
    queryKey: tenantRatesKey(tenant?.id),
    enabled: !!tenant?.id,
    queryFn: () => api.get<Tenant>(`/tenant/tenants/${tenant?.id}`),
  });
}

export function useSaveMemberRates() {
  const api = useAdminApi();
  const qc = useQueryClient();
  const { tenant } = useAdminTenant();
  return useMutation({
    mutationFn: (body: { memberPeakDefaultRate?: number | null; memberNonPeakDefaultRate?: number | null }) =>
      api.patch<Tenant>(`/tenant/tenants/${tenant?.id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: tenantRatesKey(tenant?.id) }),
  });
}

/** F-133 §2: create a batch (Group). Owner/branch_manager-in-scope + MEMBER_MANAGEMENT write,
 *  enforced server-side by `requirePoolScope` -- same posture as member-group-assignments. */
export function useCreateGroup() {
  const api = useAdminApi();
  return useMutation({
    mutationFn: (body: {
      name: string;
      resourcePoolId: string;
      daysOfWeek: string;
      startTime: string;
      isPeak: boolean;
      customRate?: number;
    }) => api.post<Group>('/slot-engine/groups', body),
  });
}

/** F-133 Slice C: list batches, scoped to a pool (mirrors usePools' own shape). */
export function useGroups(resourcePoolId?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['court-groups', 'groups', resourcePoolId],
    enabled: !!resourcePoolId,
    queryFn: () => api.get<Group[]>(`/slot-engine/groups?resourcePoolId=${resourcePoolId}`),
  });
}

/** F-133 Slice D: every batch the caller can see (GET /groups with no resourcePoolId -- the
 *  server already scopes this by role, owner sees every branch, branch_manager only its own).
 *  Relocation targets are real tenant-wide, not limited to the source batch's own court -- a
 *  real relocation will often move a member to a different court's batch entirely. */
export function useAllGroups() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  return useQuery({
    queryKey: ['court-groups', 'groups', 'all', tenant?.id],
    enabled: !!tenant?.id,
    queryFn: () => api.get<Group[]>(`/slot-engine/groups`),
  });
}

export type GroupRosterRow = {
  userId: string;
  memberPhone: string;
  assignmentId: string;
  state: 'ATTENDED' | 'DECLINED' | 'NO_RESPONSE' | 'NO_DATA';
  confirmedAt: string | null;
  declinedAt: string | null;
};

/** F-133 Slice C: a batch's real ACTIVE roster for a given date (defaults server-side to today,
 *  branch-local). Empty array is the real "no members yet" state -- rendered as such, not hidden. */
export function useGroupRoster(groupId?: string, date?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['court-groups', 'roster', groupId, date],
    enabled: !!groupId,
    queryFn: () => api.get<GroupRosterRow[]>(`/slot-engine/groups/${groupId}/roster${date ? `?date=${date}` : ''}`),
  });
}

/** F-133 Slice C: the real missing link Slices A/B never built -- nothing previously set
 *  MemberGroupAssignment.groupId, so no assignment could ever join a batch. resourcePoolId/
 *  daysOfWeek/startTime are intentionally NOT sent -- the server derives them from the group
 *  itself. startDate IS sometimes sent (F-133 Slice D): the create route defaults it to now(),
 *  it does NOT derive it from the group -- relocating into a batch that hasn't started its own
 *  cycle yet needs the new assignment queued for the target's real startDate, not made ACTIVE
 *  today, so the caller passes it explicitly for that case only. */
export function useAddGroupMember() {
  const api = useAdminApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, userId, startDate }: { groupId: string; userId: string; startDate?: string }) =>
      api.post(`/slot-engine/member-group-assignments`, { groupId, userId, ...(startDate ? { startDate } : {}) }),
    onSuccess: (_data, { groupId }) => qc.invalidateQueries({ queryKey: ['court-groups', 'roster', groupId] }),
  });
}

/** F-133 Slice D — "Remove": suspends the assignment. The server now also sets endDate to the
 *  real suspension moment (the required fix this slice exists for) -- this hook just triggers it,
 *  no client-supplied endDate. Also the first half of "Relocate" into an already-live target
 *  batch (suspend old + useAddGroupMember for new), composed in the calling component. */
export function useSuspendAssignment() {
  const api = useAdminApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ assignmentId }: { assignmentId: string; groupId?: string }) =>
      api.patch(`/slot-engine/member-group-assignments/${assignmentId}`, { status: 'SUSPENDED' }),
    onSuccess: (_data, vars) => {
      if (vars.groupId) qc.invalidateQueries({ queryKey: ['court-groups', 'roster', vars.groupId] });
    },
  });
}

export type ExpiringBatch = { groupId: string; groupName: string; resourcePoolId: string; assignmentIds: string[] };
export type ExpiringBranch = { branchId: string; tenantId: string; batches: ExpiringBatch[] };

/** F-133 Slice E: real batches with at least one ACTIVE member expiring this month, branch-scoped
 *  the same way GET /groups already is. No "is it the 20th" gate here (unlike the sweep's own
 *  reminder) -- an admin can browse this any day. */
export function useExpiringRenewals() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  return useQuery({
    queryKey: ['court-groups', 'expiring-renewals', tenant?.id],
    enabled: !!tenant?.id,
    queryFn: () => api.get<ExpiringBranch[]>(`/slot-engine/groups/expiring-renewals`),
  });
}

/** F-133 Slice E: "renew this batch" -- one real assignment at a time through the existing,
 *  now-fixed /renew route (branches server-side on groupId, no termPreset for a batch). No bulk
 *  backend endpoint; the caller loops assignmentIds and reports real per-item failures rather
 *  than assuming all-or-nothing success. */
export function useRenewAssignment() {
  const api = useAdminApi();
  return useMutation({
    mutationFn: ({ assignmentId }: { assignmentId: string }) =>
      api.post(`/slot-engine/member-group-assignments/${assignmentId}/renew`, {}),
  });
}

/**
 * F-220 §3.1 / F-225 — save which courts guests may book, per pool. `authorizedByPool` maps a
 * pool id to its authorised resource ids; each entry is a whole-pool replace on the server
 * (`PATCH /slot-engine/resource-pools/:id/guest-court-eligibility`). Owner-only + GUEST_BOOKING-
 * gated server-side. Fanned out per pool (JBC = one pool per branch → one call), the same shape
 * as Special Hours.
 */
export function useSaveGuestCourts(branchId?: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (authorizedByPool: Record<string, string[]>) =>
      Promise.all(
        Object.entries(authorizedByPool).map(([poolId, authorizedResourceIds]) =>
          api.patch(`/slot-engine/resource-pools/${poolId}/guest-court-eligibility`, { authorizedResourceIds }),
        ),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courtGroupsKeys.pools(branchId) });
    },
  });
}

/**
 * Step 3 — rename one court (`PATCH /slot-engine/resource-pools/:id/resources/:resourceId`).
 * Admin-gated + GUEST_BOOKING write-gated server-side; a rename never touches booking data.
 * Invalidates the branch's pools query so every court label refreshes.
 */
export function useRenameCourt(branchId?: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ poolId, resourceId, name }: { poolId: string; resourceId: string; name: string }) =>
      api.patch(`/slot-engine/resource-pools/${poolId}/resources/${resourceId}`, { name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courtGroupsKeys.pools(branchId) });
      // Inventory grid, ledger and dashboard embed court names.
      qc.invalidateQueries({ queryKey: ['guest-occupancy-dashboard'] });
    },
  });
}

/**
 * F-220 §3.3 — save the tiered guest cancellation/refund policy. Writes
 * `PUT /slot-engine/resource-pools/:id/booking-rule` (upsert keyed on the pool) with a
 * `cancellationPolicyJson` of exactly three tiers. Fanned out per pool, same shape as
 * Authorized Guest Courts / Special Hours.
 *
 * `applyGlobally: false` → the current branch's pools only (passed in from the section's
 * already-loaded `usePools(branchId)`, no extra fetch). `applyGlobally: true` → tenant-wide:
 * every branch, every pool (the mockup's own handler loops every branch key).
 *
 * The route is owner-gated in the UI (this screen's convention) but NOT yet server-side — see
 * `pending-findings.md` "booking-rule-route-missing-owner-and-entitlement-gate".
 */
export function useSaveCancellationPolicy(branchId?: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  const { tenant } = useAdminTenant();
  return useMutation({
    mutationFn: async (args: {
      tiers: { hours: number; percent: number }[]; // exactly 3, already validated
      applyGlobally: boolean;
      branchPools: ResourcePool[]; // current branch's pools, already loaded
    }) => {
      const cancellationPolicyJson = {
        type: 'tiered' as const,
        tiers: args.tiers.map((t) => ({ min_hours_before_slot: t.hours, refund_percent: t.percent })),
      };
      let pools = args.branchPools;
      if (args.applyGlobally) {
        const branches = await api.get<Branch[]>(`/tenant/tenants/${tenant?.id}/branches?includeDraft=true`);
        const perBranch = await Promise.all(
          branches.map((b) => api.get<ResourcePool[]>(`/slot-engine/branches/${b.id}/resource-pools`)),
        );
        pools = perBranch.flat();
      }
      // Dedupe by pool id before the fan-out: `includeDraft=true` can return a draft + published
      // row for the same branch, which would otherwise PUT the same pool twice (idempotent, but
      // wasteful). Also guards the current branch's pool appearing in more than one list.
      const uniquePoolIds = [...new Set(pools.map((p) => p.id))];
      await Promise.all(
        uniquePoolIds.map((id) => api.put(`/slot-engine/resource-pools/${id}/booking-rule`, { cancellationPolicyJson })),
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courtGroupsKeys.pools(branchId) });
      qc.invalidateQueries({ queryKey: courtGroupsKeys.branches(tenant?.id) });
    },
  });
}

/**
 * F-220 §3.4 / F-238 — Dynamic Guest Scheduler. Writes `AvailabilityPattern` directly via the
 * same routes the legacy admin-web Scheduling screen already uses — including the new F-211
 * write-time operating-hours guard and the new F-237 owner check, both server-side.
 */
export function useSaveGuestSlot(poolId?: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      daysOfWeek: string;
      startTime: string;
      endTime: string;
      slotDurationMinutes: number;
      capacity: number;
      pricingMode?: 'FLAT' | 'PER_PERSON';
      price?: number;
    }) =>
      api.post<AvailabilityPattern>(`/slot-engine/resource-pools/${poolId}/availability-patterns`, {
        ...input,
        status: 'ACTIVE',
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: courtGroupsKeys.patterns(poolId) }),
  });
}

export function useDeleteGuestSlot(poolId?: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patternId: string) =>
      api.delete(`/slot-engine/resource-pools/${poolId}/availability-patterns/${patternId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: courtGroupsKeys.patterns(poolId) }),
  });
}

// ---------------------------------------------------------------------------
// F-250 — Guest Occupancy Dashboard + Guest Slot Inventory
// ---------------------------------------------------------------------------

/** `GET /branches/:id/guest-occupancy-dashboard?date=` — real branch-scoped guest metrics. */
export function useGuestOccupancyDashboard(branchId?: string, date?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['guest-occupancy-dashboard', branchId, date],
    enabled: !!branchId && !!date,
    queryFn: () => api.get<GuestOccupancyDashboard>(`/slot-engine/branches/${branchId}/guest-occupancy-dashboard?date=${date}`),
  });
}

/** `GET /branches/:id/guest-inventory-grid?date=&poolId=` — the Court×Hour cell states. */
export function useGuestInventoryGrid(branchId?: string, poolId?: string, date?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['guest-inventory-grid', branchId, poolId, date],
    enabled: !!branchId && !!poolId && !!date,
    queryFn: () =>
      api.get<GuestInventoryGrid>(`/slot-engine/branches/${branchId}/guest-inventory-grid?date=${date}&poolId=${poolId}`),
  });
}

/**
 * F-258 Phase 1: the Dashboard's "This Month" tab — branch-wide totals for a calendar month
 * (`GET /branches/:id/guest-month-summary?month=`), reusing computeBranchGuestDay's pattern
 * server-side, not guest-ledger's per-pool route.
 */
export function useGuestMonthSummary(branchId?: string, month?: string) {
  const api = useAdminApi();
  return useQuery({
    queryKey: ['guest-month-summary', branchId, month],
    enabled: !!branchId && !!month,
    queryFn: () => api.get<GuestMonthSummary>(`/slot-engine/branches/${branchId}/guest-month-summary?month=${month}`),
  });
}

/**
 * F-250: create the one-off `AvailabilityWindow` for a genuinely empty Inventory cell — the
 * existing `POST /resource-pools/:id/availability-windows` route (F-091-gated, entitlement +
 * pool-scoped), first frontend caller.
 */
export function useCreateAvailabilityWindow(poolId?: string) {
  const api = useAdminApi();
  return useMutation<AvailabilityWindow, Error, { resourceId?: string; startTime: string; endTime: string }>({
    mutationFn: (body) => api.post<AvailabilityWindow>(`/slot-engine/resource-pools/${poolId}/availability-windows`, body),
  });
}

/**
 * F-250: cancel a guest booking made through the walk-in flow, from the Inventory grid's
 * booked-cell detail view. Reuses the existing `POST /bookings/:id/cancel` route — already
 * reachable by an owner/branch_manager admin JWT via `requireBookingAccess`'s generic path
 * (confirmed in the F-250 plan's blast-radius check); this is its first admin-v2 caller.
 */
export function useCancelBooking() {
  const api = useAdminApi();
  return useMutation<unknown, Error, { bookingId: string }>({
    mutationFn: ({ bookingId }) => api.post(`/slot-engine/bookings/${bookingId}/cancel`),
  });
}

/**
 * F-252: real refund preview before an admin confirms a cancel — same `cancel-preview` route
 * and two-step pattern `CancelBookingModal.tsx` (guest-pwa) already uses, reused rather than a
 * bare one-click cancel (Q12).
 */
export function useCancelPreview() {
  const api = useAdminApi();
  return useMutation<CancelPreview, Error, { bookingId: string }>({
    mutationFn: ({ bookingId }) => api.get<CancelPreview>(`/slot-engine/bookings/${bookingId}/cancel-preview`),
  });
}

/**
 * F-252: the Inventory grid's tap-through detail for a Booked/Completed/Cancelled cell —
 * `GET /bookings/:id/guest-detail`, first admin-v2 caller. A mutation (not a query) since it's
 * fetched on-demand when a detail modal opens, not kept live/cached against a cell.
 */
export function useBookingGuestDetail() {
  const api = useAdminApi();
  return useMutation<BookingGuestDetail, Error, { bookingId: string }>({
    mutationFn: ({ bookingId }) => api.get<BookingGuestDetail>(`/slot-engine/bookings/${bookingId}/guest-detail`),
  });
}

/** Query-key builders so mutations can invalidate exactly what they touched. */
export const courtGroupsKeys = {
  branches: (tenantId?: string) => ['court-groups', 'branches', tenantId] as const,
  pools: (branchId?: string) => ['court-groups', 'pools', branchId] as const,
  patterns: (poolId?: string) => ['court-groups', 'patterns', poolId] as const,
  overrides: (poolId?: string) => ['court-groups', 'overrides', poolId] as const,
  availability: (poolId?: string, date?: string) => ['court-groups', 'availability', poolId, date] as const,
};
