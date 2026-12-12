import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canEvaluateMechanicRouteAccess,
  computeMechanicRatingSummary,
  filterAndSortAssistanceRequests,
  getMechanicStatusLabel,
  isMechanicDemoModeEnabled,
  isSameAsiaColomboDay,
  MECHANIC_ACTIVE_STATUSES,
  MECHANIC_TERMINAL_STATUSES,
  normalizeMechanicStatus,
  validateRejectionPayload,
} from '../mechanicValidation.js';

test('Phase 07.1: Mechanic demonstration mode requires both DEV and VITE_ENABLE_MECHANIC_DEMO=true', () => {
  assert.equal(isMechanicDemoModeEnabled(true, 'true'), true);
  assert.equal(isMechanicDemoModeEnabled(false, 'true'), false);
  assert.equal(isMechanicDemoModeEnabled(true, 'false'), false);
  assert.equal(isMechanicDemoModeEnabled(true, undefined), false);
});

test('Phase 07.1: Mechanic request status normalization and labels match Vehicle Owner contract', () => {
  assert.equal(normalizeMechanicStatus('Submitted'), 'pending');
  assert.equal(normalizeMechanicStatus('Mechanic Assigned'), 'accepted');
  assert.equal(normalizeMechanicStatus('Mechanic En Route'), 'en_route');
  assert.equal(normalizeMechanicStatus('arrived'), 'arrived');
  assert.equal(normalizeMechanicStatus('In Progress'), 'in_progress');
  assert.equal(normalizeMechanicStatus('Completed'), 'completed');
  assert.equal(normalizeMechanicStatus('Cancelled'), 'cancelled');
  assert.equal(normalizeMechanicStatus('Rejected'), 'rejected');
  assert.equal(normalizeMechanicStatus('unmapped_value'), 'unknown');

  assert.equal(getMechanicStatusLabel('en_route'), 'Mechanic En Route');
  assert.equal(getMechanicStatusLabel('weird'), 'Unknown');
});

test('Phase 07.1: Active vs terminal job classification excludes completed/cancelled/rejected from active', () => {
  assert.equal(MECHANIC_ACTIVE_STATUSES.includes('en_route'), true);
  assert.equal(MECHANIC_ACTIVE_STATUSES.includes('completed'), false);
  assert.equal(MECHANIC_TERMINAL_STATUSES.includes('completed'), true);
  assert.equal(MECHANIC_TERMINAL_STATUSES.includes('cancelled'), true);
  assert.equal(MECHANIC_TERMINAL_STATUSES.includes('rejected'), true);
});

test('Phase 07.1: Customer rating summary excludes unpublished/flagged reviews and never returns zero stars', () => {
  assert.deepEqual(computeMechanicRatingSummary([]), { average_rating: null, review_count: 0 });
  assert.deepEqual(
    computeMechanicRatingSummary([
      { status: 'pending', rating: 5, flagged: false },
      { status: 'published', rating: 5, flagged: true },
      { status: 'published', rating: 0, flagged: false },
    ]),
    { average_rating: null, review_count: 0 }
  );

  assert.deepEqual(
    computeMechanicRatingSummary([
      { status: 'published', rating: 5, flagged: false },
      { status: 'published', rating: 4, flagged: false },
      { status: 'pending', rating: 1, flagged: false },
    ]),
    { average_rating: 4.5, review_count: 2 }
  );
});

test('Phase 07.2 / MC-14: Mechanic route protection allows only approved email-verified Mechanic role', () => {
  assert.deepEqual(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'approved',
      approvalStatus: 'approved',
    }),
    { allowed: true, redirect: null }
  );

  assert.deepEqual(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'approved',
      approvalStatus: '',
    }),
    { allowed: true, redirect: null }
  );

  // Administrator must be denied Mechanic operational portal
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Administrator',
      emailVerified: true,
      status: 'active',
      approvalStatus: 'active',
    }).allowed,
    false
  );

  // Unverified, pending, rejected, suspended denied
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: false,
      status: 'approved',
      approvalStatus: 'approved',
    }).redirect,
    '/verify-email'
  );
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'pending',
      approvalStatus: 'pending',
    }).redirect,
    '/provider/status'
  );
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'suspended',
      approvalStatus: 'approved',
    }).redirect,
    '/provider/status'
  );
});

test('Phase 07.2: Assistance request filtering, search, sorting, and missing-field safety', () => {
  const sample = [
    {
      id: 'r1',
      reference_no: 'MR-1',
      vehicle_snapshot: { vehicle_type: 'Car', brand: 'Toyota', model: 'Axio' },
      breakdown_category: 'Battery or electrical problem',
      breakdown_description: 'Dead battery',
      urgency: 'High',
      location_summary: 'Nugegoda',
      status: 'pending',
      created_at: '2026-12-12T08:00:00+05:30',
    },
    {
      id: 'r2',
      reference_no: 'MR-2',
      vehicle_snapshot: { vehicle_type: 'Three-Wheeler', brand: 'Bajaj', model: 'RE' },
      breakdown_category: 'Engine or starting problem',
      urgency: 'Normal',
      status: 'pending',
      created_at: '2026-12-12T09:00:00+05:30',
    },
    {
      id: 'r3',
      status: 'accepted',
      urgency: 'High',
      created_at: '2026-12-12T10:00:00+05:30',
    },
  ];

  // Accepted requests excluded from New Requests listing
  assert.equal(filterAndSortAssistanceRequests(sample, {}).length, 2);
  // Urgency + search
  const highOnly = filterAndSortAssistanceRequests(sample, { urgency: 'high', q: '  nugegoda  ' });
  assert.equal(highOnly.length, 1);
  assert.equal(highOnly[0].id, 'r1');
  // Sort by urgency desc
  const byUrg = filterAndSortAssistanceRequests(sample, { sort: 'urgency_desc' });
  assert.equal(byUrg[0].id, 'r1');
});

test('Phase 07.2: Rejection reason validation and Asia/Colombo today boundary', () => {
  assert.equal(validateRejectionPayload({ reason: 'InvalidReason' }).valid, false);
  assert.equal(validateRejectionPayload({ reason: 'Other', otherText: '   no ' }).valid, false);
  assert.equal(validateRejectionPayload({ reason: 'Other', otherText: 'Too far from workshop' }).valid, true);
  assert.equal(validateRejectionPayload({ reason: 'Outside service area' }).valid, true);

  assert.equal(
    isSameAsiaColomboDay('2026-12-12T23:45:00+05:30', new Date('2026-12-12T12:00:00+05:30')),
    true
  );
  assert.equal(
    isSameAsiaColomboDay('2026-12-12T23:45:00+05:30', new Date('2026-12-13T00:05:00+05:30')),
    false
  );
  assert.equal(isSameAsiaColomboDay(null, new Date()), false);
});
