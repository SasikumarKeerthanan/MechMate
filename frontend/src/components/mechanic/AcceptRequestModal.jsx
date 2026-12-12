import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export default function AcceptRequestModal({ isOpen, request, onClose, onConfirm }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [hasActiveConflict, setHasActiveConflict] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSubmitting(false);
    setError('');
    setHasActiveConflict(false);
  }, [isOpen, request?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen || !request) return null;

  const snap = request.vehicle_snapshot || {};
  const vehicleLabel =
    [snap.brand, snap.model, snap.year].filter(Boolean).join(' ') || snap.vehicle_type || 'Vehicle';

  const handleConfirm = () => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    setHasActiveConflict(false);

    const res = onConfirm(request.id);
    if (res?.error) {
      setError(res.error);
      setHasActiveConflict(Boolean(res.activeJobConflict));
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
  };

  return (
    <div className="mc-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mc-accept-title">
      <div className="mc-modal mc-modal--sm">
        <div className="mc-modal-head">
          <div>
            <h2 id="mc-accept-title" className="mc-modal-title">
              Accept Assistance Request (Demo)
            </h2>
            <span className="mc-list-sub">
              Ref: {request.reference_no || request.id}
            </span>
          </div>
          <button
            type="button"
            className="mc-modal-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close confirmation modal"
          >
            ✕
          </button>
        </div>

        <div className="mc-modal-body">
          {error && (
            <div className="mc-alert mc-alert--error" role="alert">
              <div>{error}</div>
              {hasActiveConflict && (
                <div style={{ marginTop: '8px' }}>
                  <Link to="/mechanic/active-jobs" className="mc-link" onClick={onClose}>
                    Go to Active Jobs &rarr;
                  </Link>
                </div>
              )}
            </div>
          )}

          <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155', lineHeight: 1.5 }}>
            Confirm accepting this demonstration assistance request. No live Firestore changes or
            customer notifications will be triggered.
          </p>

          <div className="mc-specs">
            <div>
              <span className="mc-spec-label">Vehicle</span>
              <span className="mc-spec-value">
                {vehicleLabel} ({snap.vehicle_type || 'N/A'})
              </span>
            </div>
            <div>
              <span className="mc-spec-label">Breakdown Category</span>
              <span className="mc-spec-value">{request.breakdown_category}</span>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <span className="mc-spec-label">General Location</span>
              <span className="mc-spec-value">{request.location_summary || 'Not specified'}</span>
            </div>
          </div>
        </div>

        <div className="mc-modal-foot">
          <button
            type="button"
            className="mc-btn mc-btn--secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="mc-btn mc-btn--primary"
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting ? 'Accepting...' : 'Confirm Acceptance'}
          </button>
        </div>
      </div>
    </div>
  );
}
