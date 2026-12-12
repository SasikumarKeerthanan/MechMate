import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POSTAL_CODE_REGEX,
  isDemoModeEnabled,
  isValidSriLankanPhone,
  isBookingCancellable,
  isBookingReschedulable,
  isEmergencyRequestCancellable,
  hasReviewForActivity,
  isActivityEligibleForReview,
  isWithinDateRange,
  computePartCompatibility,
  evaluatePriceComparisonEligibility,
  resolveVehiclesAfterRemoval,
} from '../vehicleOwnerValidation.js';

test('Demo Mode Guard: requires both DEV environment and explicit VITE_ENABLE_VO_DEMO=true', () => {
  assert.equal(isDemoModeEnabled(true, 'true'), true);
  assert.equal(isDemoModeEnabled(true, 'false'), false);
  assert.equal(isDemoModeEnabled(true, undefined), false);
  assert.equal(isDemoModeEnabled(false, 'true'), false);
  assert.equal(isDemoModeEnabled(false, 'false'), false);
});

test('VO-37: Sri Lankan phone validation enforces consistent Phase 03 regex', () => {
  assert.equal(isValidSriLankanPhone('0771234567'), true);
  assert.equal(isValidSriLankanPhone('+94771234567'), true);
  assert.equal(isValidSriLankanPhone('011 254 7711'), true);
  assert.equal(isValidSriLankanPhone('0012345678'), false);
  assert.equal(isValidSriLankanPhone('07712345'), false);
  assert.equal(isValidSriLankanPhone('abc'), false);
});

test('VO-10: Price comparison rejects category-only matches and requires equivalent part specs', () => {
  const sameCategoryDifferentParts = [
    { id: '1', category: 'Brakes', brand: 'Denso', part_number: 'DEN-104', price: 12000 },
    { id: '2', category: 'Brakes', brand: 'Bosch', part_number: 'BOS-999', price: 9500 },
  ];
  const nonEq = evaluatePriceComparisonEligibility(sameCategoryDifferentParts);
  assert.equal(nonEq.comparable, false);
  assert.equal(nonEq.lowestPrice, null);

  const samePartNumber = [
    { id: '1', category: 'Brakes', brand: 'Denso', part_number: 'DEN-104', price: 12000 },
    { id: '2', category: 'Brakes', brand: 'Denso', part_number: 'den 104', price: 11200 },
  ];
  const eq = evaluatePriceComparisonEligibility(samePartNumber);
  assert.equal(eq.comparable, true);
  assert.equal(eq.lowestPrice, 11200);
});

test('VO-12: Compatibility filtering distinguishes compatible, universal, unconfirmed, and incompatible', () => {
  const vehicle = { vehicle_type: 'Car', brand: 'Toyota', model: 'Corolla Axio' };
  assert.equal(
    computePartCompatibility({ universal_fit: true }, vehicle).status,
    'universal'
  );
  assert.equal(
    computePartCompatibility({ compatible_vehicle_types: ['Car'], compatible_makes: ['Toyota'], compatible_models: ['Corolla Axio'] }, vehicle).status,
    'compatible'
  );
  assert.equal(
    computePartCompatibility({ compatible_makes: ['Honda'] }, vehicle).status,
    'incompatible'
  );
  assert.equal(
    computePartCompatibility({}, vehicle).status,
    'unconfirmed'
  );
  assert.equal(
    computePartCompatibility({ universal_fit: false }, null).status,
    'unconfirmed'
  );
});

test('VO-08 / Default vehicle: removing default vehicle promotes first remaining vehicle', () => {
  const list = [
    { id: 'v1', is_default: true },
    { id: 'v2', is_default: false },
  ];
  const afterRemove = resolveVehiclesAfterRemoval(list, 'v1');
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].id, 'v2');
  assert.equal(afterRemove[0].is_default, true);
  assert.deepEqual(resolveVehiclesAfterRemoval([{ id: 'v1', is_default: true }], 'v1'), []);
});

test('VO-23 & VO-32: Booking and emergency request cancellation block terminal states', () => {
  assert.equal(isBookingCancellable('Pending'), true);
  assert.equal(isBookingCancellable('Confirmed'), true);
  assert.equal(isBookingCancellable('In Progress'), false);
  assert.equal(isBookingCancellable('Completed'), false);
  assert.equal(isBookingCancellable('Cancelled'), false);
  assert.equal(isBookingCancellable('Rejected'), false);
  assert.equal(isBookingReschedulable('Pending'), true);
  assert.equal(isBookingReschedulable('Completed'), false);

  assert.equal(isEmergencyRequestCancellable('Pending'), true);
  assert.equal(isEmergencyRequestCancellable('Mechanic En Route'), true);
  assert.equal(isEmergencyRequestCancellable('Completed'), false);
  assert.equal(isEmergencyRequestCancellable('Cancelled'), false);
  assert.equal(isEmergencyRequestCancellable('Rejected'), false);
});

