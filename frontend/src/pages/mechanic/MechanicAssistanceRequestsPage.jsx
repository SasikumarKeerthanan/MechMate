import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMechanic } from '../../context/MechanicContext';
import {
  filterAndSortAssistanceRequests,
  getMechanicStatusLabel,
  MECHANIC_BREAKDOWN_CATEGORIES,
  MECHANIC_URGENCY_LEVELS,
  MECHANIC_VEHICLE_TYPES,
  normalizeMechanicStatus,
} from '../../utils/mechanicValidation';
import AssistanceRequestDetails from '../../components/mechanic/AssistanceRequestDetails';
import AcceptRequestModal from '../../components/mechanic/AcceptRequestModal';
import RejectRequestModal from '../../components/mechanic/RejectRequestModal';
import './MechanicPages.css';

function getUrgencyBadgeClass(urgency) {
  const key = String(urgency || '').toLowerCase();
  if (key === 'high') return 'mc-badge mc-badge--red';
  if (key === 'medium') return 'mc-badge mc-badge--amber';
  return 'mc-badge mc-badge--slate';
}

export default function MechanicAssistanceRequestsPage() {
  const {
    isDemonstrationMode,
    assistanceRequests,
    requestsLoading,
    requestsError,
    requestsMeta,
    refreshActivityData,
    stats,
    acceptAssistanceRequest,
    rejectAssistanceRequest,
  } = useMechanic();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const requestIdParam = searchParams.get('requestId') || '';

  const [activeTab, setActiveTab] = useState(
    tabParam === 'details' && requestIdParam ? 'details' : 'new'
  );
  const [selectedRequestId, setSelectedRequestId] = useState(requestIdParam);
  const [urlWarning, setUrlWarning] = useState('');
  const [toast, setToast] = useState('');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  // Confirmation Modals
  const [acceptTarget, setAcceptTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);

  useEffect(() => {
    const t = searchParams.get('tab');
    const rId = searchParams.get('requestId') || '';
    if (t === 'details' && rId) {
      if (!isDemonstrationMode) {
        setUrlWarning('Live assistance request lookup is pending Phase 08 and Phase 17.');
        setActiveTab('new');
        return;
      }
      const exists = assistanceRequests.some((r) => r.id === rId);
      if (exists) {
        setSelectedRequestId(rId);
        setActiveTab('details');
        setUrlWarning('');
      } else {
        setUrlWarning('The requested assistance record could not be found or is no longer available.');
        setActiveTab('new');
      }
    } else if (t === 'new') {
      setActiveTab('new');
      setUrlWarning('');
    }
  }, [searchParams, isDemonstrationMode, assistanceRequests]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const pendingRequests = useMemo(() => {
    if (!isDemonstrationMode) return [];
    return assistanceRequests.filter((r) => normalizeMechanicStatus(r.status) === 'pending');
  }, [isDemonstrationMode, assistanceRequests]);

  const filteredRequests = useMemo(() => {
    if (!isDemonstrationMode) return [];
    return filterAndSortAssistanceRequests(assistanceRequests, {
      q: searchQuery,
      urgency: urgencyFilter,
      vehicleType: vehicleTypeFilter,
      category: categoryFilter,
      sort: sortBy,
    });
  }, [isDemonstrationMode, assistanceRequests, searchQuery, urgencyFilter, vehicleTypeFilter, categoryFilter, sortBy]);

  const selectedRequest = useMemo(() => {
    if (!isDemonstrationMode || !selectedRequestId) return null;
    return assistanceRequests.find((r) => r.id === selectedRequestId) || null;
  }, [isDemonstrationMode, assistanceRequests, selectedRequestId]);

  const openDetails = (req) => {
    setSelectedRequestId(req.id);
    setActiveTab('details');
    setUrlWarning('');
    setSearchParams({ tab: 'details', requestId: req.id }, { replace: true });
  };

  const returnToNewRequests = () => {
    setActiveTab('new');
    setSearchParams({ tab: 'new' }, { replace: true });
  };

  const clearFilters = () => {
    setSearchQuery('');
    setUrgencyFilter('all');
    setVehicleTypeFilter('all');
    setCategoryFilter('all');
    setSortBy('newest');
  };

  const handleConfirmAccept = (requestId) => {
    const res = acceptAssistanceRequest(requestId);
    if (res?.success) {
      setAcceptTarget(null);
      if (activeTab === 'details') {
        returnToNewRequests();
      }
      showToast(
        `Demonstration request ${res.request?.reference_no || requestId} accepted locally and queued for Active Jobs.`
      );
    }
    return res;
  };

  const handleConfirmReject = (requestId, payload) => {
    const res = rejectAssistanceRequest(requestId, payload);
    if (res?.success) {
      setRejectTarget(null);
      if (activeTab === 'details') {
        returnToNewRequests();
      }
      showToast('Demonstration request rejected locally.');
    }
    return res;
  };

  return (
    <div className="mc-page">
      {isDemonstrationMode ? (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Assistance Requests Preview (Development Only):</strong> Incoming requests and
            accept/reject transitions operate on isolated fictional fixtures without Firestore
            writes.
          </span>
          <span className="mc-badge mc-badge--blue">Demonstration Data</span>
        </div>
      ) : (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Assistance Requests (Phase 08.4 Read-Only):</strong>{' '}
            {requestsLoading
              ? 'Checking assistance request visibility...'
              : requestsError
                ? requestsError
                : requestsMeta.visibility_reason ||
                  'Pending assistance request discovery and dispatch matching are scheduled for Phase 17.'}
          </span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="mc-btn mc-btn--secondary mc-btn--sm"
              disabled={requestsLoading}
              onClick={refreshActivityData}
            >
              {requestsLoading ? 'Refreshing...' : 'Refresh'}
            </button>
            <span className="mc-badge mc-badge--slate">Dispatch Pending Phase 17</span>
          </div>
        </div>
      )}

      {toast && (
        <div className="mc-toast" role="status">
          <span>{toast}</span>
          <Link to="/mechanic/active-jobs" className="mc-link" style={{ color: '#93c5fd' }}>
            View Active Jobs &rarr;
          </Link>
        </div>
      )}

      {urlWarning && (
        <div className="mc-alert mc-alert--warn" role="alert">
          {urlWarning}
        </div>
      )}

      {/* Summary Cards */}
      <section className="mc-kpi-grid" aria-label="Assistance request summary">
        <div className="mc-kpi-card" style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {isDemonstrationMode ? stats.newRequestsCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">New Requests</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#dc2626', '--kpi-bg': '#fef2f2' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {isDemonstrationMode ? stats.highPriorityCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">High Priority Requests</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#0d9488', '--kpi-bg': '#f0fdfa' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {isDemonstrationMode ? stats.acceptedTodayCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Accepted Today</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#64748b', '--kpi-bg': '#f1f5f9' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {isDemonstrationMode ? stats.rejectedTodayCount : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Rejected Today</div>
          </div>
        </div>
      </section>

      {/* Internal Section Tabs */}
      <div className="mc-tabs" role="tablist" aria-label="Assistance Request Sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'new'}
          className={`mc-tab-btn ${activeTab === 'new' ? 'mc-tab-btn--active' : ''}`}
          onClick={returnToNewRequests}
        >
          New Requests{isDemonstrationMode ? ` (${pendingRequests.length})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'details'}
          className={`mc-tab-btn ${activeTab === 'details' ? 'mc-tab-btn--active' : ''}`}
          onClick={() => {
            if (!selectedRequest && pendingRequests[0]) {
              openDetails(pendingRequests[0]);
            } else {
              setActiveTab('details');
            }
          }}
        >
          Request Details
        </button>
      </div>

      {/* Section 1: New Requests */}
      {activeTab === 'new' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <section className="mc-card mc-card--padded">
            <div className="mc-filter-grid">
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-req-search">Search Requests</label>
                <input
                  id="mc-req-search"
                  type="search"
                  className="mc-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Reference, vehicle, category, or location..."
                />
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-req-urgency">Urgency</label>
                <select
                  id="mc-req-urgency"
                  className="mc-select"
                  value={urgencyFilter}
                  onChange={(e) => setUrgencyFilter(e.target.value)}
                >
                  <option value="all">All Urgency Levels</option>
                  {MECHANIC_URGENCY_LEVELS.map((u) => (
                    <option key={u} value={u.toLowerCase()}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-req-vtype">Vehicle Type</label>
                <select
                  id="mc-req-vtype"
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
                <label className="mc-label" htmlFor="mc-req-cat">Breakdown Category</label>
                <select
                  id="mc-req-cat"
                  className="mc-select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  {MECHANIC_BREAKDOWN_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-req-sort">Sort Order</label>
                <select
                  id="mc-req-sort"
                  className="mc-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="urgency_desc">Highest Urgency First</option>
                  <option value="vehicle_asc">Vehicle Name (A–Z)</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span className="mc-list-sub">
                {isDemonstrationMode
                  ? `Showing ${filteredRequests.length} of ${pendingRequests.length} pending demonstration request(s)`
                  : 'Live assistance request feed unavailable (pending Phase 08 & Phase 17)'}
              </span>
              <button type="button" className="mc-btn mc-btn--secondary mc-btn--sm" onClick={clearFilters}>
                Clear Filters
              </button>
            </div>
          </section>

          {!isDemonstrationMode ? (
            <div className="mc-empty-state">
              <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>Live Assistance Requests Unavailable</h3>
              <p style={{ margin: 0 }}>
                Customer emergency request retrieval, acceptance, and dispatch require Phase 08
                backend APIs and Phase 17 workflows.
              </p>
            </div>
          ) : pendingRequests.length === 0 ? (
            <div className="mc-empty-state">
              <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No Pending Assistance Requests</h3>
              <p style={{ margin: 0 }}>
                All demonstration requests in this session have been processed.
              </p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="mc-empty-state">
              <p style={{ margin: '0 0 10px' }}>No pending requests match your selected search or filters.</p>
              <button type="button" className="mc-btn mc-btn--secondary mc-btn--sm" onClick={clearFilters}>
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="mc-list">
              {filteredRequests.map((req) => {
                const snap = req.vehicle_snapshot || {};
                const vehicleTitle =
                  [snap.brand, snap.model, snap.year].filter(Boolean).join(' ') || snap.vehicle_type || 'Vehicle';

                return (
                  <article key={req.id} className="mc-card mc-card--padded">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '1rem', color: '#0f172a' }}>
                            {req.reference_no || req.id} &bull; {vehicleTitle}
                          </strong>
                          <span className="mc-badge mc-badge--slate">{snap.vehicle_type || 'Vehicle'}</span>
                          <span className={getUrgencyBadgeClass(req.urgency)}>Urgency: {req.urgency}</span>
                          <span className="mc-badge mc-badge--amber">{getMechanicStatusLabel(req.status)}</span>
                        </div>
                        <div className="mc-list-sub" style={{ marginTop: '4px' }}>
                          Customer: {req.owner_display_name} &bull; Created:{' '}
                          {req.created_at ? String(req.created_at).slice(0, 16).replace('T', ' ') : 'Unknown'}
                        </div>
                      </div>
                    </div>

                    <p style={{ margin: '10px 0 0', fontSize: '0.88rem', color: '#334155', lineHeight: 1.5 }}>
                      {req.breakdown_description}
                    </p>

                    <div className="mc-specs" style={{ marginTop: '12px' }}>
                      <div>
                        <span className="mc-spec-label">Breakdown Category</span>
                        <span className="mc-spec-value">{req.breakdown_category}</span>
                      </div>
                      <div>
                        <span className="mc-spec-label">Vehicle Condition</span>
                        <span className="mc-spec-value">{req.vehicle_condition || 'Not specified'}</span>
                      </div>
                      <div>
                        <span className="mc-spec-label">General Location</span>
                        <span className="mc-spec-value">{req.location_summary || 'Not specified'}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
                      <button
                        type="button"
                        className="mc-btn mc-btn--primary mc-btn--sm"
                        onClick={() => openDetails(req)}
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
                        onClick={() => setAcceptTarget(req)}
                      >
                        Accept Request
                      </button>
                      <button
                        type="button"
                        className="mc-btn mc-btn--danger mc-btn--sm"
                        onClick={() => setRejectTarget(req)}
                      >
                        Reject Request
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Section 2: Request Details */}
      {activeTab === 'details' && (
        <AssistanceRequestDetails
          request={selectedRequest}
          onAccept={(req) => setAcceptTarget(req)}
          onReject={(req) => setRejectTarget(req)}
          onBackToList={returnToNewRequests}
        />
      )}

      <AcceptRequestModal
        isOpen={Boolean(acceptTarget)}
        request={acceptTarget}
        onClose={() => setAcceptTarget(null)}
        onConfirm={handleConfirmAccept}
      />

      <RejectRequestModal
        isOpen={Boolean(rejectTarget)}
        request={rejectTarget}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleConfirmReject}
      />
    </div>
  );
}
