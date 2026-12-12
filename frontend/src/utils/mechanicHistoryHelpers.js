import {
  formatAsiaColomboDateTime,
  normalizeJobStatus,
} from './mechanicJobState.js';

export function toColomboDateKey(input) {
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

export function validateDateRangeFilter(fromDate, toDate) {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return { valid: false, error: 'From Date must be in YYYY-MM-DD format.' };
  }
  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return { valid: false, error: 'To Date must be in YYYY-MM-DD format.' };
  }
  if (from && to && from > to) {
    return { valid: false, error: 'From Date cannot be later than To Date.' };
  }
  return { valid: true, from, to, error: null };
}

export function isTimestampWithinColomboDateRange(timestamp, fromDate, toDate) {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (!from && !to) return true;
  if (from && to && from > to) return false;
  const dayKey = toColomboDateKey(timestamp);
  if (!dayKey) return false;
  if (from && dayKey < from) return false;
  if (to && dayKey > to) return false;
  return true;
}

export function getCanonicalCompletedJobs(completedJobs = []) {
  const seenReqIds = new Set();
  const seenJobIds = new Set();
  return (Array.isArray(completedJobs) ? completedJobs : []).filter((job) => {
    if (normalizeJobStatus(job?.status) !== 'completed') return false;
    const reqId = job?.request_id ? String(job.request_id).trim() : '';
    const jobId = job?.id ? String(job.id).trim() : '';
    if (!reqId && !jobId) return false;
    if (reqId && seenReqIds.has(reqId)) return false;
    if (jobId && seenJobIds.has(jobId)) return false;
    if (reqId) seenReqIds.add(reqId);
    if (jobId) seenJobIds.add(jobId);
    return true;
  });
}

export function getCanonicalCancelledJobs(cancelledJobs = []) {
  const seenReqIds = new Set();
  const seenJobIds = new Set();
  return (Array.isArray(cancelledJobs) ? cancelledJobs : []).filter((job) => {
    if (normalizeJobStatus(job?.status) !== 'cancelled') return false;
    const reqId = job?.request_id ? String(job.request_id).trim() : '';
    const jobId = job?.id ? String(job.id).trim() : '';
    if (!reqId && !jobId) return false;
    if (reqId && seenReqIds.has(reqId)) return false;
    if (jobId && seenJobIds.has(jobId)) return false;
    if (reqId) seenReqIds.add(reqId);
    if (jobId) seenJobIds.add(jobId);
    return true;
  });
}

