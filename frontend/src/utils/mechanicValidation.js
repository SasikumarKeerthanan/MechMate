export function isMechanicDemoModeEnabled(isDev, demoFlag) {
  return Boolean(isDev) && String(demoFlag || '').toLowerCase() === 'true';
}

export const MECHANIC_REQUEST_STATUS_LABELS = {
  pending: 'Pending',
  accepted: 'Accepted',
  en_route: 'Mechanic En Route',
  arrived: 'Arrived',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  unknown: 'Unknown',
};

export const MECHANIC_ACTIVE_STATUSES = ['accepted', 'en_route', 'arrived', 'in_progress'];
export const MECHANIC_TERMINAL_STATUSES = ['completed', 'cancelled', 'rejected'];

export function normalizeMechanicStatus(rawStatus) {
  const key = String(rawStatus || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  switch (key) {
    case 'pending':
    case 'submitted':
      return 'pending';
    case 'accepted':
    case 'mechanic_assigned':
    case 'assigned':
      return 'accepted';
    case 'en_route':
    case 'mechanic_en_route':
    case 'on_the_way':
      return 'en_route';
    case 'arrived':
      return 'arrived';
    case 'in_progress':
    case 'ongoing':
      return 'in_progress';
    case 'completed':
    case 'done':
      return 'completed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'rejected':
    case 'declined':
      return 'rejected';
    default:
      return 'unknown';
  }
}

export function getMechanicStatusLabel(rawStatus) {
  const normalized = normalizeMechanicStatus(rawStatus);
  return MECHANIC_REQUEST_STATUS_LABELS[normalized] || 'Unknown';
}

export function computeMechanicRatingSummary(reviews = []) {
  const valid = (Array.isArray(reviews) ? reviews : []).filter((r) => {
    const st = String(r?.status || '').toLowerCase();
    const rating = Number(r?.rating);
    return st === 'published' && !r?.flagged && Number.isFinite(rating) && rating >= 1 && rating <= 5;
  });

  if (valid.length === 0) {
    return { average_rating: null, review_count: 0 };
  }

  const sum = valid.reduce((acc, r) => acc + Number(r.rating), 0);
  return {
    average_rating: Math.round((sum / valid.length) * 10) / 10,
    review_count: valid.length,
  };
}

export const MECHANIC_VEHICLE_TYPES = [
  'Car',
  'SUV',
  'Van',
  'Motorbike',
  'Three-Wheeler',
  'Heavy-Duty',
  'Electric-Hybrid',
];

export const MECHANIC_BREAKDOWN_CATEGORIES = [
  'Engine or starting problem',
  'Flat tyre or wheel problem',
  'Battery or electrical problem',
  'Overheating',
  'Fuel-related problem',
  'Brake or steering issue',
  'Transmission problem',
  'Other',
];

export const MECHANIC_URGENCY_LEVELS = ['High', 'Medium', 'Normal'];

export const MECHANIC_REJECTION_REASONS = [
  'Currently unavailable',
  'Existing active job',
  'Unsupported vehicle type',
  'Required skills unavailable',
  'Outside service area',
  'Other',
];

const URGENCY_RANK = { high: 3, medium: 2, normal: 1 };

export function toAsiaColomboDateKey(input) {
  if (!input) return null;
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function isSameAsiaColomboDay(timestamp, referenceDate = new Date()) {
  const targetKey = toAsiaColomboDateKey(timestamp);
  const refKey = toAsiaColomboDateKey(referenceDate);
  return Boolean(targetKey && refKey && targetKey === refKey);
}

export function filterAndSortAssistanceRequests(requests = [], filters = {}) {
  const list = Array.isArray(requests) ? requests : [];
  const term = String(filters.q || '').trim().toLowerCase();
  const urgencyFilter = String(filters.urgency || 'all').toLowerCase();
  const vehicleTypeFilter = String(filters.vehicleType || 'all');
  const categoryFilter = String(filters.category || 'all');
  const sortBy = String(filters.sort || 'newest');

  const filtered = list.filter((req) => {
    if (normalizeMechanicStatus(req?.status) !== 'pending') return false;
    if (urgencyFilter !== 'all' && String(req?.urgency || '').toLowerCase() !== urgencyFilter) {
      return false;
    }
    if (vehicleTypeFilter !== 'all' && String(req?.vehicle_snapshot?.vehicle_type || '') !== vehicleTypeFilter) {
      return false;
    }
    if (categoryFilter !== 'all' && String(req?.breakdown_category || '') !== categoryFilter) {
      return false;
    }
    if (!term) return true;

    const hay = [
      req?.reference_no,
      req?.id,
      req?.vehicle_snapshot?.vehicle_type,
      req?.vehicle_snapshot?.brand,
      req?.vehicle_snapshot?.model,
      req?.breakdown_category,
      req?.breakdown_description,
      req?.location_summary,
    ]
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
      .join(' ')
      .toLowerCase();

    return hay.includes(term);
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'oldest') {
      return String(a?.created_at || '').localeCompare(String(b?.created_at || '')) ||
        String(a?.id || '').localeCompare(String(b?.id || ''));
    }
    if (sortBy === 'urgency_desc') {
      const ua = URGENCY_RANK[String(a?.urgency || '').toLowerCase()] || 0;
      const ub = URGENCY_RANK[String(b?.urgency || '').toLowerCase()] || 0;
      if (ub !== ua) return ub - ua;
    }
    if (sortBy === 'vehicle_asc') {
      const va = `${a?.vehicle_snapshot?.brand || ''} ${a?.vehicle_snapshot?.model || ''}`.trim();
      const vb = `${b?.vehicle_snapshot?.brand || ''} ${b?.vehicle_snapshot?.model || ''}`.trim();
      const cmp = va.localeCompare(vb);
      if (cmp !== 0) return cmp;
    }
    return String(b?.created_at || '').localeCompare(String(a?.created_at || '')) ||
      String(a?.id || '').localeCompare(String(b?.id || ''));
  });
}

export function validateRejectionPayload({ reason, otherText = '' }) {
  const cleanReason = String(reason || '').trim();
  if (!MECHANIC_REJECTION_REASONS.includes(cleanReason)) {
    return { valid: false, error: 'Please select a valid rejection reason.' };
  }
  if (cleanReason === 'Other') {
    const cleanOther = String(otherText || '').trim();
    if (cleanOther.length < 5) {
      return { valid: false, error: 'Please provide at least 5 characters explaining the reason.' };
    }
    if (cleanOther.length > 500) {
      return { valid: false, error: 'Explanation cannot exceed 500 characters.' };
    }
    return { valid: true, finalReason: `Other: ${cleanOther}` };
  }
  return { valid: true, finalReason: cleanReason };
}

export function canEvaluateMechanicRouteAccess({
  isAuthenticated,
  role,
  emailVerified,
  status,
  approvalStatus,
}) {
  if (!isAuthenticated) return { allowed: false, redirect: '/provider/login' };
  if (role !== 'Mechanic') return { allowed: false, redirect: '/provider/login' };
  if (!emailVerified) return { allowed: false, redirect: '/verify-email' };
  const st = String(status || '').toLowerCase();
  const ap = String(approvalStatus || st).toLowerCase();
  const approved = ['approved', 'active'].includes(st) && ['approved', 'active'].includes(ap);
  if (!approved) return { allowed: false, redirect: '/provider/status' };
  return { allowed: true, redirect: null };
}

export * from './mechanicJobState.js';
export * from './mechanicHistoryHelpers.js';
export * from './mechanicProfileSupportHelpers.js';
