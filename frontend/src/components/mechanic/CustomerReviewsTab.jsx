import React, { useMemo, useState } from 'react';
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

  const distribution = useMemo(() => computeMechanicRatingDistribution(reviews), [reviews]);
  const dateRangeCheck = useMemo(
    () => validateDateRangeFilter(fromDate, toDate),
    [fromDate, toDate]
  );

  const filteredReviews = useMemo(() => {
    if (!dateRangeCheck.valid) return [];
    return filterAndSortMechanicReviews(reviews, {
      q: searchQuery,
      rating: ratingFilter,
      fromDate,
      toDate,
      replyStatus: replyFilter,
      sort: sortBy,
    });
  }, [reviews, searchQuery, ratingFilter, fromDate, toDate, replyFilter, sortBy, dateRangeCheck.valid]);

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

  const handleReplySubmit = (e, reviewId) => {
    e.preventDefault();
    const check = validateProviderReplyPayload(replyDraft);
    if (!check.valid) {
      setReplyError(check.error);
      return;
    }
    const res = onSubmitReply(reviewId, replyDraft);
    if (res?.error) {
      setReplyError(res.error);
      return;
    }
    setReplyingId(null);
    setReplyDraft('');
    setReplyError('');
    setReplySuccess(
      res?.isEdit
        ? 'Demonstration reply updated locally. No live customer notification sent.'
        : 'Demonstration reply saved locally. No live customer notification sent.'
    );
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
          <span className="mc-badge mc-badge--slate">
            {distribution.total} Published Review(s)
          </span>
        </div>
        <div className="mc-card-body">
          {distribution.total === 0 ? (
            <div className="mc-empty-state">
              Not Rated — No eligible published demonstration reviews yet.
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
            Showing {filteredReviews.length} of {distribution.total} eligible review(s)
          </span>
          <button type="button" className="mc-btn mc-btn--secondary mc-btn--sm" onClick={clearFilters}>
            Reset Filters
          </button>
        </div>
      </section>

      {/* Review List */}
      {filteredReviews.length === 0 ? (
        <div className="mc-empty-state">
          No customer reviews match the selected filters.
        </div>
      ) : (
        <div className="mc-list">
          {filteredReviews.map((rv) => {
            const replyObj = normalizeProviderReply(rv.provider_reply, rv.provider_reply_at);
            const relatedJob = rv.activity_id
              ? completedJobs.find((j) => j.request_id === rv.activity_id || j.id === rv.activity_id)
              : null;
            const isHighlighted = highlightedReviewId && highlightedReviewId === rv.id;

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
                    {relatedJob && (
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
                        onClick={() => onOpenRelatedJob(relatedJob)}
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
                      Mechanic Reply (Demo)
                      {replyObj.updated_at || replyObj.replied_at
                        ? ` • ${formatAsiaColomboDateTime(replyObj.updated_at || replyObj.replied_at)}`
                        : ''}
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#0f172a' }}>
                      {replyObj.text}
                    </p>
                  </div>
                )}

                {isDemonstrationMode && replyingId !== rv.id && (
                  <div style={{ marginTop: '12px' }}>
                    <button
                      type="button"
                      className="mc-btn mc-btn--secondary mc-btn--sm"
                      onClick={() => openReplyEditor(rv)}
                    >
                      {replyObj ? 'Edit Reply (Demo)' : 'Reply to Review (Demo)'}
                    </button>
                  </div>
                )}

                {isDemonstrationMode && replyingId === rv.id && (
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
                      value={replyDraft}
                      onChange={(e) => {
                        setReplyDraft(e.target.value);
                        setReplyError('');
                      }}
                      placeholder="Write a polite, professional response to the customer..."
                    />
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button type="submit" className="mc-btn mc-btn--primary mc-btn--sm">
                        {replyObj ? 'Update Reply (Demo)' : 'Save Reply (Demo)'}
                      </button>
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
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
        </div>
      )}
    </div>
  );
}
