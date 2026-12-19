import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, databaseNameAllowed, rateForHour, zonedInstant } from './seed-demo-bookings.mjs';

// node --test scripts/seed-demo-bookings.test.mjs

test('database guard accepts only disposable or demo database names', () => {
  assert.equal(databaseNameAllowed('postgresql://u@h:5432/badminton_db_test?schema=public'), true);
  assert.equal(databaseNameAllowed('postgresql://u@h:5432/badminton_db_e2e'), true);
  assert.equal(databaseNameAllowed('postgresql://u@h:5432/badminton_db_demo?x=1'), true);
  assert.equal(databaseNameAllowed('postgresql://u@h:5432/badminton_db?schema=public'), false);
  assert.equal(databaseNameAllowed('postgresql://u@h:5432/jbc_prod'), false);
  assert.equal(databaseNameAllowed(undefined), false);
});

test('zonedInstant maps branch wall-clock hours to the right UTC instant', () => {
  assert.equal(zonedInstant('2026-12-21', 7, 'Asia/Kolkata').toISOString(), '2026-12-21T01:30:00.000Z');
  assert.equal(zonedInstant('2026-12-21', 5, 'Asia/Kolkata').toISOString(), '2026-12-20T23:30:00.000Z');
  assert.equal(zonedInstant('2026-12-21', 7, 'UTC').toISOString(), '2026-12-21T07:00:00.000Z');
});

test('addDays rolls across month and year ends', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('rateForHour: peak window [06:00, 10:00) means 6, 7, 8, 9 are peak and 10 is standard', () => {
  const b = { guestStandardRate: '400.00', guestPeakRate: '600.00', guestPeakWindows: [{ start: '06:00', end: '10:00' }] };
  assert.deepEqual([5, 6, 7, 8, 9, 10, 18].map((h) => rateForHour(h, b)), [400, 600, 600, 600, 600, 400, 400]);
});
