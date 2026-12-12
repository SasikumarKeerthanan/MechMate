import React, { useEffect, useMemo, useState } from 'react';
import {
  computeMechanicRatingDistribution,
  filterAndSortMechanicReviews,
  formatAsiaColomboDateTime,
  normalizeProviderReply,
  validateDateRangeFilter,
  validateProviderReplyPayload,
} from '../../utils/mechanicValidation';

function renderStars(rating) {
  const count = Math.min(5, Math.max(0, Math.round(Number(rating) || 0)));
  return '★'.repeat(count) + '☆'.repeat(5 - count);
}

export default function CustomerReviewsTab({
  reviews,
  completedJobs,
  isDemonstrationMode,
  highlightedReviewId,
  onSubmitReply,
  onOpenRelatedJob,
  reviewsLoading = false,
  reviewsError = '',
  reviewsMeta = null,
  reviewSummary = null,
  replySubmittingId = null,
  onLoadReviews = null,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [replyFilter, setReplyFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  const [replyingId, setReplyingId] = useState(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyError, setReplyError] = useState('');
  const [replySuccess, setReplySuccess] = useState('');

  const dateRangeCheck = useMemo(
    () => validateDateRangeFilter(fromDate, toDate),
    [fromDate, toDate]
  );

  useEffect(() => {
    if (isDemonstrationMode || !onLoadReviews || !dateRangeCheck.valid) return undefined;
    const controller = new AbortController();
    onLoadReviews(
      {
        q: searchQuery.trim() || undefined,
        rating: ratingFilter !== 'all' ? ratingFilter : undefined,
        reply_status: replyFilter !== 'all' ? replyFilter : undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        sort: sortBy,
        limit: 20,
      },
      { signal: controller.signal }
    );
    return () => controller.abort();
  }, [
    isDemonstrationMode,
    onLoadReviews,
    searchQuery,
    ratingFilter,
    replyFilter,
    fromDate,
    toDate,
    sortBy,
    dateRangeCheck.valid,
  ]);

  const distribution = useMemo(() => {
    if (isDemonstrationMode) {
      return computeMechanicRatingDistribution(reviews);
    }
    if (!reviewSummary?.total_available) {
      return {
        total: null,
        average_rating: null,
        counts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
        percentages: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
        total_available: false,
      };
    }
    const total = reviewSummary.total_reviews ?? 0;
    const counts = reviewSummary.rating_distribution || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    const percentages = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    if (total > 0) {
      [5, 4, 3, 2, 1].forEach((star) => {
        percentages[star] = Math.round(((counts[star] || 0) / total) * 100);
      });
    }
    return {
      total,
      average_rating: reviewSummary.average_rating,
      counts,
      percentages,
      total_available: true,
    };
  }, [isDemonstrationMode, reviews, reviewSummary]);

  const filteredReviews = useMemo(() => {
    if (!dateRangeCheck.valid) return [];
    if (!isDemonstrationMode) return Array.isArray(reviews) ? reviews : [];
    return filterAndSortMechanicReviews(reviews, {
      q: searchQuery,
      rating: ratingFilter,
      fromDate,
      toDate,
      replyStatus: replyFilter,
      sort: sortBy,
    });
  }, [isDemonstrationMode, reviews, searchQuery, ratingFilter, fromDate, toDate, replyFilter, sortBy, dateRangeCheck.valid]);

  const clearFilters = () => {
    setSearchQuery('');
    setRatingFilter('all');
    setReplyFilter('all');
    setFromDate('');
    setToDate('');
    setSortBy('newest');
  };

  const openReplyEditor = (rv) => {
    const existing = normalizeProviderReply(rv.provider_reply, rv.provider_reply_at);
    setReplyingId(rv.id);
    setReplyDraft(existing?.text || '');
    setReplyError('');
    setReplySuccess('');
  };

  const handleReplySubmit = async (e, reviewId) => {
    e.preventDefault();
    if (replySubmittingId) return;
    const check = validateProviderReplyPayload(replyDraft);
    if (!check.valid) {
      setReplyError(check.error);
      return;
    }
    const res = await onSubmitReply(reviewId, replyDraft);
    if (res?.error) {
      setReplyError(res.error);
      return;
    }
    setReplyingId(null);
    setReplyDraft('');
    setReplyError('');
    if (isDemonstrationMode) {
      setReplySuccess(
        res?.isEdit
          ? 'Demonstration reply updated locally. No live customer notification sent.'
          : 'Demonstration reply saved locally. No live customer notification sent.'
      );
    } else {
      setReplySuccess(
        res?.isEdit
          ? 'Provider reply updated and saved.'
          : 'Provider reply published to this review.'
      );
    }
  };

  return (
    <div className="mc-tab-stack">
      {replySuccess && (
        <div className="mc-alert mc-alert--warn" role="status">
          {replySuccess}
        </div>
      )}

      {/* Overall Rating & Distribution */}
      <section className="mc-card">
        <div className="mc-card-head">
          <h3 className="mc-card-title">Customer Rating Breakdown</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="mc-badge mc-badge--slate">
              {distribution.total !== null
                ? `${distribution.total} Published Review(s)`
                : 'Summary Unavailable'}
            </span>
            {!isDemonstrationMode && onLoadReviews && (
              <button
                type="button"
                className="mc-btn mc-btn--secondary mc-btn--sm"
                disabled={reviewsLoading}
                onClick={() =>
                  onLoadReviews({
                    q: searchQuery.trim() || undefined,
                    rating: ratingFilter !== 'all' ? ratingFilter : undefined,
                    reply_status: replyFilter !== 'all' ? replyFilter : undefined,
                    from_date: fromDate || undefined,
                    to_date: toDate || undefined,
                    sort: sortBy,
                    limit: 20,
                  })
                }
              >
                {reviewsLoading ? 'Refreshing...' : 'Refresh'}
              </button>
            )}
          </div>
        </div>
        <div className="mc-card-body">
          {!isDemonstrationMode && !distribution.total_available ? (
            <div className="mc-empty-state">
              {reviewsLoading
                ? 'Loading customer rating summary...'
                : 'Customer rating summary is unavailable right now.'}
            </div>
          ) : distribution.total === 0 ? (
            <div className="mc-empty-state">
              Not Rated — No eligible published reviews yet.
            </div>
          ) : (
            <div className="mc-dash-grid" style={{ alignItems: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a' }}>
                  {distribution.average_rating} / 5
                </div>
                <div style={{ color: '#d97706', fontSize: '1.15rem', letterSpacing: '2px' }}>
                  {renderStars(distribution.average_rating)}
                </div>
                <div className="mc-list-sub">
                  Calculated from {distribution.total} eligible published review(s). Pending,
                  flagged, and removed reviews are excluded.
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = distribution.counts[star] || 0;
                  const pct = distribution.percentages[star] || 0;
                  return (
                    <div key={star} className="mc-rating-bar-row">
                      <span className="mc-rating-star-lbl">{star} ★</span>
                      <div className="mc-rating-track" aria-hidden="true">
                        <div className="mc-rating-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="mc-rating-pct">
                        {count} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Search & Filters */}
      <section className="mc-card mc-card--padded">
        <div className="mc-filter-grid">
          <div className="mc-field">
            <label className="mc-label" htmlFor="mc-rev-search">
              Search Reviews
            </label>
            <input
              id="mc-rev-search"
              type="text"
              className="mc-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Customer, title, comment, job ref..."
            />
          </div>

          <div className="mc-field">
            <label className="mc-label" htmlFor="mc-rev-rating">
              Rating
            </label>
            <select
              id="mc-rev-rating"
              className="mc-select"
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value)}
            >
              <option value="all">All Ratings</option>
              {[5, 4, 3, 2, 1].map((s) => (
                <option key={s} value={String(s)}>
                  {s} Stars
                </option>
              ))}
            </select>
          </div>

          <div className="mc-field">
            <label className="mc-label" htmlFor="mc-rev-reply-status">
              Reply Status
            </label>
            <select
              id="mc-rev-reply-status"
              className="mc-select"
              value={replyFilter}
              onChange={(e) => setReplyFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="replied">Replied</option>
              <option value="not_replied">Not Replied</option>
            </select>
          </div>

          <div className="mc-field">
            <label className="mc-label" htmlFor="mc-rev-from">
              From Date (Colombo)
            </label>
            <input
              id="mc-rev-from"
              type="date"
              className="mc-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>

          <div className="mc-field">
            <label className="mc-label" htmlFor="mc-rev-to">
              To Date (Colombo)
            </label>
            <input
              id="mc-rev-to"
              type="date"
              className="mc-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          <div className="mc-field">
            <label className="mc-label" htmlFor="mc-rev-sort">
              Sort By
            </label>
            <select
              id="mc-rev-sort"
              className="mc-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="rating_desc">Highest Rating First</option>
              <option value="rating_asc">Lowest Rating First</option>
            </select>
          </div>
        </div>

        {!dateRangeCheck.valid && (
          <div className="mc-alert mc-alert--error" style={{ marginTop: '12px' }} role="alert">
            {dateRangeCheck.error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <span className="mc-list-sub">
            Showing {filteredReviews.length}
            {distribution.total !== null ? ` of ${distribution.total}` : ''} eligible review(s)
          </span>
          <button type="button" className="mc-btn mc-btn--secondary mc-btn--sm" onClick={clearFilters}>
            Reset Filters
          </button>
        </div>
      </section>

      {!isDemonstrationMode && reviewsError && (
        <div className="mc-alert mc-alert--warn" role="alert">
          {reviewsError}
        </div>
      )}
      {!isDemonstrationMode && reviewsMeta?.is_truncated && (
        <div className="mc-alert mc-alert--info" role="note">
          Showing a bounded review set; complete rating totals are marked unavailable.
        </div>
      )}

      {/* Review List */}
      {!isDemonstrationMode && reviewsLoading && filteredReviews.length === 0 ? (
        <div className="mc-empty-state">Loading customer reviews...</div>
      ) : filteredReviews.length === 0 ? (
        <div className="mc-empty-state">
          No customer reviews match the selected filters.
        </div>
      ) : (
        <div className="mc-list">
          {filteredReviews.map((rv) => {
            const replyObj = normalizeProviderReply(rv.provider_reply, rv.provider_reply_at);
            const relatedJob = isDemonstrationMode && rv.activity_id
              ? completedJobs.find((j) => j.request_id === rv.activity_id || j.id === rv.activity_id)
              : null;
            const canOpenRelatedJob = isDemonstrationMode ? Boolean(relatedJob) : Boolean(rv.activity_id && rv.job_reference);
            const canReplyThisReview = isDemonstrationMode || Boolean(rv.can_reply);
            const isHighlighted = highlightedReviewId && highlightedReviewId === rv.id;
            const isSubmittingThis = replySubmittingId === rv.id;

            return (
              <article
                key={rv.id}
                className="mc-card mc-card--padded"
                style={isHighlighted ? { borderColor: '#2563eb', boxShadow: '0 0 0 2px #bfdbfe' } : undefined}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                  <div>
                    <div className="mc-list-title">
                      {rv.title || 'Customer Review'}
                    </div>
                    <div className="mc-list-sub">
                      {rv.reviewer_display_name || rv.customer_name || 'Vehicle Owner'} &bull;{' '}
                      {formatAsiaColomboDateTime(rv.created_at)}
                      {(rv.job_reference || relatedJob?.reference_no) &&
                        ` • Job: ${rv.job_reference || relatedJob?.reference_no}`}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="mc-badge mc-badge--amber" aria-label={`Rated ${rv.rating} out of 5`}>
                      {rv.rating} / 5 {renderStars(rv.rating)}
                    </span>
                    {canOpenRelatedJob && (
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
                        onClick={() => onOpenRelatedJob(isDemonstrationMode ? relatedJob : rv.activity_id)}
                      >
                        View Related Job
                      </button>
                    )}
                  </div>
                </div>

                <p style={{ margin: '10px 0 0', fontSize: '0.9rem', color: '#1e293b', lineHeight: 1.55 }}>
                  {rv.comment || 'No comment text provided.'}
                </p>

                {replyObj && replyingId !== rv.id && (
                  <div className="mc-reply-box">
                    <div className="mc-spec-label">
                      {isDemonstrationMode ? 'Mechanic Reply (Demo)' : 'Mechanic Reply'}
                      {replyObj.updated_at || replyObj.replied_at
                        ? ` • ${formatAsiaColomboDateTime(replyObj.updated_at || replyObj.replied_at)}`
                        : ''}
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#0f172a' }}>
                      {replyObj.text}
                    </p>
                  </div>
                )}

                {canReplyThisReview && replyingId !== rv.id && (
                  <div style={{ marginTop: '12px' }}>
                    <button
                      type="button"
                      className="mc-btn mc-btn--secondary mc-btn--sm"
                      onClick={() => openReplyEditor(rv)}
                    >
                      {replyObj
                        ? isDemonstrationMode ? 'Edit Reply (Demo)' : 'Edit Reply'
                        : isDemonstrationMode ? 'Reply to Review (Demo)' : 'Reply to Review'}
                    </button>
                  </div>
                )}

                {canReplyThisReview && replyingId === rv.id && (
                  <form
                    onSubmit={(e) => handleReplySubmit(e, rv.id)}
                    noValidate
                    style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}
                  >
                    {replyError && (
                      <div className="mc-alert mc-alert--error" role="alert">
                        {replyError}
                      </div>
                    )}
                    <label className="mc-label" htmlFor={`mc-reply-input-${rv.id}`}>
                      {replyObj ? 'Edit Provider Reply (5–1000 characters)' : 'Write Provider Reply (5–1000 characters)'}
                    </label>
                    <textarea
                      id={`mc-reply-input-${rv.id}`}
                      className="mc-textarea"
                      rows={3}
                      maxLength={1000}
                      disabled={isSubmittingThis}
                      value={replyDraft}
                      onChange={(e) => {
                        setReplyDraft(e.target.value);
                        setReplyError('');
                      }}
                      placeholder="Write a polite, professional response to the customer..."
                    />
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="submit"
                        className="mc-btn mc-btn--primary mc-btn--sm"
                        disabled={isSubmittingThis}
                      >
                        {isSubmittingThis
                          ? 'Saving...'
                          : replyObj
                            ? isDemonstrationMode ? 'Update Reply (Demo)' : 'Update Reply'
                            : isDemonstrationMode ? 'Save Reply (Demo)' : 'Submit Reply'}
                      </button>
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
                        disabled={isSubmittingThis}
                        onClick={() => {
                          setReplyingId(null);
                          setReplyDraft('');
                          setReplyError('');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
          {!isDemonstrationMode && reviewsMeta?.has_more && reviewsMeta?.next_cursor && onLoadReviews && (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
              <button
                type="button"
                className="mc-btn mc-btn--secondary mc-btn--sm"
                disabled={reviewsLoading}
                onClick={() =>
                  onLoadReviews(
                    {
                      q: searchQuery.trim() || undefined,
                      rating: ratingFilter !== 'all' ? ratingFilter : undefined,
                      reply_status: replyFilter !== 'all' ? replyFilter : undefined,
                      from_date: fromDate || undefined,
                      to_date: toDate || undefined,
                      sort: sortBy,
                      cursor: reviewsMeta.next_cursor,
                      limit: 20,
                    },
                    { append: true }
                  )
                }
              >
                {reviewsLoading ? 'Loading...' : 'Load More Reviews'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
