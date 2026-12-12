import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMechanic } from '../../context/MechanicContext';
import { MECHANIC_AVAILABILITY_OPTIONS } from '../../services/mechanicDemoData';
import { formatAsiaColomboDateTime, getMechanicStatusLabel } from '../../utils/mechanicValidation';
import './MechanicPages.css';

function formatVehicleSnapshot(snap) {
  if (!snap) return 'Vehicle details unavailable';
  return [snap.brand, snap.model, snap.year].filter(Boolean).join(' ') || snap.vehicle_type || 'Vehicle';
}

export default function MechanicDashboard() {
  const { user } = useAuth();
  const {
    isDemonstrationMode,
    availability,
    availabilityUpdating,
    updateAvailabilityStatus,
    personalProfile,
    assistanceRequests,
    activeJobs,
    completedJobs,
    cancelledJobs,
    reviews,
    stats,
    dashboardSummary,
    dashboardLoading,
    dashboardError,
    dashboardRecentActivities,
    recentActivitiesLoading,
    recentActivitiesError,
    refreshDashboardData,
  } = useMechanic();

  const [availabilityWarning, setAvailabilityWarning] = useState('');
  const firstName = (personalProfile?.full_name || user?.name || 'Mechanic').split(' ')[0];
  const currentActiveJob = isDemonstrationMode
    ? activeJobs[0] || null
    : dashboardSummary?.active_jobs?.preview?.[0] || activeJobs[0] || null;
  const publishedReviews = reviews.filter(
    (r) => String(r?.status || '').toLowerCase() === 'published' && !r?.flagged
  );

  const recentJobActivities = React.useMemo(() => {
    if (!isDemonstrationMode) return [];
    const items = [];
    assistanceRequests.forEach((r) => {
      items.push({
        id: `act-${r.id}`,
        title: `New Request ${r.reference_no || r.id}`,
        detail: `${formatVehicleSnapshot(r.vehicle_snapshot)} • ${r.breakdown_category}`,
        status: getMechanicStatusLabel(r.status),
        timestamp: r.created_at || '',
      });
    });
    activeJobs.forEach((j) => {
      items.push({
        id: `act-${j.id}`,
        title: `Active Job ${j.reference_no || j.id}`,
        detail: `${formatVehicleSnapshot(j.vehicle_snapshot)} • ${j.breakdown_category}`,
        status: getMechanicStatusLabel(j.status),
        timestamp: j.updated_at || j.created_at || '',
      });
    });
    [...completedJobs, ...cancelledJobs].forEach((j) => {
      items.push({
        id: `act-${j.id}`,
        title: `Job ${j.reference_no || j.id}`,
        detail: `${formatVehicleSnapshot(j.vehicle_snapshot)} • ${j.breakdown_category}`,
        status: getMechanicStatusLabel(j.status),
        timestamp: j.updated_at || j.created_at || '',
      });
    });
    return items.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))).slice(0, 5);
  }, [isDemonstrationMode, assistanceRequests, activeJobs, completedJobs, cancelledJobs]);

  const ratingDisplay = !isDemonstrationMode && !stats.ratingSummary.total_available
    ? 'Unavailable'
    : stats.ratingSummary.review_count > 0 && stats.ratingSummary.average_rating != null
      ? `${stats.ratingSummary.average_rating} / 5`
      : 'Not Rated';

  return (
    <div className="mc-page">
      {isDemonstrationMode ? (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Mechanic Demonstration Mode (Development Only):</strong> Requests, jobs,
            availability, and ratings below use isolated fictional fixtures. No Firestore writes
            occur.
          </span>
          <span className="mc-badge mc-badge--blue">Demonstration Data</span>
        </div>
      ) : (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Mechanic Portal:</strong> Profile, availability, active jobs, job history,
            customer reviews, and support tickets are connected to Firestore. Live dispatch &amp;
            notifications remain scheduled for Phases 17–18.
          </span>
          <button
            type="button"
            className="mc-btn mc-btn--secondary mc-btn--sm"
            disabled={dashboardLoading || recentActivitiesLoading}
            onClick={() => refreshDashboardData()}
          >
            {dashboardLoading || recentActivitiesLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      )}

      {!isDemonstrationMode && dashboardError && (
        <div className="mc-alert mc-alert--warn" role="alert">
          {dashboardError}
        </div>
      )}

      {/* 1. Welcome & Availability Section */}
      {availabilityWarning && (
        <div className="mc-alert mc-alert--warn" role="alert">
          {availabilityWarning}
        </div>
      )}
      <section className="mc-welcome-card">
        <div>
          <h2 className="mc-welcome-title">Welcome back, {firstName}</h2>
          <p className="mc-welcome-desc">
            Monitor incoming roadside assistance requests, manage active repair jobs, and review
            your service history from the MechMate Mechanic Portal.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' }}>
          <span style={{ fontSize: '0.78rem', color: '#cbd5e1', fontWeight: 600 }}>
            {isDemonstrationMode ? 'Availability (Demo Only)' : 'Operational Availability'}
          </span>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {MECHANIC_AVAILABILITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={availabilityUpdating}
                onClick={async () => {
                  const res = await updateAvailabilityStatus(opt.value);
                  if (res?.error) {
                    setAvailabilityWarning(res.error);
                  } else {
                    setAvailabilityWarning('');
                  }
                }}
                className={`mc-btn mc-btn--sm ${
                  availability === opt.value ? 'mc-btn--primary' : 'mc-btn--secondary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Summary Cards */}
      <section className="mc-kpi-grid" aria-label="Mechanic summary statistics">
        <Link to="/mechanic/assistance-requests" className="mc-kpi-card" style={{ '--kpi-accent': '#dc2626', '--kpi-bg': '#fef2f2' }}>
          <span className="mc-kpi-bar" />
          <span className="mc-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
          </span>
          <div>
            <div className="mc-kpi-value">
              {isDemonstrationMode ? stats.newRequestsCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">New Assistance Requests</div>
          </div>
        </Link>

        <Link to="/mechanic/active-jobs" className="mc-kpi-card" style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff' }}>
          <span className="mc-kpi-bar" />
          <span className="mc-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
            </svg>
          </span>
          <div>
            <div className="mc-kpi-value">
              {stats.activeJobsCount !== null ? stats.activeJobsCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Active Jobs</div>
          </div>
        </Link>

        <Link to="/mechanic/job-history?tab=completed" className="mc-kpi-card" style={{ '--kpi-accent': '#0d9488', '--kpi-bg': '#f0fdfa' }}>
          <span className="mc-kpi-bar" />
          <span className="mc-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
          </span>
          <div>
            <div className="mc-kpi-value">
              {stats.completedJobsCount !== null ? stats.completedJobsCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Completed Jobs</div>
          </div>
        </Link>

        <Link to="/mechanic/job-history?tab=reviews" className="mc-kpi-card" style={{ '--kpi-accent': '#d97706', '--kpi-bg': '#fffbeb' }}>
          <span className="mc-kpi-bar" />
          <span className="mc-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </span>
          <div>
            <div className="mc-kpi-value">{ratingDisplay}</div>
            <div className="mc-kpi-label">
              Customer Rating{(isDemonstrationMode || stats.ratingSummary.total_available) && stats.ratingSummary.review_count > 0 ? ` (${stats.ratingSummary.review_count})` : ''}
            </div>
          </div>
        </Link>
      </section>

      {/* 3. Quick Actions */}
      <section aria-label="Quick actions">
        <div className="mc-quick-grid">
          <Link to="/mechanic/assistance-requests" className="mc-quick-card">
            <span className="mc-badge mc-badge--blue" style={{ alignSelf: 'flex-start' }}>Requests</span>
            <span className="mc-quick-title">View Assistance Requests</span>
            <span className="mc-quick-desc">Inspect incoming breakdown requests and location summaries.</span>
          </Link>

          <Link to="/mechanic/active-jobs" className="mc-quick-card">
            <span className="mc-badge mc-badge--blue" style={{ alignSelf: 'flex-start' }}>Active Jobs</span>
            <span className="mc-quick-title">View Active Jobs</span>
            <span className="mc-quick-desc">Manage accepted repairs, navigation preparation, and costs.</span>
          </Link>

          <Link to="/mechanic/job-history" className="mc-quick-card">
            <span className="mc-badge mc-badge--blue" style={{ alignSelf: 'flex-start' }}>History &amp; Reviews</span>
            <span className="mc-quick-title">View Job History</span>
            <span className="mc-quick-desc">Check completed jobs, cancelled records, and customer reviews.</span>
          </Link>

          <Link to="/mechanic/profile-settings" className="mc-quick-card">
            <span className="mc-badge mc-badge--blue" style={{ alignSelf: 'flex-start' }}>Profile &amp; Settings</span>
            <span className="mc-quick-title">Manage Profile &amp; Availability</span>
            <span className="mc-quick-desc">Update skills, supported vehicles, and availability settings.</span>
          </Link>
        </div>
      </section>

      {/* 4. New Assistance Requests & Active Job Previews */}
      <div className="mc-dash-grid">
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">
              New Assistance Requests{isDemonstrationMode ? ' (Demo)' : ''}
            </h3>
            <Link to="/mechanic/assistance-requests" className="mc-link">
              View All Requests &rarr;
            </Link>
          </div>
          <div className="mc-card-body">
            {!isDemonstrationMode ? (
              <div className="mc-empty-state">
                {dashboardSummary?.assistance_requests?.reason ||
                  'Pending assistance request discovery and dispatch matching are scheduled for Phase 17.'}
              </div>
            ) : assistanceRequests.length === 0 ? (
              <div className="mc-empty-state">No new demonstration assistance requests.</div>
            ) : (
              <div className="mc-list">
                {assistanceRequests.slice(0, 3).map((req) => (
                  <div key={req.id} className="mc-list-item">
                    <div style={{ flex: '1 1 240px' }}>
                      <div className="mc-list-title">
                        {req.reference_no || req.id} &bull; {formatVehicleSnapshot(req.vehicle_snapshot)}
                      </div>
                      <div className="mc-list-sub">
                        {req.breakdown_category} ({req.urgency}) &bull; {req.location_summary}
                      </div>
                      <div className="mc-list-sub">{req.breakdown_description}</div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                      <span className="mc-badge mc-badge--amber">{getMechanicStatusLabel(req.status)}</span>
                      <Link
                        to={`/mechanic/assistance-requests?tab=details&requestId=${encodeURIComponent(req.id)}`}
                        className="mc-link"
                      >
                        View Details
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">
              Current Active Job{isDemonstrationMode ? ' (Demo)' : ''}
            </h3>
            <Link
              to={
                currentActiveJob
                  ? `/mechanic/active-jobs?tab=overview&requestId=${encodeURIComponent(
                      currentActiveJob.request_id || currentActiveJob.id
                    )}`
                  : '/mechanic/active-jobs'
              }
              className="mc-link"
            >
              Open Active Jobs &rarr;
            </Link>
          </div>
          <div className="mc-card-body">
            {!isDemonstrationMode && dashboardLoading && !currentActiveJob ? (
              <div className="mc-empty-state">Loading active job preview...</div>
            ) : !currentActiveJob ? (
              <div className="mc-empty-state">No active job currently assigned.</div>
            ) : (
              <div className="mc-list">
                <div className="mc-list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="mc-list-title">
                      {currentActiveJob.reference_no || currentActiveJob.id} &bull;{' '}
                      {formatVehicleSnapshot(currentActiveJob.vehicle_snapshot)}
                    </span>
                    <span className="mc-badge mc-badge--blue">
                      {getMechanicStatusLabel(currentActiveJob.status)}
                    </span>
                  </div>
                  <div className="mc-list-sub">
                    {currentActiveJob.breakdown_category || 'General'} &bull;{' '}
                    {currentActiveJob.location_summary || 'Location unavailable'}
                  </div>
                  {!isDemonstrationMode && dashboardSummary?.active_jobs?.has_multiple_active_jobs && (
                    <div className="mc-list-sub" style={{ color: '#1d4ed8' }}>
                      Multiple active jobs are assigned. Open Active Jobs to switch between them.
                    </div>
                  )}
                  <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '4px' }}>
                    Latest update:{' '}
                    {formatAsiaColomboDateTime(
                      currentActiveJob.updated_at || currentActiveJob.created_at
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 5. Recent Job Activity & Customer Rating Summary */}
      <div className="mc-dash-grid">
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">
              Recent Job Activity{isDemonstrationMode ? ' (Demo)' : ''}
            </h3>
            <Link to="/mechanic/job-history" className="mc-link">
              View History &rarr;
            </Link>
          </div>
          <div className="mc-card-body">
            {!isDemonstrationMode ? (
              recentActivitiesLoading && dashboardRecentActivities.activities.length === 0 ? (
                <div className="mc-empty-state">Loading recent activities...</div>
              ) : recentActivitiesError ? (
                <div className="mc-alert mc-alert--warn" role="alert">
                  {recentActivitiesError}
                </div>
              ) : dashboardRecentActivities.activities.length === 0 ? (
                <div className="mc-empty-state">No recent recorded activity found.</div>
              ) : (
                <div className="mc-list">
                  {dashboardRecentActivities.activities.map((act) => (
                    <div key={act.event_id} className="mc-list-item">
                      <div>
                        <Link to={act.target_path} className="mc-list-title" style={{ textDecoration: 'none' }}>
                          {act.title}
                        </Link>
                        <div className="mc-list-sub">
                          {act.description ? `${act.description} • ` : ''}
                          {formatAsiaColomboDateTime(act.occurred_at)}
                        </div>
                      </div>
                      <span className="mc-badge mc-badge--slate">{act.status}</span>
                    </div>
                  ))}
                  {!dashboardRecentActivities.is_complete && (
                    <div className="mc-list-sub">
                      Some activity sources were truncated or unavailable.
                    </div>
                  )}
                </div>
              )
            ) : recentJobActivities.length === 0 ? (
              <div className="mc-empty-state">No recent demonstration activity recorded.</div>
            ) : (
              <div className="mc-list">
                {recentJobActivities.map((act) => (
                  <div key={act.id} className="mc-list-item">
                    <div>
                      <div className="mc-list-title">{act.title}</div>
                      <div className="mc-list-sub">
                        {act.detail} &bull; {String(act.timestamp).slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                    <span className="mc-badge mc-badge--slate">{act.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">
              Customer Rating Summary{isDemonstrationMode ? ' (Demo)' : ''}
            </h3>
            <Link to="/mechanic/job-history?tab=reviews" className="mc-link">
              All Reviews &rarr;
            </Link>
          </div>
          <div className="mc-card-body">
            {!isDemonstrationMode ? (
              !stats.ratingSummary.total_available ? (
                <div className="mc-empty-state">
                  Customer rating statistics are currently unavailable.
                </div>
              ) : stats.ratingSummary.review_count === 0 ? (
                <div className="mc-empty-state">Not Rated — No eligible published reviews yet.</div>
              ) : (
                <div className="mc-list">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>
                      {ratingDisplay}
                    </strong>
                    <span className="mc-badge mc-badge--green">
                      {stats.ratingSummary.review_count} Published Review(s)
                    </span>
                  </div>
                </div>
              )
            ) : publishedReviews.length === 0 ? (
              <div className="mc-empty-state">Not Rated — No published demonstration reviews yet.</div>
            ) : (
              <div className="mc-list">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>
                    {ratingDisplay}
                  </strong>
                  <span className="mc-badge mc-badge--green">
                    {stats.ratingSummary.review_count} Published Review(s)
                  </span>
                </div>
                {publishedReviews.slice(0, 2).map((rv) => (
                  <div key={rv.id} className="mc-list-item">
                    <div>
                      <div className="mc-list-title">{rv.title}</div>
                      <div className="mc-list-sub">
                        {rv.customer_name} &bull; {rv.comment}
                      </div>
                    </div>
                    <span className="mc-badge mc-badge--amber">{rv.rating} / 5</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
