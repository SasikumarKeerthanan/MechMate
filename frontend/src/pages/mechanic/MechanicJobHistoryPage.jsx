import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMechanic } from '../../context/MechanicContext';
import {
  filterAndSortHistoricalJobs,
  formatAsiaColomboDateTime,
  formatLkr,
  getCanonicalCancelledJobs,
  getCanonicalCompletedJobs,
  getMechanicStatusLabel,
  MECHANIC_BREAKDOWN_CATEGORIES,
  MECHANIC_VEHICLE_TYPES,
  resolveJobByIdentifier,
  validateDateRangeFilter,
} from '../../utils/mechanicValidation';
import HistoricalJobDetailsModal from '../../components/mechanic/HistoricalJobDetailsModal';
import CustomerReviewsTab from '../../components/mechanic/CustomerReviewsTab';
import './MechanicPages.css';

const VALID_TABS = ['completed', 'cancelled', 'reviews'];

function formatVehicleLabel(snap) {
  if (!snap) return 'Vehicle unavailable';
  return [snap.brand, snap.model, snap.year].filter(Boolean).join(' ') || snap.vehicle_type || 'Vehicle';
}

export default function MechanicJobHistoryPage() {
  const { user } = useAuth();
  const sessionKey = user?.id || user?.firebase_uid || 'guest';

  const {
    isDemonstrationMode,
    completedJobs,
    cancelledJobs,
    reviews,
    stats,
    replyToDemoReview,
    historyLoading,
    historyError,
    historyJobs,
    historyMeta,
    historySummary,
    historyDetailsLoading,
    historyDetailsError,
    selectedHistoryJob,
    loadJobHistoryPage,
    loadJobHistoryDetails,
    clearSelectedHistoryJob,
    reviewsLoading,
    reviewsError,
    reviewsMeta,
    reviewSummary,
    replySubmittingId,
    loadReviewsPage,
    submitReviewReply,
  } = useMechanic();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = VALID_TABS.includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'completed';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedJob, setSelectedJob] = useState(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [highlightedReviewId, setHighlightedReviewId] = useState('');
  const [urlWarning, setUrlWarning] = useState('');

  // Shared Search & Filter state for Completed & Cancelled tabs
  const [searchQuery, setSearchQuery] = useState('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  // Close open modals on account switch / logout
  useEffect(() => {
    setSelectedJob(null);
    setDetailsModalOpen(false);
    clearSelectedHistoryJob();
    setHighlightedReviewId('');
  }, [sessionKey, clearSelectedHistoryJob]);

  const canonicalCompleted = useMemo(
    () => (isDemonstrationMode ? getCanonicalCompletedJobs(completedJobs) : []),
    [isDemonstrationMode, completedJobs]
  );
  const canonicalCancelled = useMemo(
    () => (isDemonstrationMode ? getCanonicalCancelledJobs(cancelledJobs) : []),
    [isDemonstrationMode, cancelledJobs]
  );

  // Sync URL query params safely without mutating any record
  useEffect(() => {
    const t = searchParams.get('tab');
    const reqId = searchParams.get('requestId') || '';
    const revId = searchParams.get('reviewId') || '';

    if (t && VALID_TABS.includes(t)) {
      setActiveTab(t);
    } else if (t && !VALID_TABS.includes(t)) {
      setActiveTab('completed');
    }

    if (!reqId && !revId) {
      setUrlWarning('');
      setHighlightedReviewId('');
      return;
    }

    if (!isDemonstrationMode) {
      if (reqId) {
        setDetailsModalOpen(true);
        loadJobHistoryDetails(reqId).then((res) => {
          if (!res) {
            setDetailsModalOpen(false);
            setUrlWarning(`Historical job "${reqId}" could not be found or is unavailable.`);
          } else {
            setUrlWarning('');
          }
        });
      } else if (revId) {
        setActiveTab('reviews');
        setHighlightedReviewId(revId);
        setUrlWarning('');
      }
      return;
    }

    if (reqId) {
      const compMatch = resolveJobByIdentifier(canonicalCompleted, reqId);
      const cancMatch = resolveJobByIdentifier(canonicalCancelled, reqId);
      if (compMatch) {
        setActiveTab('completed');
        setSelectedJob(compMatch);
        setDetailsModalOpen(true);
        setUrlWarning('');
      } else if (cancMatch) {
        setActiveTab('cancelled');
        setSelectedJob(cancMatch);
        setDetailsModalOpen(true);
        setUrlWarning('');
      } else {
        setUrlWarning(`Historical job "${reqId}" could not be found in this demonstration session.`);
      }
    }

    if (revId) {
      const revMatch = reviews.find((r) => r.id === revId);
      if (revMatch) {
        setActiveTab('reviews');
        setHighlightedReviewId(revMatch.id);
        setUrlWarning('');
      } else {
        setUrlWarning(`Customer review "${revId}" could not be found or is unavailable.`);
      }
    }
  }, [searchParams, isDemonstrationMode, canonicalCompleted, canonicalCancelled, reviews, loadJobHistoryDetails]);

  const dateRangeCheck = useMemo(
    () => validateDateRangeFilter(fromDate, toDate),
    [fromDate, toDate]
  );

  // Fetch genuine job history in normal mode when tab/filters change
  useEffect(() => {
    if (isDemonstrationMode || activeTab === 'reviews' || !dateRangeCheck.valid) {
      return undefined;
    }
    const controller = new AbortController();
    const safeSort =
      activeTab === 'cancelled' && (sortBy === 'cost_desc' || sortBy === 'cost_asc')
        ? 'newest'
        : sortBy;
    loadJobHistoryPage(
      {
        status: activeTab,
        q: searchQuery.trim() || undefined,
        vehicle_type: vehicleTypeFilter !== 'all' ? vehicleTypeFilter : undefined,
        breakdown_category: categoryFilter !== 'all' ? categoryFilter : undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        sort: safeSort,
        limit: 20,
      },
      { signal: controller.signal }
    );
    return () => controller.abort();
  }, [
    isDemonstrationMode,
    activeTab,
    searchQuery,
    vehicleTypeFilter,
    categoryFilter,
    fromDate,
    toDate,
    sortBy,
    dateRangeCheck.valid,
    loadJobHistoryPage,
  ]);

  const filteredCompleted = useMemo(() => {
    if (!dateRangeCheck.valid) return [];
    if (!isDemonstrationMode) {
      return activeTab === 'completed' ? historyJobs : [];
    }
    return filterAndSortHistoricalJobs(canonicalCompleted, {
      type: 'completed',
      q: searchQuery,
      vehicleType: vehicleTypeFilter,
      category: categoryFilter,
      fromDate,
      toDate,
      sort: sortBy,
    });
  }, [
    isDemonstrationMode,
    activeTab,
    historyJobs,
    canonicalCompleted,
    searchQuery,
    vehicleTypeFilter,
    categoryFilter,
    fromDate,
    toDate,
    sortBy,
    dateRangeCheck.valid,
  ]);

  const filteredCancelled = useMemo(() => {
    if (!dateRangeCheck.valid) return [];
    if (!isDemonstrationMode) {
      return activeTab === 'cancelled' ? historyJobs : [];
    }
    const safeSort =
      sortBy === 'cost_desc' || sortBy === 'cost_asc' ? 'newest' : sortBy;
    return filterAndSortHistoricalJobs(canonicalCancelled, {
      type: 'cancelled',
      q: searchQuery,
      vehicleType: vehicleTypeFilter,
      category: categoryFilter,
      fromDate,
      toDate,
      sort: safeSort,
    });
  }, [
    isDemonstrationMode,
    activeTab,
    historyJobs,
    canonicalCancelled,
    searchQuery,
    vehicleTypeFilter,
    categoryFilter,
    fromDate,
    toDate,
    sortBy,
    dateRangeCheck.valid,
  ]);

  const switchTab = (nextTab) => {
    if (!VALID_TABS.includes(nextTab)) return;
    setActiveTab(nextTab);
    setUrlWarning('');
    setHighlightedReviewId('');
    if (nextTab === 'cancelled' && (sortBy === 'cost_desc' || sortBy === 'cost_asc')) {
      setSortBy('newest');
    }
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const resetJobFilters = () => {
    setSearchQuery('');
    setVehicleTypeFilter('all');
    setCategoryFilter('all');
    setFromDate('');
    setToDate('');
    setSortBy('newest');
  };

  const relatedReviewForSelected = useMemo(() => {
    if (!selectedJob) return null;
    const targetReq = selectedJob.request_id || selectedJob.id;
    return reviews.find((r) => r.activity_id === targetReq) || null;
  }, [selectedJob, reviews]);

  const averageRatingDisplay = !isDemonstrationMode && !stats.ratingSummary.total_available
    ? 'Unavailable'
    : stats.ratingSummary.review_count > 0 && stats.ratingSummary.average_rating != null
      ? `${stats.ratingSummary.average_rating} / 5`
      : 'Not Rated';

  return (
    <div className="mc-page">
      {isDemonstrationMode ? (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Job History &amp; Reviews (Development Only):</strong> Terminal job records and
            customer reviews reflect isolated local demonstration state. Completed and cancelled
            records are read-only; no Firestore writes or genuine customer notifications occur.
          </span>
          <span className="mc-badge mc-badge--blue">Demonstration Data</span>
        </div>
      ) : (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Job History &amp; Reviews (Live):</strong> Completed and cancelled jobs are
            read-only; published customer reviews and provider replies are persisted to Firestore.
          </span>
          <button
            type="button"
            className="mc-btn mc-btn--secondary mc-btn--sm"
            disabled={historyLoading || activeTab === 'reviews'}
            onClick={() => {
              const safeSort =
                activeTab === 'cancelled' && (sortBy === 'cost_desc' || sortBy === 'cost_asc')
                  ? 'newest'
                  : sortBy;
              loadJobHistoryPage({
                status: activeTab,
                q: searchQuery.trim() || undefined,
                vehicle_type: vehicleTypeFilter !== 'all' ? vehicleTypeFilter : undefined,
                breakdown_category: categoryFilter !== 'all' ? categoryFilter : undefined,
                from_date: fromDate || undefined,
                to_date: toDate || undefined,
                sort: safeSort,
                limit: 20,
              });
            }}
          >
            {historyLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      )}

      {urlWarning && (
        <div className="mc-alert mc-alert--warn" role="alert">
          {urlWarning}
        </div>
      )}

      {/* Summary KPI Cards */}
      <section className="mc-kpi-grid" aria-label="Job history and rating summary">
        <div className="mc-kpi-card" style={{ '--kpi-accent': '#0d9488', '--kpi-bg': '#f0fdfa' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {stats.completedJobsCount !== null ? stats.completedJobsCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Completed Jobs</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#dc2626', '--kpi-bg': '#fef2f2' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {stats.cancelledJobsCount !== null ? stats.cancelledJobsCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Cancelled Jobs</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#d97706', '--kpi-bg': '#fffbeb' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value" style={{ fontSize: '1.25rem' }}>
              {averageRatingDisplay}
            </div>
            <div className="mc-kpi-label">Average Rating</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {isDemonstrationMode || stats.ratingSummary.total_available
                ? (stats.ratingSummary.review_count ?? 0)
                : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Customer Reviews</div>
          </div>
        </div>
      </section>

      <>
          {/* Internal Tabs */}
          <div className="mc-tabs" role="tablist" aria-label="Job History Sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'completed'}
              className={`mc-tab-btn ${activeTab === 'completed' ? 'mc-tab-btn--active' : ''}`}
              onClick={() => switchTab('completed')}
            >
              Completed Jobs ({isDemonstrationMode ? canonicalCompleted.length : (historySummary.total_available && historySummary.completed_jobs_count !== null ? historySummary.completed_jobs_count : '—')})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cancelled'}
              className={`mc-tab-btn ${activeTab === 'cancelled' ? 'mc-tab-btn--active' : ''}`}
              onClick={() => switchTab('cancelled')}
            >
              Cancelled Jobs ({isDemonstrationMode ? canonicalCancelled.length : (historySummary.total_available && historySummary.cancelled_jobs_count !== null ? historySummary.cancelled_jobs_count : '—')})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'reviews'}
              className={`mc-tab-btn ${activeTab === 'reviews' ? 'mc-tab-btn--active' : ''}`}
              onClick={() => switchTab('reviews')}
            >
              Customer Reviews ({isDemonstrationMode
                ? stats.ratingSummary.review_count
                : (reviewSummary.total_available && reviewSummary.total_reviews !== null
                    ? reviewSummary.total_reviews
                    : '—')})
            </button>
          </div>

          {!isDemonstrationMode && activeTab !== 'reviews' && historyError && (
            <div className="mc-alert mc-alert--warn" role="alert">
              {historyError}
            </div>
          )}
          {!isDemonstrationMode && activeTab !== 'reviews' && historyMeta.is_truncated && (
            <div className="mc-alert mc-alert--info" role="note">
              Showing a bounded candidate set from Firestore; total historical counts are marked unavailable.
            </div>
          )}

          {activeTab !== 'reviews' && (
            <section className="mc-card mc-card--padded" aria-label="Historical job filters">
              <div className="mc-filter-grid">
                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-hist-search">
                    Search Jobs
                  </label>
                  <input
                    id="mc-hist-search"
                    type="text"
                    className="mc-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ref, vehicle, category, summary..."
                  />
                </div>

                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-hist-vtype">
                    Vehicle Type
                  </label>
                  <select
                    id="mc-hist-vtype"
                    className="mc-select"
                    value={vehicleTypeFilter}
                    onChange={(e) => setVehicleTypeFilter(e.target.value)}
                  >
                    <option value="all">All Vehicle Types</option>
                    {MECHANIC_VEHICLE_TYPES.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-hist-cat">
                    Breakdown Category
                  </label>
                  <select
                    id="mc-hist-cat"
                    className="mc-select"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="all">All Categories</option>
                    {MECHANIC_BREAKDOWN_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-hist-from">
                    From Date (Colombo)
                  </label>
                  <input
                    id="mc-hist-from"
                    type="date"
                    className="mc-input"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                </div>

                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-hist-to">
                    To Date (Colombo)
                  </label>
                  <input
                    id="mc-hist-to"
                    type="date"
                    className="mc-input"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                </div>

                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-hist-sort">
                    Sort By
                  </label>
                  <select
                    id="mc-hist-sort"
                    className="mc-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                  >
                    <option value="newest">Most Recent First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="vehicle_asc">Vehicle Name (A–Z)</option>
                    {activeTab === 'completed' && (
                      <>
                        <option value="cost_desc">Final Cost (High to Low)</option>
                        <option value="cost_asc">Final Cost (Low to High)</option>
                      </>
                    )}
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
                  {activeTab === 'completed'
                    ? `Showing ${filteredCompleted.length} of ${canonicalCompleted.length} completed job(s)`
                    : `Showing ${filteredCancelled.length} of ${canonicalCancelled.length} cancelled job(s)`}
                </span>
                <button
                  type="button"
                  className="mc-btn mc-btn--secondary mc-btn--sm"
                  onClick={resetJobFilters}
                >
                  Clear Filters
                </button>
              </div>
            </section>
          )}

          {/* Completed Jobs Tab */}
          {activeTab === 'completed' && (
            <section className="mc-tab-stack" aria-label="Completed jobs list">
              {!isDemonstrationMode && historyLoading && filteredCompleted.length === 0 ? (
                <div className="mc-empty-state">Loading completed jobs...</div>
              ) : (isDemonstrationMode ? canonicalCompleted.length === 0 : filteredCompleted.length === 0) ? (
                <div className="mc-empty-state">
                  <p style={{ margin: '0 0 10px' }}>
                    {isDemonstrationMode
                      ? 'No completed demonstration jobs recorded yet.'
                      : 'No completed jobs match your criteria.'}
                  </p>
                  <Link to="/mechanic/active-jobs" className="mc-btn mc-btn--primary mc-btn--sm">
                    Go to Active Jobs
                  </Link>
                </div>
              ) : filteredCompleted.length === 0 ? (
                <div className="mc-empty-state">
                  No completed jobs match your search or filter criteria.
                </div>
              ) : (
                <div className="mc-list">
                  {filteredCompleted.map((job) => (
                    <article key={job.id} className="mc-card mc-card--padded">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 260px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span className="mc-list-title">
                              {job.reference_no || job.id} &bull; {formatVehicleLabel(job.vehicle_snapshot)}
                            </span>
                            <span className="mc-badge mc-badge--green">
                              {getMechanicStatusLabel(job.status)}
                            </span>
                          </div>
                          <div className="mc-list-sub">
                            Request: {job.request_id} &bull;{' '}
                            {job.vehicle_snapshot?.vehicle_type || 'Vehicle'} &bull;{' '}
                            {job.breakdown_category || 'General'}
                          </div>
                          <div className="mc-list-sub" style={{ marginTop: '6px', color: '#334155' }}>
                            {job.repair_summary || job.final_summary || job.breakdown_description || 'No summary recorded.'}
                          </div>
                          <div className="mc-list-sub" style={{ marginTop: '6px' }}>
                            Completed: {formatAsiaColomboDateTime(job.completed_at)}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.96rem' }}>
                            {formatLkr(job.final_price)}
                          </div>
                          <button
                            type="button"
                            className="mc-btn mc-btn--secondary mc-btn--sm"
                            onClick={() => {
                              setDetailsModalOpen(true);
                              if (isDemonstrationMode) {
                                setSelectedJob(job);
                              } else {
                                loadJobHistoryDetails(job.id);
                              }
                            }}
                          >
                            View Details
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                  {!isDemonstrationMode && historyMeta.has_more && historyMeta.next_cursor && (
                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
                        disabled={historyLoading}
                        onClick={() =>
                          loadJobHistoryPage(
                            {
                              status: 'completed',
                              q: searchQuery.trim() || undefined,
                              vehicle_type: vehicleTypeFilter !== 'all' ? vehicleTypeFilter : undefined,
                              breakdown_category: categoryFilter !== 'all' ? categoryFilter : undefined,
                              from_date: fromDate || undefined,
                              to_date: toDate || undefined,
                              sort: sortBy,
                              cursor: historyMeta.next_cursor,
                              limit: 20,
                            },
                            { append: true }
                          )
                        }
                      >
                        {historyLoading ? 'Loading...' : 'Load More Completed Jobs'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Cancelled Jobs Tab */}
          {activeTab === 'cancelled' && (
            <section className="mc-tab-stack" aria-label="Cancelled jobs list">
              {!isDemonstrationMode && historyLoading && filteredCancelled.length === 0 ? (
                <div className="mc-empty-state">Loading cancelled jobs...</div>
              ) : (isDemonstrationMode ? canonicalCancelled.length === 0 : filteredCancelled.length === 0) ? (
                <div className="mc-empty-state">
                  No cancelled jobs recorded. Rejected assistance requests are excluded
                  from cancelled repair jobs.
                </div>
              ) : filteredCancelled.length === 0 ? (
                <div className="mc-empty-state">
                  No cancelled jobs match your search or filter criteria.
                </div>
              ) : (
                <div className="mc-list">
                  {filteredCancelled.map((job) => (
                    <article key={job.id} className="mc-card mc-card--padded">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 260px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span className="mc-list-title">
                              {job.reference_no || job.id} &bull; {formatVehicleLabel(job.vehicle_snapshot)}
                            </span>
                            <span className="mc-badge mc-badge--red">
                              {getMechanicStatusLabel(job.status)}
                            </span>
                          </div>
                          <div className="mc-list-sub">
                            Request: {job.request_id} &bull;{' '}
                            {job.vehicle_snapshot?.vehicle_type || 'Vehicle'} &bull;{' '}
                            {job.breakdown_category || 'General'}
                          </div>
                          <div className="mc-list-sub" style={{ marginTop: '6px', color: '#991b1b' }}>
                            <strong>Reason:</strong> {job.cancellation_reason || 'Not recorded'}
                          </div>
                          <div className="mc-list-sub" style={{ marginTop: '4px' }}>
                            Cancelled: {formatAsiaColomboDateTime(job.cancelled_at)}
                            {job.cancelled_from_status
                              ? ` • Previous Status: ${getMechanicStatusLabel(job.cancelled_from_status)}`
                              : ''}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                          {job.estimated_price !== null && job.estimated_price !== undefined && (
                            <span className="mc-list-sub">
                              Prior Estimate: {formatLkr(job.estimated_price)}
                            </span>
                          )}
                          <button
                            type="button"
                            className="mc-btn mc-btn--secondary mc-btn--sm"
                            onClick={() => {
                              setDetailsModalOpen(true);
                              if (isDemonstrationMode) {
                                setSelectedJob(job);
                              } else {
                                loadJobHistoryDetails(job.id);
                              }
                            }}
                          >
                            View Details
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                  {!isDemonstrationMode && historyMeta.has_more && historyMeta.next_cursor && (
                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
                        disabled={historyLoading}
                        onClick={() =>
                          loadJobHistoryPage(
                            {
                              status: 'cancelled',
                              q: searchQuery.trim() || undefined,
                              vehicle_type: vehicleTypeFilter !== 'all' ? vehicleTypeFilter : undefined,
                              breakdown_category: categoryFilter !== 'all' ? categoryFilter : undefined,
                              from_date: fromDate || undefined,
                              to_date: toDate || undefined,
                              sort: sortBy === 'cost_desc' || sortBy === 'cost_asc' ? 'newest' : sortBy,
                              cursor: historyMeta.next_cursor,
                              limit: 20,
                            },
                            { append: true }
                          )
                        }
                      >
                        {historyLoading ? 'Loading...' : 'Load More Cancelled Jobs'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Customer Reviews Tab */}
          {activeTab === 'reviews' && (
            <CustomerReviewsTab
              reviews={reviews}
              completedJobs={canonicalCompleted}
              isDemonstrationMode={isDemonstrationMode}
              highlightedReviewId={highlightedReviewId}
              reviewsLoading={reviewsLoading}
              reviewsError={reviewsError}
              reviewsMeta={reviewsMeta}
              reviewSummary={reviewSummary}
              replySubmittingId={replySubmittingId}
              onLoadReviews={loadReviewsPage}
              onSubmitReply={isDemonstrationMode ? replyToDemoReview : submitReviewReply}
              onOpenRelatedJob={(jobOrId) => {
                if (isDemonstrationMode) {
                  setSelectedJob(jobOrId);
                  setDetailsModalOpen(true);
                } else if (typeof jobOrId === 'string' && jobOrId) {
                  setDetailsModalOpen(true);
                  loadJobHistoryDetails(jobOrId);
                }
              }}
            />
          )}
      </>

      <HistoricalJobDetailsModal
        isOpen={detailsModalOpen}
        job={isDemonstrationMode ? selectedJob : selectedHistoryJob}
        loading={!isDemonstrationMode && historyDetailsLoading}
        error={!isDemonstrationMode ? historyDetailsError : ''}
        relatedReview={isDemonstrationMode ? relatedReviewForSelected : null}
        onClose={() => {
          setDetailsModalOpen(false);
          setSelectedJob(null);
          clearSelectedHistoryJob();
        }}
        onViewReview={(rv) => {
          setDetailsModalOpen(false);
          setSelectedJob(null);
          clearSelectedHistoryJob();
          setActiveTab('reviews');
          setHighlightedReviewId(rv.id);
          setSearchParams({ tab: 'reviews', reviewId: rv.id }, { replace: true });
        }}
      />
    </div>
  );
}
