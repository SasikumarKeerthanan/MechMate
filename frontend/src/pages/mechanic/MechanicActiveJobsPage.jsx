import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMechanic } from '../../context/MechanicContext';
import {
  computeRepairCostSummary,
  formatLkr,
  getMechanicStatusLabel,
  normalizeJobStatus,
  resolveJobByIdentifier,
  TERMINAL_JOB_STATUSES,
} from '../../utils/mechanicValidation';
import ActiveJobOverviewTab from '../../components/mechanic/ActiveJobOverviewTab';
import ActiveJobNavigationTab from '../../components/mechanic/ActiveJobNavigationTab';
import ActiveJobProgressTab from '../../components/mechanic/ActiveJobProgressTab';
import CompleteJobModal from '../../components/mechanic/CompleteJobModal';
import CancelJobModal from '../../components/mechanic/CancelJobModal';
import './MechanicPages.css';

const VALID_TABS = ['overview', 'navigation', 'progress'];

export default function MechanicActiveJobsPage() {
  const {
    isDemonstrationMode,
    activeJobs,
    activeJobsLoading,
    activeJobsError,
    activeJobsMeta,
    refreshActivityData,
    completedJobs,
    cancelledJobs,
    assistanceRequests,
    stats,
    progressJobStatus,
    addJobRepairNote,
    updateJobRepairNote,
    removeJobRepairNote,
    upsertJobMaterial,
    removeJobMaterial,
    updateJobCostCharges,
    completeActiveJob,
    cancelActiveJob,
  } = useMechanic();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = VALID_TABS.includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'overview';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedId, setSelectedId] = useState(
    searchParams.get('requestId') || searchParams.get('jobId') || ''
  );
  const [urlWarning, setUrlWarning] = useState('');
  const [toast, setToast] = useState('');
  const [actionError, setActionError] = useState('');
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const reqParam = searchParams.get('requestId') || searchParams.get('jobId') || '';

    if (tabParam && VALID_TABS.includes(tabParam)) {
      setActiveTab(tabParam);
    } else if (tabParam && !VALID_TABS.includes(tabParam)) {
      setActiveTab('overview');
    }

    if (!reqParam) {
      setSelectedId('');
      setUrlWarning('');
      return;
    }

    if (!isDemonstrationMode) {
      const activeMatch = resolveJobByIdentifier(activeJobs, reqParam);
      if (activeMatch) {
        setSelectedId(reqParam);
        setUrlWarning('');
      } else {
        setSelectedId('');
        setUrlWarning(
          `No genuinely assigned active job matched "${reqParam}".`
        );
      }
      return;
    }

    const activeMatch = resolveJobByIdentifier(activeJobs, reqParam);
    const terminalMatch =
      resolveJobByIdentifier([...completedJobs, ...cancelledJobs], reqParam) ||
      assistanceRequests.find(
        (r) =>
          (r.id === reqParam || r.request_id === reqParam) &&
          TERMINAL_JOB_STATUSES.includes(normalizeJobStatus(r.status))
      );

    if (activeMatch || terminalMatch) {
      setSelectedId(reqParam);
      setUrlWarning('');
    } else {
      setSelectedId('');
      setUrlWarning(
        `No active or historical demonstration job matched "${reqParam}". Showing current active job state.`
      );
    }
  }, [searchParams, isDemonstrationMode, activeJobs, completedJobs, cancelledJobs, assistanceRequests]);

  const { displayedJob, isTerminal } = useMemo(() => {
    if (!isDemonstrationMode) {
      if (selectedId) {
        const activeMatch = resolveJobByIdentifier(activeJobs, selectedId);
        if (activeMatch) return { displayedJob: activeMatch, isTerminal: false };
      }
      return { displayedJob: activeJobs[0] || null, isTerminal: false };
    }
    if (selectedId) {
      const activeMatch = resolveJobByIdentifier(activeJobs, selectedId);
      if (activeMatch) {
        return { displayedJob: activeMatch, isTerminal: false };
      }
      const terminalMatch =
        resolveJobByIdentifier([...completedJobs, ...cancelledJobs], selectedId) ||
        assistanceRequests.find(
          (r) =>
            (r.id === selectedId || r.request_id === selectedId) &&
            TERMINAL_JOB_STATUSES.includes(normalizeJobStatus(r.status))
        );
      if (terminalMatch) {
        return { displayedJob: terminalMatch, isTerminal: true };
      }
    }
    const primaryActive = activeJobs[0] || null;
    return { displayedJob: primaryActive, isTerminal: false };
  }, [isDemonstrationMode, selectedId, activeJobs, completedJobs, cancelledJobs, assistanceRequests]);

  const switchTab = (nextTab) => {
    if (!VALID_TABS.includes(nextTab)) return;
    setActiveTab(nextTab);
    setActionError('');
    const params = { tab: nextTab };
    if (displayedJob?.request_id || displayedJob?.id) {
      params.requestId = displayedJob.request_id || displayedJob.id;
    }
    setSearchParams(params, { replace: true });
  };

  const handleProgressStatus = (jobId, nextStatus) => {
    setActionError('');
    const res = progressJobStatus(jobId, nextStatus);
    if (res?.error) {
      setActionError(res.error);
      return res;
    }
    showToast(
      `Demonstration job updated to ${getMechanicStatusLabel(nextStatus)} locally.`
    );
    return res;
  };

  const handleConfirmComplete = (jobId, payload) => {
    const res = completeActiveJob(jobId, payload);
    if (res?.success) {
      setCompleteModalOpen(false);
      setSelectedId(res.job?.request_id || res.job?.id || '');
      showToast(
        `Demonstration job ${res.job?.reference_no || jobId} marked Completed and moved to Job History.`
      );
    }
    return res;
  };

  const handleConfirmCancel = (jobId, payload) => {
    const res = cancelActiveJob(jobId, payload);
    if (res?.success) {
      setCancelModalOpen(false);
      setSelectedId(res.job?.request_id || res.job?.id || '');
      showToast(
        `Demonstration job ${res.job?.reference_no || jobId} cancelled locally and moved to Job History.`
      );
    }
    return res;
  };

  const summaryCost = displayedJob
    ? computeRepairCostSummary({
        materials: displayedJob.materials,
        labourCharge: displayedJob.labour_charge,
        otherCharges: displayedJob.other_charges,
        finalPrice: displayedJob.final_price,
      })
    : null;

  return (
    <div className="mc-page">
      {isDemonstrationMode ? (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Active Jobs Preview (Development Only):</strong> Status progression, repair
            notes, materials, and cost estimates operate on isolated local demonstration state. No
            Firestore writes, live GPS tracking, or shop inventory deductions occur.
          </span>
          <span className="mc-badge mc-badge--blue">Demonstration Data</span>
        </div>
      ) : (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Active Jobs (Phase 08.4 Read-Only):</strong> Assigned active jobs are loaded
            from your Mechanic backend API. Google Maps navigation (Phase 16) and operational
            status progression (Phase 17) remain disabled.
          </span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="mc-btn mc-btn--secondary mc-btn--sm"
              disabled={activeJobsLoading}
              onClick={refreshActivityData}
            >
              {activeJobsLoading ? 'Refreshing...' : 'Refresh'}
            </button>
            <span className="mc-badge mc-badge--slate">Mutations Pending Phase 17</span>
          </div>
        </div>
      )}

      {toast && (
        <div className="mc-toast" role="status">
          <span>{toast}</span>
          <Link to="/mechanic/job-history" className="mc-link" style={{ color: '#93c5fd' }}>
            View Job History &rarr;
          </Link>
        </div>
      )}

      {urlWarning && (
        <div className="mc-alert mc-alert--warn" role="alert">
          {urlWarning}
        </div>
      )}

      {actionError && (
        <div className="mc-alert mc-alert--error" role="alert">
          {actionError}
        </div>
      )}

      {activeJobsMeta.has_multiple_active_jobs && !isDemonstrationMode && (
        <div className="mc-alert mc-alert--warn" role="alert">
          <strong>Multiple Active Jobs Detected ({activeJobsMeta.active_jobs_count}):</strong>{' '}
          Multiple active assigned jobs exist in storage. All assigned records are preserved below:
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
            {activeJobs.map((j) => (
              <button
                key={j.id}
                type="button"
                className={`mc-btn mc-btn--sm ${
                  displayedJob?.id === j.id ? 'mc-btn--primary' : 'mc-btn--secondary'
                }`}
                onClick={() => {
                  setSelectedId(j.request_id || j.id);
                  setSearchParams(
                    { tab: activeTab, requestId: j.request_id || j.id },
                    { replace: true }
                  );
                }}
              >
                {j.reference_no || j.id} ({getMechanicStatusLabel(j.status)})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active Job Summary KPI Cards */}
      <section className="mc-kpi-grid" aria-label="Active job summary">
        <div className="mc-kpi-card" style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {stats.activeJobsCount !== null && stats.activeJobsCount !== undefined
                ? stats.activeJobsCount
                : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Active Jobs</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#0d9488', '--kpi-bg': '#f0fdfa' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value" style={{ fontSize: '1.15rem' }}>
              {activeJobsError
                ? 'Unavailable'
                : displayedJob
                  ? getMechanicStatusLabel(displayedJob.status)
                  : stats.activeJobsCount === 0
                    ? 'No Active Job'
                    : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Current Job Status</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#d97706', '--kpi-bg': '#fffbeb' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value" style={{ fontSize: '1.15rem' }}>
              {summaryCost ? formatLkr(summaryCost.estimatedCost) : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Estimated Repair Cost</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#475569', '--kpi-bg': '#f1f5f9' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value" style={{ fontSize: '1.15rem' }}>
              {activeJobsError
                ? 'Unavailable'
                : displayedJob
                  ? displayedJob.reference_no || displayedJob.id
                  : stats.activeJobsCount === 0
                    ? 'None'
                    : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Job Reference</div>
          </div>
        </div>
      </section>

      {!isDemonstrationMode && activeJobsLoading ? (
        <section className="mc-card mc-card--padded">
          <div className="mc-empty-state">Loading assigned active jobs...</div>
        </section>
      ) : !isDemonstrationMode && activeJobsError ? (
        <section className="mc-card mc-card--padded">
          <div className="mc-alert mc-alert--error" role="alert">
            {activeJobsError}
          </div>
        </section>
      ) : !displayedJob ? (
        <section className="mc-card mc-card--padded">
          <div className="mc-empty-state">
            <h3 style={{ margin: '0 0 6px', color: '#0f172a', fontSize: '1.02rem' }}>
              No Active Demonstration Job
            </h3>
            <p style={{ margin: '0 0 14px' }}>
              You do not currently have an active job assigned. Accept a pending request from
              Assistance Requests to start managing navigation and repair progress.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <Link to="/mechanic/assistance-requests" className="mc-btn mc-btn--primary mc-btn--sm">
                Browse Assistance Requests &rarr;
              </Link>
              <Link to="/mechanic/job-history" className="mc-btn mc-btn--secondary mc-btn--sm">
                View Job History
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <>
          {isTerminal && (
            <div className="mc-alert mc-alert--warn" role="status" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span>
                <strong>Historical / Terminal Record:</strong> This job is{' '}
                <strong>{getMechanicStatusLabel(displayedJob.status)}</strong>. Active progression,
                notes, materials, and cost mutations are locked.
              </span>
              <Link to="/mechanic/job-history" className="mc-btn mc-btn--secondary mc-btn--sm">
                Open Job History &rarr;
              </Link>
            </div>
          )}

          {/* Internal Section Tabs */}
          <div className="mc-tabs" role="tablist" aria-label="Active Job Sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              className={`mc-tab-btn ${activeTab === 'overview' ? 'mc-tab-btn--active' : ''}`}
              onClick={() => switchTab('overview')}
            >
              Job Overview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'navigation'}
              className={`mc-tab-btn ${activeTab === 'navigation' ? 'mc-tab-btn--active' : ''}`}
              onClick={() => switchTab('navigation')}
            >
              Navigation
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'progress'}
              className={`mc-tab-btn ${activeTab === 'progress' ? 'mc-tab-btn--active' : ''}`}
              onClick={() => switchTab('progress')}
            >
              Repair Progress
            </button>
          </div>

          {activeTab === 'overview' && (
            <ActiveJobOverviewTab
              job={displayedJob}
              isTerminal={isTerminal}
              onSwitchTab={switchTab}
            />
          )}

          {activeTab === 'navigation' && (
            <ActiveJobNavigationTab
              job={displayedJob}
              isDemonstrationMode={isDemonstrationMode}
              isTerminal={isTerminal}
              onProgressStatus={handleProgressStatus}
              onSwitchTab={switchTab}
            />
          )}

          {activeTab === 'progress' && (
            <ActiveJobProgressTab
              job={displayedJob}
              isDemonstrationMode={isDemonstrationMode}
              isTerminal={isTerminal}
              onProgressStatus={handleProgressStatus}
              onAddNote={addJobRepairNote}
              onUpdateNote={updateJobRepairNote}
              onRemoveNote={removeJobRepairNote}
              onUpsertMaterial={upsertJobMaterial}
              onRemoveMaterial={removeJobMaterial}
              onUpdateCostCharges={updateJobCostCharges}
              onOpenCompleteModal={() => setCompleteModalOpen(true)}
              onOpenCancelModal={() => setCancelModalOpen(true)}
            />
          )}
        </>
      )}

      <CompleteJobModal
        isOpen={completeModalOpen}
        job={displayedJob}
        onClose={() => setCompleteModalOpen(false)}
        onConfirm={handleConfirmComplete}
      />

      <CancelJobModal
        isOpen={cancelModalOpen}
        job={displayedJob}
        onClose={() => setCancelModalOpen(false)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
