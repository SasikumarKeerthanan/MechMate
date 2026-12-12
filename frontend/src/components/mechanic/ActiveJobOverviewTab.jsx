import React, { useState } from 'react';
import {
  computeRepairCostSummary,
  formatAsiaColomboDateTime,
  formatLkr,
  getMechanicStatusLabel,
  normalizeJobStatus,
} from '../../utils/mechanicValidation';

function getStatusBadgeClass(status) {
  const st = normalizeJobStatus(status);
  if (st === 'completed') return 'mc-badge mc-badge--green';
  if (st === 'cancelled' || st === 'rejected') return 'mc-badge mc-badge--red';
  if (st === 'in_progress' || st === 'arrived') return 'mc-badge mc-badge--green';
  if (st === 'en_route' || st === 'accepted') return 'mc-badge mc-badge--blue';
  return 'mc-badge mc-badge--slate';
}

export default function ActiveJobOverviewTab({ job, isTerminal, onSwitchTab }) {
  const [imageExpanded, setImageExpanded] = useState(false);
  if (!job) return null;

  const snap = job.vehicle_snapshot || {};
  const notes = Array.isArray(job.repair_notes) ? job.repair_notes : [];
  const latestNote = notes.length > 0 ? notes[notes.length - 1] : null;
  const materials = Array.isArray(job.materials) ? job.materials : [];
  const costSummary = computeRepairCostSummary({
    materials,
    labourCharge: job.labour_charge,
    otherCharges: job.other_charges,
    finalPrice: job.final_price,
  });

  return (
    <div className="mc-tab-stack">
      <div className="mc-dash-grid">
        {/* Job Information */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Job Information</h3>
            <span className={getStatusBadgeClass(job.status)}>
              {getMechanicStatusLabel(job.status)}
            </span>
          </div>
          <div className="mc-card-body">
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Request Reference</span>
                <span className="mc-spec-value">{job.request_id || 'Unavailable'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Job Reference</span>
                <span className="mc-spec-value">{job.reference_no || job.id}</span>
              </div>
              <div>
                <span className="mc-spec-label">Urgency</span>
                <span className="mc-spec-value">{job.urgency || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Request Created</span>
                <span className="mc-spec-value">{formatAsiaColomboDateTime(job.created_at)}</span>
              </div>
              <div>
                <span className="mc-spec-label">Accepted At</span>
                <span className="mc-spec-value">{formatAsiaColomboDateTime(job.accepted_at)}</span>
              </div>
              <div>
                <span className="mc-spec-label">Latest Progress</span>
                <span className="mc-spec-value">
                  {formatAsiaColomboDateTime(job.updated_at || job.accepted_at)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Customer Information */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Customer Information</h3>
            <span className="mc-badge mc-badge--slate">Assigned Mechanic View (Demo)</span>
          </div>
          <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Customer Name</span>
                <span className="mc-spec-value">{job.customer_display_name || 'Unavailable'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Sample Contact Number</span>
                <span className="mc-spec-value">{job.contact_phone || 'Not provided'}</span>
              </div>
            </div>
            <div className="mc-alert mc-alert--warn">
              Customer contact details are demonstration-only. Genuine phone/chat communication
              and server-side assignment checks will be connected in Phase 08 and Phase 18.
            </div>
          </div>
        </section>
      </div>

      <div className="mc-dash-grid">
        {/* Vehicle Information */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Vehicle Information</h3>
          </div>
          <div className="mc-card-body">
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Vehicle Type</span>
                <span className="mc-spec-value">{snap.vehicle_type || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Brand &amp; Model</span>
                <span className="mc-spec-value">
                  {[snap.brand, snap.model].filter(Boolean).join(' ') || 'Not specified'}
                </span>
              </div>
              <div>
                <span className="mc-spec-label">Manufacturing Year</span>
                <span className="mc-spec-value">{snap.year || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Fuel Type</span>
                <span className="mc-spec-value">{snap.fuel_type || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Transmission</span>
                <span className="mc-spec-value">{snap.transmission_type || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Vehicle Condition</span>
                <span className="mc-spec-value">{job.vehicle_condition || 'Not specified'}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Breakdown Information */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Breakdown Information</h3>
          </div>
          <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Breakdown Category</span>
                <span className="mc-spec-value">{job.breakdown_category || 'General'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Location Summary</span>
                <span className="mc-spec-value">{job.location_summary || 'Not specified'}</span>
              </div>
            </div>
            <div>
              <span className="mc-spec-label">Reported Symptoms &amp; Description</span>
              <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: '#1e293b', lineHeight: 1.5 }}>
                {job.breakdown_description || 'No additional breakdown description provided.'}
              </p>
            </div>
            <div>
              <span className="mc-spec-label">Breakdown Image</span>
              {job.breakdown_image ? (
                <div style={{ marginTop: '8px' }}>
                  <img
                    src={job.breakdown_image}
                    alt={`Breakdown photo for ${job.reference_no || job.id}`}
                    style={{
                      maxWidth: imageExpanded ? '100%' : '220px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      cursor: 'pointer',
                    }}
                    onClick={() => setImageExpanded((v) => !v)}
                  />
                </div>
              ) : (
                <div className="mc-empty-state" style={{ marginTop: '6px', padding: '14px' }}>
                  No Breakdown Image Provided
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Repair Information Summary */}
      <section className="mc-card">
        <div className="mc-card-head">
          <h3 className="mc-card-title">Repair Information Summary</h3>
          <span className={getStatusBadgeClass(job.status)}>
            {getMechanicStatusLabel(job.status)}
          </span>
        </div>
        <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="mc-specs">
            <div>
              <span className="mc-spec-label">Repair Notes</span>
              <span className="mc-spec-value">
                {notes.length > 0 ? `${notes.length} note(s)` : 'No notes recorded yet'}
              </span>
            </div>
            <div>
              <span className="mc-spec-label">Parts &amp; Materials</span>
              <span className="mc-spec-value">
                {materials.length > 0
                  ? `${materials.length} item(s) (${formatLkr(costSummary.materialsSubtotal)})`
                  : 'None recorded'}
              </span>
            </div>
            <div>
              <span className="mc-spec-label">Estimated Cost</span>
              <span className="mc-spec-value">{formatLkr(costSummary.estimatedCost)}</span>
            </div>
            <div>
              <span className="mc-spec-label">Final Cost</span>
              <span className="mc-spec-value">
                {costSummary.finalCost !== null ? formatLkr(costSummary.finalCost) : 'Not finalised'}
              </span>
            </div>
          </div>

          {latestNote && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px' }}>
              <span className="mc-spec-label">Latest Repair Note</span>
              <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: '#0f172a' }}>
                {latestNote.note}
              </p>
            </div>
          )}

          {!isTerminal && (
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mc-btn mc-btn--secondary mc-btn--sm"
                onClick={() => onSwitchTab('navigation')}
              >
                Open Navigation View &rarr;
              </button>
              <button
                type="button"
                className="mc-btn mc-btn--primary mc-btn--sm"
                onClick={() => onSwitchTab('progress')}
              >
                Manage Repair Progress &rarr;
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
