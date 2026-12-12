import React from 'react';
import { getMechanicStatusLabel, normalizeJobStatus } from '../../utils/mechanicValidation';

export default function ActiveJobNavigationTab({
  job,
  isDemonstrationMode,
  isTerminal,
  onProgressStatus,
  onSwitchTab,
}) {
  if (!job) return null;

  const status = normalizeJobStatus(job.status);
  const loc = job.location_details || {};
  const coords = loc.coordinates;

  const canStartJourney = isDemonstrationMode && !isTerminal && status === 'accepted';
  const canMarkArrived = isDemonstrationMode && !isTerminal && status === 'en_route';

  return (
    <div className="mc-tab-stack">
      <div className="mc-dash-grid">
        {/* Location Details */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Breakdown Location Details</h3>
            <span className="mc-badge mc-badge--blue">{getMechanicStatusLabel(job.status)}</span>
          </div>
          <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="mc-specs">
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="mc-spec-label">Location Description</span>
                <span className="mc-spec-value">
                  {loc.description || job.location_summary || 'Location description unavailable'}
                </span>
              </div>
              <div>
                <span className="mc-spec-label">District</span>
                <span className="mc-spec-value">{loc.district || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">City</span>
                <span className="mc-spec-value">{loc.city || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">General Area</span>
                <span className="mc-spec-value">{loc.area || job.location_summary || 'Not specified'}</span>
              </div>
              <div>
                <span className="mc-spec-label">Stored Coordinates</span>
                <span className="mc-spec-value">
                  {coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)
                    ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)} (Demo Only)`
                    : 'Unavailable (Pending Phase 16)'}
                </span>
              </div>
            </div>

            <div className="mc-alert mc-alert--warn">
              <strong>Navigation Availability Notice:</strong> Google Maps rendering is scheduled
              for Phase 16, and live turn-by-turn routing &amp; mechanic GPS tracking are scheduled
              for Phase 17. Distance and ETA are not calculated in Phase 07.3.
            </div>
          </div>
        </section>

        {/* Map Preparation Placeholder */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Map Preview Placeholder</h3>
            <span className="mc-badge mc-badge--slate">Maps Pending Phase 16</span>
          </div>
          <div className="mc-card-body">
            <div className="mc-map-placeholder" role="region" aria-label="Google Maps integration placeholder">
              <svg
                width="38"
                height="38"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#2563eb"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <strong style={{ color: '#0f172a', fontSize: '0.96rem' }}>
                Interactive Map Pending Phase 16
              </strong>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b', maxWidth: '340px' }}>
                Google Maps API calls and continuous device geolocation are intentionally disabled.
                Destination summary: {job.location_summary || 'Unavailable'}.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Simulated Navigation Actions */}
      <section className="mc-card">
        <div className="mc-card-head">
          <h3 className="mc-card-title">Travel Progression Actions (Simulated)</h3>
          <span className="mc-badge mc-badge--blue">Demonstration Only</span>
        </div>
        <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="mc-btn mc-btn--primary"
              disabled={!canStartJourney}
              onClick={() => onProgressStatus(job.id, 'en_route')}
              title={
                status !== 'accepted'
                  ? 'Available only when job status is Accepted.'
                  : 'Transition demonstration job to Mechanic En Route'
              }
            >
              Start Journey (Demo)
            </button>

            <button
              type="button"
              className="mc-btn mc-btn--primary"
              disabled={!canMarkArrived}
              onClick={() => onProgressStatus(job.id, 'arrived')}
              title={
                status !== 'en_route'
                  ? 'Available only when job status is Mechanic En Route.'
                  : 'Transition demonstration job to Arrived'
              }
            >
              Mark as Arrived (Demo)
            </button>

            <button
              type="button"
              className="mc-btn mc-btn--secondary"
              onClick={() => onSwitchTab('overview')}
            >
              View Job Overview
            </button>

            <button
              type="button"
              className="mc-btn mc-btn--secondary"
              onClick={() => onSwitchTab('progress')}
            >
              Continue to Repair Progress &rarr;
            </button>
          </div>

          <p className="mc-list-sub" style={{ margin: 0 }}>
            These buttons simulate manual travel status updates in demonstration mode without GPS
            arrival verification.
          </p>
        </div>
      </section>
    </div>
  );
}