export function filterAndSortHistoricalJobs(jobs = [], options = {}) {
  const {
    type = 'completed',
    q = '',
    vehicleType = 'all',
    category = 'all',
    fromDate = '',
    toDate = '',
    sort = 'newest',
  } = options;

  const baseList =
    type === 'cancelled' ? getCanonicalCancelledJobs(jobs) : getCanonicalCompletedJobs(jobs);

  const rangeCheck = validateDateRangeFilter(fromDate, toDate);
  if (!rangeCheck.valid) return [];

  const term = String(q || '').trim().toLowerCase();
  const dateField = type === 'cancelled' ? 'cancelled_at' : 'completed_at';

  const filtered = baseList.filter((job) => {
    if (
      vehicleType !== 'all' &&
      String(job?.vehicle_snapshot?.vehicle_type || '') !== vehicleType
    ) {
      return false;
    }
    if (category !== 'all' && String(job?.breakdown_category || '') !== category) {
      return false;
    }
    if (rangeCheck.from || rangeCheck.to) {
      if (!isTimestampWithinColomboDateRange(job?.[dateField], rangeCheck.from, rangeCheck.to)) {
        return false;
      }
    }
    if (!term) return true;

    const hay = [
      job?.reference_no,
      job?.request_id,
      job?.id,
      job?.vehicle_snapshot?.vehicle_type,
      job?.vehicle_snapshot?.brand,
      job?.vehicle_snapshot?.model,
      job?.breakdown_category,
      job?.breakdown_description,
      job?.final_summary,
      job?.cancellation_reason,
    ]
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
      .join(' ')
      .toLowerCase();

    return hay.includes(term);
  });

  const toMillis = (ts) => {
    if (!ts) return null;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? null : ms;
  };

  const toNumericCost = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
  };

  return [...filtered].sort((a, b) => {
    const idTie = String(a?.id || a?.request_id || '').localeCompare(
      String(b?.id || b?.request_id || '')
    );

    if (sort === 'oldest') {
      const ma = toMillis(a?.[dateField]);
      const mb = toMillis(b?.[dateField]);
      if (ma === null && mb === null) return idTie;
      if (ma === null) return 1;
      if (mb === null) return -1;
      return ma - mb || idTie;
    }

    if (sort === 'vehicle_asc') {
      const va = `${a?.vehicle_snapshot?.brand || ''} ${a?.vehicle_snapshot?.model || ''}`.trim();
      const vb = `${b?.vehicle_snapshot?.brand || ''} ${b?.vehicle_snapshot?.model || ''}`.trim();
      return va.localeCompare(vb) || idTie;
    }

    if (type === 'completed' && (sort === 'cost_desc' || sort === 'cost_asc')) {
      const ca = toNumericCost(a?.final_price);
      const cb = toNumericCost(b?.final_price);
      if (ca === null && cb === null) return idTie;
      if (ca === null) return 1;
      if (cb === null) return -1;
      return (sort === 'cost_desc' ? cb - ca : ca - cb) || idTie;
    }

    // Default: newest first (missing dates sorted last)
    const ma = toMillis(a?.[dateField]);
    const mb = toMillis(b?.[dateField]);
    if (ma === null && mb === null) return idTie;
    if (ma === null) return 1;
    if (mb === null) return -1;
    return mb - ma || idTie;
  });
}

export function isEligibleMechanicReview(review) {
  if (!review || typeof review !== 'object') return false;
  const st = String(review.status || '').trim().toLowerCase();
  const rating = Number(review.rating);
  return (
    st === 'published' &&
    !review.flagged &&
    Number.isInteger(rating) &&
    rating >= 1 &&
    rating <= 5
  );
}

export function normalizeProviderReply(rawReply, fallbackTimestamp = null) {
  if (!rawReply) return null;
  if (typeof rawReply === 'string') {
    const clean = rawReply.trim();
    if (!clean) return null;
    return {
      text: clean,
      replied_at: fallbackTimestamp || null,
      updated_at: fallbackTimestamp || null,
    };
  }
  if (typeof rawReply === 'object') {
    const rawText = rawReply.text ?? rawReply.reply ?? rawReply.message ?? '';
    const clean = typeof rawText === 'string' ? rawText.trim() : '';
    if (!clean) return null;
    return {
      text: clean,
      replied_at: rawReply.replied_at || rawReply.created_at || fallbackTimestamp || null,
      updated_at:
        rawReply.updated_at || rawReply.replied_at || rawReply.created_at || fallbackTimestamp || null,
    };
  }
  return null;
}

export function computeMechanicRatingDistribution(reviews = []) {
  const valid = (Array.isArray(reviews) ? reviews : []).filter(isEligibleMechanicReview);
  const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;

  valid.forEach((r) => {
    const star = Number(r.rating);
    counts[star] += 1;
    sum += star;
  });

  const total = valid.length;
  const percentages = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  if (total > 0) {
    [5, 4, 3, 2, 1].forEach((star) => {
      percentages[star] = Math.round((counts[star] / total) * 100);
    });
  }

  return {
    total,
    average_rating: total > 0 ? Math.round((sum / total) * 10) / 10 : null,
    counts,
    percentages,
  };
}

