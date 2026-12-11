/**
 * Centralised pure validation, compatibility, and eligibility helpers
 * for the MechMate Vehicle Owner frontend module.
 */

export const SL_PHONE_REGEX = /^(?:\+94|0)[1-9][0-9]{8}$/;
export const POSTAL_CODE_REGEX = /^\d{5}$/;

export function isDemoModeEnabled(isDev, envFlag) {
  return Boolean(isDev && envFlag === 'true');
}

export const BOOKING_TERMINAL_STATUSES = ['Completed', 'Cancelled', 'Rejected'];
export const EMERGENCY_TERMINAL_STATUSES = ['Completed', 'Cancelled', 'Rejected'];
export const EMERGENCY_REQUEST_FLOW = [
  'Pending',
  'Accepted',
  'Mechanic En Route',
  'Arrived',
  'In Progress',
  'Completed',
];

export function isValidSriLankanPhone(value) {
  if (typeof value !== 'string') return false;
  const cleaned = value.trim().replace(/\s+/g, '');
  return SL_PHONE_REGEX.test(cleaned);
}

export function normalizeSriLankanPhone(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, '');
}

export function isBookingCancellable(status) {
  return Boolean(status) && !BOOKING_TERMINAL_STATUSES.includes(status) && status !== 'In Progress';
}

export function isBookingReschedulable(status) {
  return Boolean(status) && !BOOKING_TERMINAL_STATUSES.includes(status) && status !== 'In Progress';
}

export function isEmergencyRequestCancellable(status) {
  return Boolean(status) && !EMERGENCY_TERMINAL_STATUSES.includes(status);
}

/**
 * VO-31: Composite review uniqueness check using (activity_type, activity_id).
 */
export function hasReviewForActivity(reviews = [], activityType, activityId) {
  if (!activityId) return false;
  return reviews.some((r) => {
    if (r.activity_type && activityType) {
      return r.activity_type === activityType && r.activity_id === activityId;
    }
    return r.activity_id === activityId;
  });
}

export function isActivityEligibleForReview(activity, reviews = []) {
  if (!activity || activity.status !== 'Completed') return false;
  if (activity.activity_type === 'mechanic_request' && !activity.mechanic_id) return false;
  return !hasReviewForActivity(reviews, activity.activity_type, activity.id || activity.activity_id);
}

/**
 * VO-13: Safe inclusive date-range filter (YYYY-MM-DD strings).
 */
export function isWithinDateRange(dateValue, fromDate, toDate) {
  if (!fromDate && !toDate) return true;
  if (!dateValue || typeof dateValue !== 'string') return false;
  const normalized = dateValue.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  if (fromDate && normalized < fromDate) return false;
  if (toDate && normalized > toDate) return false;
  return true;
}

/**
 * VO-12: Dedicated spare part compatibility classification.
 * Never treats unknown compatibility as confirmed.
 */
export function computePartCompatibility(part, activeVehicle) {
  if (!activeVehicle) {
    return { status: 'unconfirmed', label: 'Select vehicle to check fit', badgeClass: 'vo-badge--slate' };
  }
  if (part?.universal_fit) {
    return { status: 'universal', label: 'Universal fit', badgeClass: 'vo-badge--blue' };
  }

  const types = part?.compatible_vehicle_types || [];
  const makes = part?.compatible_makes || [];
  const models = part?.compatible_models || [];

  if (types.length === 0 && makes.length === 0 && models.length === 0) {
    return { status: 'unconfirmed', label: 'Compatibility not confirmed', badgeClass: 'vo-badge--amber' };
  }

  const typeMatch = types.length === 0 || types.includes(activeVehicle.vehicle_type);
  const makeMatch = makes.length === 0 || makes.includes(activeVehicle.brand);
  const modelMatch = models.length === 0 || models.includes(activeVehicle.model);

  if (typeMatch && makeMatch && modelMatch) {
    return { status: 'compatible', label: 'Compatible (Demo Records)', badgeClass: 'vo-badge--green' };
  }

  if (makes.length > 0 && !makeMatch) {
    return { status: 'incompatible', label: 'Not compatible', badgeClass: 'vo-badge--slate' };
  }

  return { status: 'unconfirmed', label: 'Compatibility not confirmed', badgeClass: 'vo-badge--amber' };
}

/**
 * VO-10: Determines whether compared parts are genuinely equivalent for lowest-price highlighting.
 * Category match alone is insufficient. Parts are considered comparable only when:
 * - At least 2 parts are selected, AND
 * - They share the same category, condition, and unit_of_sale (when specified), AND
 * - Either they share a normalised part_number (cross-shop offer for the same part)
 *   OR they share the same brand, normalised specification/variant, and overlapping vehicle compatibility.
 */
export function evaluatePriceComparisonEligibility(parts = []) {
  if (!Array.isArray(parts) || parts.length < 2) {
    return { comparable: false, lowestPrice: null, reason: 'Select at least 2 parts to compare.' };
  }

  const normalize = (v) => (v || '').toString().trim().toUpperCase().replace(/[\s-_]+/g, '');
  const first = parts[0];
  const firstCategory = first.category || '';
  const firstCondition = first.condition || 'New';
  const firstUnit = first.unit_of_sale || 'Each';

  const sameCategoryAndTerms = parts.every(
    (p) =>
      (p.category || '') === firstCategory &&
      (p.condition || 'New') === firstCondition &&
      (p.unit_of_sale || 'Each') === firstUnit
  );

  if (!sameCategoryAndTerms) {
    return {
      comparable: false,
      lowestPrice: null,
      reason: 'Selected items differ in category, condition, or unit of sale and cannot be directly compared by price.',
    };
  }

  const firstPartNo = normalize(first.part_number);
  const sameNormalizedPartNumber =
    Boolean(firstPartNo) && parts.every((p) => normalize(p.part_number) === firstPartNo);

  if (sameNormalizedPartNumber) {
    const lowest = Math.min(...parts.map((p) => Number(p.price) || Infinity));
    return {
      comparable: true,
      lowestPrice: Number.isFinite(lowest) ? lowest : null,
      reason: 'Equivalent part number across offers.',
    };
  }

  const firstBrand = normalize(first.brand);
  const firstSpec = normalize(first.variant || first.specifications);
  const sameBrandAndSpec =
    Boolean(firstBrand) &&
    Boolean(firstSpec) &&
    parts.every((p) => normalize(p.brand) === firstBrand && normalize(p.variant || p.specifications) === firstSpec);

  if (sameBrandAndSpec) {
    const lowest = Math.min(...parts.map((p) => Number(p.price) || Infinity));
    return {
      comparable: true,
      lowestPrice: Number.isFinite(lowest) ? lowest : null,
      reason: 'Equivalent brand and specification.',
    };
  }

  return {
    comparable: false,
    lowestPrice: null,
    reason:
      'Selected parts share a category but do not have confirmed equivalent part numbers or specifications. Side-by-side informational comparison is shown without a lowest-price recommendation.',
  };
}

/**
 * VO-08 / Default vehicle helper: resolves replacement default vehicle when removing a vehicle.
 */
export function resolveVehiclesAfterRemoval(vehicles = [], vehicleIdToRemove) {
  const remaining = vehicles.filter((v) => v.id !== vehicleIdToRemove);
  if (remaining.length === 0) return [];
  if (!remaining.some((v) => v.is_default)) {
    return remaining.map((v, idx) => (idx === 0 ? { ...v, is_default: true } : v));
  }
  return remaining;
}
