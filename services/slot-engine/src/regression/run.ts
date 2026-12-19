import path from 'path';
import { startServices, stopServices, runSections, allPassed, SERVICE_PORTS } from '@badminton/test-harness';
import { disconnectAvailabilityGenerationPrisma } from '../availabilityGeneration.js';
import { db, setupBaseFixtures, SlotEngineContext } from './_fixtures';

// EXPLICIT SECTION REGISTRY — never a directory scan. `_fixtures.ts` is imported
// as a helper module by the section files and can never be run as a section.
import { adminOperationsSections } from './admin-operations.regression';
import { guestBookingSections } from './guest-booking.regression';
import { lowOccupancyReleaseSections } from './low-occupancy-release.regression';
import { memberFlowSections } from './member-flow.regression';
import { availabilityGenerationSections } from './availability-generation.regression';
import { availabilityGenerationApiSections } from './availability-generation-api.regression';
import { coPlayerAndAlignmentSections } from './co-player-and-alignment.regression';
import { multiSlotBookingSections } from './multi-slot-booking.regression';
import { dailyBookingCapSections } from './daily-booking-cap.regression';
import { bookingOrdersSections } from './booking-orders.regression';
import { paymentGuardAndHoldPolicySections } from './payment-guard-and-hold-policy.regression';
import { courtSlotIndexSections } from './court-slot-index.regression';
import { nextAvailableDateSections } from './next-available-date.regression';
import { moduleEntitlementSections } from './module-entitlement.regression';
import { guestLedgerSections } from './guest-ledger.regression';
import { memberCollisionSweepSections } from './member-collision-sweep.regression';
import { memberMultiBatchAttendanceSections } from './member-multi-batch-attendance.regression';
import { groupRosterCalendarSections } from './group-roster-calendar.regression';
import { groupRelocateRemoveSections } from './group-relocate-remove.regression';
import { groupRenewalSections } from './group-renewal.regression';
import { groupTenantScopingSections } from './group-tenant-scoping.regression';
import { f044Phase2SchedulerSections } from './f044-phase2-scheduler.regression';
import { pooledCourtPlacementSections } from './pooled-court-placement.regression';
import { resourceRenameSections } from './resource-rename.regression';
import { closedDateSections } from './closed-date.regression';

async function main() {
  console.log('Starting local Slot Engine server...');

  const services = await startServices([
    {
      name: 'slot-engine',
      entry: path.join(__dirname, '../index.js'),
      port: SERVICE_PORTS.slotEngine,
    },
  ]);

  let passed = false;
  try {
    const context: SlotEngineContext = await setupBaseFixtures();

    // ORDER IS DELIBERATE and mirrors the pre-consolidation concurrency.test.ts
    // execution order (Test 0 → 1-4 → 5-6 → 7). Sections share the seeded pools
    // and mutate booking rows, so this is the sequence proven to pass. The
    // availability-generation sections are self-contained (own tenant ids) and
    // run last, followed by the two scenarios migrated out of Playwright.
    const results = await runSections<SlotEngineContext>(
      'slot-engine',
      [
        ...adminOperationsSections,
        ...guestBookingSections,
        ...lowOccupancyReleaseSections,
        ...memberFlowSections,
        ...availabilityGenerationSections,
        ...availabilityGenerationApiSections,
        ...coPlayerAndAlignmentSections,
        ...multiSlotBookingSections,
        ...dailyBookingCapSections,
        ...bookingOrdersSections,
        ...paymentGuardAndHoldPolicySections,
        ...courtSlotIndexSections,
        ...nextAvailableDateSections,
        ...moduleEntitlementSections,
        ...guestLedgerSections,
        ...memberCollisionSweepSections,
        ...memberMultiBatchAttendanceSections,
        ...groupRosterCalendarSections,
        ...groupRelocateRemoveSections,
        ...groupRenewalSections,
        ...groupTenantScopingSections,
        ...f044Phase2SchedulerSections,
        ...pooledCourtPlacementSections,
        ...resourceRenameSections,
        ...closedDateSections,
      ],
      context,
    );
    passed = allPassed(results);
  } catch (err) {
    console.error('slot-engine regression suite failed to run:', err);
  } finally {
    stopServices(services);
    await disconnectAvailabilityGenerationPrisma();
    await db.$disconnect();
  }

  process.exit(passed ? 0 : 1);
}

main();