export function filterAndSortMechanicReviews(reviews = [], options = {}) {
  const {
    q = '',
    rating = 'all',
    fromDate = '',
    toDate = '',
    replyStatus = 'all',
    sort = 'newest',
  } = options;

  const rangeCheck = validateDateRangeFilter(fromDate, toDate);
  if (!rangeCheck.valid) return [];

  const term = String(q || '').trim().toLowerCase();
  const valid = (Array.isArray(reviews) ? reviews : []).filter(isEligibleMechanicReview);

  const filtered = valid.filter((rv) => {
    if (rating !== 'all' && Number(rv.rating) !== Number(rating)) {
      return false;
    }
    if (rangeCheck.from || rangeCheck.to) {
      if (!isTimestampWithinColomboDateRange(rv.created_at, rangeCheck.from, rangeCheck.to)) {
        return false;
      }
    }
    const normalizedReply = normalizeProviderReply(rv.provider_reply, rv.provider_reply_at);
    if (replyStatus === 'replied' && !normalizedReply) return false;
    if (replyStatus === 'not_replied' && normalizedReply) return false;

    if (!term) return true;

    const hay = [
      rv.reviewer_display_name || rv.customer_name,
      rv.title,
      rv.comment,
      rv.job_reference,
      rv.activity_id,
      normalizedReply?.text,
    ]
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
      .join(' ')
      .toLowerCase();

    return hay.includes(term);
  });

  const toMillis = (ts) => {
    if (!ts) return null;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? null : ms;
  };

  return [...filtered].sort((a, b) => {
    const idTie = String(a?.id || '').localeCompare(String(b?.id || ''));
    if (sort === 'rating_desc') {
      const diff = Number(b.rating) - Number(a.rating);
      if (diff !== 0) return diff;
    }
    if (sort === 'rating_asc') {
      const diff = Number(a.rating) - Number(b.rating);
      if (diff !== 0) return diff;
    }
    if (sort === 'oldest') {
      const ma = toMillis(a?.created_at);
      const mb = toMillis(b?.created_at);
      if (ma === null && mb === null) return idTie;
      if (ma === null) return 1;
      if (mb === null) return -1;
      return ma - mb || idTie;
    }
    const ma = toMillis(a?.created_at);
    const mb = toMillis(b?.created_at);
    if (ma === null && mb === null) return idTie;
    if (ma === null) return 1;
    if (mb === null) return -1;
    return mb - ma || idTie;
  });
}

export function validateProviderReplyPayload(rawText) {
  const text = String(rawText ?? '').trim();
  if (text.length < 5) {
    return { valid: false, text, error: 'Provider reply must be at least 5 characters.' };
  }
  if (text.length > 1000) {
    return { valid: false, text, error: 'Provider reply cannot exceed 1000 characters.' };
  }
  return { valid: true, text, error: null };
}

export function applyMechanicReviewReply(
  reviews = [],
  { reviewId, replyText, mechanicProviderId = null },
  nowIso = new Date().toISOString()
) {
  const idx = (Array.isArray(reviews) ? reviews : []).findIndex((r) => r?.id === reviewId);
  if (idx === -1) {
    return { reviews, result: { error: 'Customer review not found in this demonstration session.' } };
  }
  const target = reviews[idx];
  if (
    mechanicProviderId &&
    target.provider_id &&
    target.provider_id !== mechanicProviderId
  ) {
    return { reviews, result: { error: 'You are not authorised to reply to this review.' } };
  }
  if (!isEligibleMechanicReview(target)) {
    return {
      reviews,
      result: { error: 'Replies are disabled for unpublished, flagged, or removed reviews.' },
    };
  }
  const check = validateProviderReplyPayload(replyText);
  if (!check.valid) {
    return { reviews, result: { error: check.error } };
  }

  const existing = normalizeProviderReply(target.provider_reply, target.provider_reply_at);
  const nextReply = {
    text: check.text,
    replied_at: existing?.replied_at || nowIso,
    updated_at: nowIso,
  };

  const updatedReview = {
    ...target,
    provider_reply: nextReply,
    updated_at: nowIso,
  };

  const nextReviews = reviews.map((r, i) => (i === idx ? updatedReview : r));
  return {
    reviews: nextReviews,
    result: { success: true, review: updatedReview, isEdit: Boolean(existing) },
  };
}

