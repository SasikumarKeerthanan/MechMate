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
