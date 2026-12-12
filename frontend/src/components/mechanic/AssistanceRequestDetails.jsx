import React, { useState } from 'react';
import { getMechanicStatusLabel, normalizeMechanicStatus } from '../../utils/mechanicValidation';

export default function AssistanceRequestDetails({
  request,
  onAccept,
  onReject,
  onBackToList,
}) {
  const [imageExpanded, setImageExpanded] = useState(false);

  if (!request) {
    return (
      <div className="mc-empty-state">
        <p style={{ margin: '0 0 12px' }}>
          The selected assistance request could not be found or is no longer available.
        </p>
        <button type="button" className="mc-btn mc-btn--primary mc-btn--sm" onClick={onBackToList}>
          Return to New Requests
        </button>
      </div>
    );
  }

  const normalizedStatus = normalizeMechanicStatus(request.status);
  const isPending = normalizedStatus === 'pending';
  const isAccepted = normalizedStatus === 'accepted';
  const snap = request.vehicle_snapshot || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <button type="button" className="mc-btn mc-btn--secondary mc-btn--sm" onClick={onBackToList}>
          &larr; Return to New Requests
        </button>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {isPending && (
            <>
              <button
                type="button"
                className="mc-btn mc-btn--primary mc-btn--sm"
                onClick={() => onAccept(request)}
              >
                Accept Request
              </button>
              <button
                type="button"
                className="mc-btn mc-btn--danger mc-btn--sm"
                onClick={() => onReject(request)}
              >
                Reject Request
              </button>
            </>
          )}
        </div>
      </div>

      {/* Request & Vehicle Information */}
      <div className="mc-dash-grid">
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Request Information</h3>
            <span className={`mc-badge ${isPending ? 'mc-badge--amber' : isAccepted ? 'mc-badge--green' : 'mc-badge--red'}`}>
              {getMechanicStatusLabel(request.status)}
            </span>
          </div>
          <div className="mc-card-body">
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Reference</span>
                <span className="mc-spec-value">{request.reference_no || request.id}</span>
              </div>
              <div>
                <span className="mc-spec-label">Urgency</span>
                <span className="mc-spec-value">{request.urgency || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Breakdown Category</span>
                <span className="mc-spec-value">{request.breakdown_category || 'General'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Created At</span>
                <span className="mc-spec-value">
                  {request.created_at ? String(request.created_at).slice(0, 16).replace('T', ' ') : 'Not recorded'}
                </span>
              </div>
            </div>
            {request.rejection_reason && (
              <div className="mc-alert mc-alert--error" style={{ marginTop: '12px' }}>
                <strong>Rejection Reason:</strong> {request.rejection_reason}
              </div>
            )}
          </div>
        </section>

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
                <span className="mc-spec-label">Year</span>
                <span className="mc-spec-value">{snap.year || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Fuel / Transmission</span>
                <span className="mc-spec-value">
                  {[snap.fuel_type, snap.transmission_type].filter(Boolean).join(' / ') || 'Not specified'}
                </span>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="mc-spec-label">Vehicle Condition</span>
                <span className="mc-spec-value">{request.vehicle_condition || 'Not specified'}</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Breakdown Information & Image Preview */}
      <section className="mc-card">
        <div className="mc-card-head">
          <h3 className="mc-card-title">Breakdown Information</h3>
        </div>
        <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <span className="mc-spec-label">Reported Problem</span>
            <p style={{ margin: '4px 0 0', fontSize: '0.9rem', color: '#1e293b', lineHeight: 1.55 }}>
              {request.breakdown_description || 'No additional breakdown description provided.'}
            </p>
          </div>

          <div>
            <span className="mc-spec-label">Breakdown Image</span>
            {request.breakdown_image ? (
              <div style={{ marginTop: '8px' }}>
                <img
                  src={request.breakdown_image}
                  alt={`Breakdown photo for ${request.reference_no || request.id}`}
                  style={{
                    maxWidth: imageExpanded ? '100%' : '260px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    cursor: 'pointer',
                  }}
                  onClick={() => setImageExpanded((v) => !v)}
                />
                <div className="mc-list-sub">Click image to {imageExpanded ? 'shrink' : 'expand'}.</div>
              </div>
            ) : (
              <div className="mc-empty-state" style={{ marginTop: '8px', padding: '14px' }}>
                No Breakdown Image Provided
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Customer & Location Information (Privacy Boundary Enforced) */}
      <div className="mc-dash-grid">
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Customer Information</h3>
            <span className="mc-badge mc-badge--slate">Privacy Protected</span>
          </div>
          <div className="mc-card-body">
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Customer</span>
                <span className="mc-spec-value">{request.owner_display_name || 'Vehicle Owner'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Contact Phone</span>
                <span className="mc-spec-value">
                  {isAccepted
                    ? (request.contact_phone ? `${request.contact_phone} (Demo)` : 'Not provided')
                    : 'Disclosed only after request acceptance'}
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Location Information</h3>
            <span className="mc-badge mc-badge--amber">Maps Pending Phase 16</span>
          </div>
          <div className="mc-card-body">
            <div className="mc-specs">
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="mc-spec-label">General Breakdown Area</span>
                <span className="mc-spec-value">{request.location_summary || 'Not specified'}</span>
              </div>
            </div>
            <p className="mc-list-sub" style={{ marginTop: '10px' }}>
              Turn-by-turn Google Maps navigation and live distance tracking will be integrated in Phases 16 and 17.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
