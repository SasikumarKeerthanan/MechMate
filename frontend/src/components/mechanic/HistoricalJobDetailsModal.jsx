import React, { useEffect } from 'react';
import {
  computeRepairCostSummary,
  formatAsiaColomboDateTime,
  formatLkr,
  getMechanicStatusLabel,
  JOB_LIFECYCLE_STAGES,
  normalizeJobStatus,
} from '../../utils/mechanicValidation';

export default function HistoricalJobDetailsModal({
  isOpen,
  job,
  loading = false,
  error = '',
  relatedReview,
  onClose,
  onViewReview,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  if (loading || error || !job) {
    return (
      <div
        className="mc-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mc-hist-modal-title"
      >
        <div className="mc-modal" style={{ maxWidth: '640px' }}>
          <div className="mc-modal-head">
            <div>
              <h2 id="mc-hist-modal-title" className="mc-modal-title">
                Historical Job Record (Read-Only)
              </h2>
            </div>
            <button
              type="button"
              className="mc-modal-close"
              onClick={onClose}
              aria-label="Close historical job details"
            >
              ✕
            </button>
          </div>
          <div className="mc-modal-body">
            {loading ? (
              <div className="mc-empty-state">Loading historical job record...</div>
            ) : (
              <div className="mc-alert mc-alert--warn" role="alert">
                {error || 'Historical job record is unavailable.'}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const status = normalizeJobStatus(job.status);
  const isCompleted = status === 'completed';
  const isCancelled = status === 'cancelled';
  const snap = job.vehicle_snapshot || {};
  const notes = Array.isArray(job.repair_notes) ? job.repair_notes : [];
  const materials = Array.isArray(job.materials) ? job.materials : [];
  const history = Array.isArray(job.status_history) ? job.status_history : [];

  const costSummary = computeRepairCostSummary({
    materials,
    labourCharge: job.labour_charge,
    otherCharges: job.other_charges,
    finalPrice: job.final_price,
  });

  const findStageTimestamp = (stage) => {
    if (job?.[stage.timestampField]) return job[stage.timestampField];
    const match = history.find((ev) => normalizeJobStatus(ev?.status) === stage.key);
    return match?.timestamp || null;
  };

  return (
    <div
      className="mc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mc-hist-modal-title"
    >
      <div className="mc-modal" style={{ maxWidth: '760px' }}>
        <div className="mc-modal-head">
          <div>
            <h2 id="mc-hist-modal-title" className="mc-modal-title">
              Historical Job Record (Read-Only)
            </h2>
            <span className="mc-list-sub">
              Job: {job.reference_no || job.id} &bull; Request: {job.request_id || 'Unavailable'}
            </span>
          </div>
          <button
            type="button"
            className="mc-modal-close"
            onClick={onClose}
            aria-label="Close historical job details"
          >
            ✕
          </button>
        </div>

        <div className="mc-modal-body">
          {/* Job Information */}
          <div className="mc-specs">
            <div>
              <span className="mc-spec-label">Terminal Status</span>
              <span className="mc-spec-value">{getMechanicStatusLabel(job.status)}</span>
            </div>
            <div>
              <span className="mc-spec-label">Request Date</span>
              <span className="mc-spec-value">{formatAsiaColomboDateTime(job.created_at)}</span>
            </div>
            <div>
              <span className="mc-spec-label">Accepted Date</span>
              <span className="mc-spec-value">{formatAsiaColomboDateTime(job.accepted_at)}</span>
            </div>
            <div>
              <span className="mc-spec-label">
                {isCancelled ? 'Cancelled Date' : 'Completed Date'}
              </span>
              <span className="mc-spec-value">
                {formatAsiaColomboDateTime(isCancelled ? job.cancelled_at : job.completed_at)}
              </span>
            </div>
          </div>

          {/* Historical Vehicle Snapshot */}
          <div>
            <span className="mc-spec-label" style={{ marginBottom: '6px' }}>
              Historical Vehicle Snapshot
            </span>
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Type</span>
                <span className="mc-spec-value">{snap.vehicle_type || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Brand &amp; Model</span>
                <span className="mc-spec-value">
                  {[snap.brand, snap.model].filter(Boolean).join(' ') || 'Not specified'}
                </span>
              </div>
              <div>
                <span className="mc-spec-label">Year</span>
                <span className="mc-spec-value">{snap.year || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Fuel / Transmission</span>
                <span className="mc-spec-value">
                  {[snap.fuel_type, snap.transmission_type].filter(Boolean).join(' / ') ||
                    'Not specified'}
                </span>
              </div>
              <div>
                <span className="mc-spec-label">Vehicle Condition</span>
                <span className="mc-spec-value">{job.vehicle_condition || 'Not specified'}</span>
              </div>
            </div>
          </div>

          {/* Breakdown Information */}
          <div>
            <span className="mc-spec-label" style={{ marginBottom: '6px' }}>
              Breakdown Information
            </span>
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Category</span>
                <span className="mc-spec-value">{job.breakdown_category || 'General'}</span>
              </div>
              <div>
                <span className="mc-spec-label">General Location</span>
                <span className="mc-spec-value">{job.location_summary || 'Not specified'}</span>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="mc-spec-label">Reported Problem</span>
                <span className="mc-spec-value" style={{ fontWeight: 500 }}>
                  {job.breakdown_description || 'No description recorded.'}
                </span>
              </div>
            </div>
          </div>

          {/* Cancellation Details */}
          {isCancelled && (
            <div className="mc-alert mc-alert--error">
              <div>
                <strong>Cancellation Reason:</strong>{' '}
                {job.cancellation_reason || 'No cancellation reason recorded'}
              </div>
              <div style={{ marginTop: '4px' }}>
                <strong>Status at Cancellation:</strong>{' '}
                {job.cancelled_from_status
                  ? getMechanicStatusLabel(job.cancelled_from_status)
                  : 'Not recorded'}
              </div>
            </div>
          )}

          {/* Repair Information & Costs */}
          {(isCompleted || job.final_summary || materials.length > 0 || costSummary.estimatedCost !== null) && (
            <>
              {job.final_summary && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px' }}>
                  <span className="mc-spec-label">Final Repair Summary</span>
                  <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: '#0f172a', lineHeight: 1.5 }}>
                    {job.final_summary}
                  </p>
                </div>
              )}

              <div>
                <span className="mc-spec-label" style={{ marginBottom: '6px' }}>
                  Repair Cost Summary (LKR)
                </span>
                <div className="mc-specs">
                  <div>
                    <span className="mc-spec-label">Labour Charge</span>
                    <span className="mc-spec-value">{formatLkr(costSummary.labourCharge)}</span>
                  </div>
                  <div>
                    <span className="mc-spec-label">Materials Subtotal</span>
                    <span className="mc-spec-value">
                      {materials.length > 0 ? formatLkr(costSummary.materialsSubtotal) : 'Unavailable'}
                    </span>
                  </div>
                  <div>
                    <span className="mc-spec-label">Other Charges</span>
                    <span className="mc-spec-value">{formatLkr(costSummary.otherCharges)}</span>
                  </div>
                  <div>
                    <span className="mc-spec-label">Estimated Cost</span>
                    <span className="mc-spec-value">{formatLkr(costSummary.estimatedCost)}</span>
                  </div>
                  <div>
                    <span className="mc-spec-label">Final Cost</span>
                    <span className="mc-spec-value">{formatLkr(costSummary.finalCost)}</span>
                  </div>
                  <div>
                    <span className="mc-spec-label">Payment Status</span>
                    <span className="mc-spec-value">Not invoiced (Pending Phase 17)</span>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Historical Repair Notes */}
          <div>
            <span className="mc-spec-label" style={{ marginBottom: '6px' }}>
              Recorded Repair Notes ({notes.length})
            </span>
            {notes.length === 0 ? (
              <div className="mc-empty-state" style={{ padding: '12px' }}>
                No repair notes recorded for this job.
              </div>
            ) : (
              <div className="mc-list">
                {notes.map((n) => (
                  <div key={n.id} className="mc-list-item">
                    <div>
                      <div style={{ fontSize: '0.86rem', color: '#0f172a' }}>{n.note}</div>
                      <div className="mc-list-sub">
                        {formatAsiaColomboDateTime(n.updated_at || n.created_at)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Historical Materials */}
          {materials.length > 0 && (
            <div>
              <span className="mc-spec-label" style={{ marginBottom: '6px' }}>
                Parts &amp; Materials Used ({materials.length})
              </span>
              <div className="mc-table-wrap">
                <table className="mc-table">
                  <thead>
                    <tr>
                      <th>Part / Material</th>
                      <th>Qty</th>
                      <th>Unit Price</th>
                      <th>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {materials.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <div className="mc-list-title">{m.name}</div>
                          {m.description && <div className="mc-list-sub">{m.description}</div>}
                        </td>
                        <td>{m.quantity}</td>
                        <td>{formatLkr(m.unit_price)}</td>
                        <td>{formatLkr(m.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Historical Status Timeline */}
          <div>
            <span className="mc-spec-label" style={{ marginBottom: '6px' }}>
              Recorded Status Timeline (Asia/Colombo)
            </span>
            <ol className="mc-timeline">
              {JOB_LIFECYCLE_STAGES.map((stage) => {
                const ts = findStageTimestamp(stage);
                if (isCancelled && !ts) return null;
                return (
                  <li
                    key={stage.key}
                    className={`mc-timeline-item ${
                      ts ? 'mc-timeline-item--done' : 'mc-timeline-item--pending'
                    }`}
                  >
                    <div className="mc-timeline-dot" aria-hidden="true" />
                    <div className="mc-timeline-content">
                      <div className="mc-timeline-head">
                        <strong>{stage.label}</strong>
                        <span className="mc-badge mc-badge--slate">
                          {ts ? 'Recorded' : 'Unavailable'}
                        </span>
                      </div>
                      <div className="mc-list-sub">
                        {ts ? formatAsiaColomboDateTime(ts) : 'Timestamp not recorded'}
                      </div>
                    </div>
                  </li>
                );
              })}

              {isCancelled && (
                <li className="mc-timeline-item mc-timeline-item--cancelled">
                  <div className="mc-timeline-dot" aria-hidden="true" />
                  <div className="mc-timeline-content">
                    <div className="mc-timeline-head">
                      <strong>Cancelled</strong>
                      <span className="mc-badge mc-badge--red">Terminal</span>
                    </div>
                    <div className="mc-list-sub">
                      {formatAsiaColomboDateTime(job.cancelled_at)}
                    </div>
                  </div>
                </li>
              )}
            </ol>
          </div>
        </div>

        <div className="mc-modal-foot">
          {relatedReview && onViewReview && (
            <button
              type="button"
              className="mc-btn mc-btn--secondary"
              onClick={() => onViewReview(relatedReview)}
            >
              View Customer Review &rarr;
            </button>
          )}
          <button type="button" className="mc-btn mc-btn--primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