export function formatHistoricalTimestamp(ts) {
  return formatAsiaColomboDateTime(ts);
}

function parseFiniteNonNegativeMoney(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function normalizeHistoricalJobPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const status = normalizeJobStatus(raw.status);
  if (!['completed', 'cancelled'].includes(status)) return null;

  const id = String(raw.id || raw.request_id || '').trim();
  const requestId = String(raw.request_id || raw.id || '').trim();
  if (!id && !requestId) return null;

  return {
    ...raw,
    id: id || requestId,
    request_id: requestId || id,
    reference_no: String(raw.reference_no || id || requestId),
    status,
    vehicle_snapshot: raw.vehicle_snapshot && typeof raw.vehicle_snapshot === 'object' ? raw.vehicle_snapshot : {},
    repair_summary: raw.repair_summary ?? raw.final_summary ?? null,
    final_summary: raw.final_summary ?? raw.repair_summary ?? null,
    repair_notes: Array.isArray(raw.repair_notes) ? raw.repair_notes : [],
    materials: Array.isArray(raw.materials) ? raw.materials : [],
    status_history: Array.isArray(raw.status_history) ? raw.status_history : [],
    material_subtotal: parseFiniteNonNegativeMoney(raw.material_subtotal),
    labour_charge: parseFiniteNonNegativeMoney(raw.labour_charge),
    other_charges: parseFiniteNonNegativeMoney(raw.other_charges),
    estimated_price: parseFiniteNonNegativeMoney(raw.estimated_price),
    final_price: parseFiniteNonNegativeMoney(raw.final_price),
    currency: String(raw.currency || 'LKR'),
    completed_at: status === 'completed' ? (raw.completed_at ?? null) : null,
    cancelled_at: status === 'cancelled' ? (raw.cancelled_at ?? null) : null,
    cancellation_reason: status === 'cancelled' ? (raw.cancellation_reason ?? null) : null,
    cancelled_from_status: status === 'cancelled' && raw.cancelled_from_status
      ? normalizeJobStatus(raw.cancelled_from_status)
      : null,
    cancelled_by_role: status === 'cancelled' ? (raw.cancelled_by_role ?? null) : null,
    is_read_only: true,
  };
}

export function normalizeJobHistoryApiResponse(data) {
  if (!data || typeof data !== 'object') {
    return {
      jobs: [],
      total: null,
      total_available: false,
      is_truncated: false,
      has_more: false,
      next_cursor: null,
      summary: {
        completed_jobs_count: null,
        cancelled_jobs_count: null,
        total_available: false,
        is_truncated: false,
      },
    };
  }

  const jobs = Array.isArray(data.jobs)
    ? data.jobs.map(normalizeHistoricalJobPayload).filter(Boolean)
    : [];
  const isTruncated = Boolean(data.is_truncated);
  const totalAvailable = Boolean(data.total_available) && !isTruncated;
  const rawSummary = data.summary && typeof data.summary === 'object' ? data.summary : {};

  return {
    jobs,
    total: totalAvailable && typeof data.total === 'number' ? data.total : null,
    total_available: totalAvailable,
    is_truncated: isTruncated,
    has_more: Boolean(data.has_more),
    next_cursor: data.next_cursor || null,
    summary: {
      completed_jobs_count:
        totalAvailable && typeof rawSummary.completed_jobs_count === 'number'
          ? rawSummary.completed_jobs_count
          : null,
      cancelled_jobs_count:
        totalAvailable && typeof rawSummary.cancelled_jobs_count === 'number'
          ? rawSummary.cancelled_jobs_count
          : null,
      total_available: totalAvailable,
      is_truncated: isTruncated,
    },
  };
}