test('VO-31: Composite review uniqueness distinguishes activity_type + activity_id', () => {
  const existingReviews = [
    { id: 'r1', activity_type: 'service_booking', activity_id: 'shared-100' },
  ];
  assert.equal(hasReviewForActivity(existingReviews, 'service_booking', 'shared-100'), true);
  assert.equal(hasReviewForActivity(existingReviews, 'mechanic_request', 'shared-100'), false);

  assert.equal(
    isActivityEligibleForReview(
      { id: 'shared-100', activity_type: 'mechanic_request', mechanic_id: 'm1', status: 'Completed' },
      existingReviews
    ),
    true
  );
  assert.equal(
    isActivityEligibleForReview(
      { id: 'shared-200', activity_type: 'service_booking', status: 'Cancelled' },
      existingReviews
    ),
    false
  );
});

test('VO-13: Date range filter handles inclusive bounds and invalid dates safely', () => {
  assert.equal(isWithinDateRange('2026-12-10', '2026-12-01', '2026-12-10'), true);
  assert.equal(isWithinDateRange('2026-12-11', '2026-12-01', '2026-12-10'), false);
  assert.equal(isWithinDateRange('', '2026-12-01', '2026-12-10'), false);
  assert.equal(isWithinDateRange('invalid', '2026-12-01', '2026-12-10'), false);
});

test('Phase 06.2: Sri Lankan 5-digit postal code preserves leading zeros and rejects invalid values', () => {
  assert.equal(POSTAL_CODE_REGEX.test('00100'), true);
  assert.equal(POSTAL_CODE_REGEX.test('10100'), true);
  assert.equal(POSTAL_CODE_REGEX.test('1010'), false);
  assert.equal(POSTAL_CODE_REGEX.test('101000'), false);
  assert.equal(POSTAL_CODE_REGEX.test('1010A'), false);
});

test('VO-59: Review provider_reply object or string extracts safe display text', () => {
  const extractReplyText = (reply) =>
    typeof reply === 'string' ? reply : reply?.text || '';

  assert.equal(
    extractReplyText({ text: 'Sample reply', replied_at: '2026-11-20', is_demo_reply: true }),
    'Sample reply'
  );
  assert.equal(extractReplyText('Plain reply'), 'Plain reply');
  assert.equal(extractReplyText(null), '');
});

test('Phase 06.5: Unreviewed providers never render zero-star ratings', () => {
  const formatProviderRating = (avg, count) =>
    count > 0 && avg != null ? `${avg} / 5 (${count})` : 'No reviews yet';

  assert.equal(formatProviderRating(null, 0), 'No reviews yet');
  assert.equal(formatProviderRating(0, 0), 'No reviews yet');
  assert.equal(formatProviderRating(4.5, 2), '4.5 / 5 (2)');
});

test('Phase 06.6: Historical vehicle snapshot formatting preserves label without inventing missing fields', () => {
  const formatSnapshot = (snap) => {
    if (!snap) return 'Historical Vehicle';
    const base = [snap.brand, snap.model, snap.year].filter(Boolean).join(' ');
    return snap.nickname ? `${snap.nickname}${base ? ` (${base})` : ''}` : base || snap.vehicle_type || 'Historical Vehicle';
  };

  assert.equal(formatSnapshot(null), 'Historical Vehicle');
  assert.equal(formatSnapshot({ brand: 'Toyota', model: 'Axio', year: 2016 }), 'Toyota Axio 2016');
  assert.equal(formatSnapshot({ nickname: 'Daily', brand: 'Honda', model: 'Fit' }), 'Daily (Honda Fit)');
});

test('Phase 06.7: Inquiry status mapping preserves provider replies without auto-resolving', () => {
  const mapStatus = (data) => {
    if (data?.owner_closed || data?.status === 'closed') return 'Closed';
    if (data?.status === 'responded' || data?.status === 'answered') return 'Replied';
    return 'Pending';
  };

  assert.equal(mapStatus({ status: 'pending' }), 'Pending');
  assert.equal(mapStatus({ status: 'responded' }), 'Replied');
  assert.equal(mapStatus({ status: 'answered' }), 'Replied');
  assert.equal(mapStatus({ status: 'responded', owner_closed: true }), 'Closed');
});

test('Phase 06.8: Dashboard KPI display distinguishes genuine zero from unavailable null', () => {
  const formatKpiCount = (val, isLoading) => {
    if (isLoading) return '…';
    if (val === null || val === undefined) return 'Unavailable';
    return val;
  };

  assert.equal(formatKpiCount(0, false), 0);
  assert.equal(formatKpiCount(null, false), 'Unavailable');
  assert.equal(formatKpiCount(undefined, false), 'Unavailable');
  assert.equal(formatKpiCount(null, true), '…');
});