export function normalizeMechanicReviewPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || raw.doc_id || '').trim();
  const ratingNum = Number(raw.rating);
  if (!id || !Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) return null;

  const replyObj = normalizeProviderReply(raw.provider_reply, raw.provider_reply_at);

  return {
    ...raw,
    id,
    activity_type: raw.activity_type || null,
    activity_id: raw.activity_id || null,
    job_reference: raw.job_reference || null,
    reviewer_display_name: String(raw.reviewer_display_name || raw.user || raw.customer_name || 'Vehicle Owner'),
    rating: ratingNum,
    title: String(raw.title || ''),
    comment: String(raw.comment || ''),
    status: String(raw.status || 'published').toLowerCase(),
    provider_reply: replyObj,
    provider_reply_at: replyObj?.replied_at || null,
    has_reply: Boolean(replyObj),
    can_reply: Boolean(raw.can_reply),
    created_at: raw.created_at || null,
    updated_at: raw.updated_at || null,
  };
}

export function normalizeMechanicReviewSummaryResponse(rawSummary) {
  if (!rawSummary || typeof rawSummary !== 'object') {
    return {
      total_reviews: null,
      average_rating: null,
      rating_distribution: null,
      replied_count: null,
      unreplied_count: null,
      total_available: false,
      is_truncated: false,
    };
  }
  const isTruncated = Boolean(rawSummary.is_truncated);
  const totalAvailable = Boolean(rawSummary.total_available) && !isTruncated;
  if (!totalAvailable) {
    return {
      total_reviews: null,
      average_rating: null,
      rating_distribution: null,
      replied_count: null,
      unreplied_count: null,
      total_available: false,
      is_truncated: isTruncated,
    };
  }

  const total = typeof rawSummary.total_reviews === 'number' ? rawSummary.total_reviews : 0;
  const avg =
    total > 0 && typeof rawSummary.average_rating === 'number' && Number.isFinite(rawSummary.average_rating)
      ? Math.round(rawSummary.average_rating * 10) / 10
      : null;

  return {
    total_reviews: total,
    average_rating: avg,
    rating_distribution: rawSummary.rating_distribution && typeof rawSummary.rating_distribution === 'object'
      ? rawSummary.rating_distribution
      : { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    replied_count: typeof rawSummary.replied_count === 'number' ? rawSummary.replied_count : 0,
    unreplied_count: typeof rawSummary.unreplied_count === 'number' ? rawSummary.unreplied_count : 0,
    total_available: true,
    is_truncated: false,
  };
}

export function normalizeMechanicReviewsApiResponse(data) {
  if (!data || typeof data !== 'object') {
    return {
      reviews: [],
      total: null,
      total_available: false,
      is_truncated: false,
      has_more: false,
      next_cursor: null,
      summary: normalizeMechanicReviewSummaryResponse(null),
    };
  }

  const reviews = Array.isArray(data.reviews)
    ? data.reviews.map(normalizeMechanicReviewPayload).filter(Boolean)
    : [];
  const summary = normalizeMechanicReviewSummaryResponse(data.summary);
  const isTruncated = Boolean(data.is_truncated) || summary.is_truncated;
  const totalAvailable = Boolean(data.total_available) && !isTruncated;

  return {
    reviews,
    total: totalAvailable && typeof data.total === 'number' ? data.total : null,
    total_available: totalAvailable,
    is_truncated: isTruncated,
    has_more: Boolean(data.has_more),
    next_cursor: data.next_cursor || null,
    summary,
  };
}

export function buildMechanicReviewReplyPayload(replyText) {
  const check = validateProviderReplyPayload(replyText);
  if (!check.valid) {
    return { valid: false, payload: null, error: check.error };
  }
  return {
    valid: true,
    payload: { reply: check.text },
    error: null,
  };
}
