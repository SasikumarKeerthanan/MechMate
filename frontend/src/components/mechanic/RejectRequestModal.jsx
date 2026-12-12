import React, { useEffect, useState } from 'react';
import {
  MECHANIC_REJECTION_REASONS,
  validateRejectionPayload,
} from '../../utils/mechanicValidation';

export default function RejectRequestModal({ isOpen, request, onClose, onConfirm }) {
  const [reason, setReason] = useState(MECHANIC_REJECTION_REASONS[0]);
  const [otherText, setOtherText] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setReason(MECHANIC_REJECTION_REASONS[0]);
    setOtherText('');
    setError('');
    setSubmitting(false);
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

  const handleSubmit = (e) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateRejectionPayload({ reason, otherText });
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    setError('');
    const res = onConfirm(request.id, { reason, otherText });
    if (res?.error) {
      setError(res.error);
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
  };

  return (
    <div className="mc-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mc-reject-title">
      <div className="mc-modal mc-modal--sm">
        <div className="mc-modal-head">
          <div>
            <h2 id="mc-reject-title" className="mc-modal-title">
              Reject Assistance Request (Demo)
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
            aria-label="Close rejection modal"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="mc-modal-body">
            {error && (
              <div className="mc-alert mc-alert--error" role="alert">
                {error}
              </div>
            )}

            <div className="mc-field">
              <label className="mc-label" htmlFor="mc-reject-reason">
                Rejection Reason *
              </label>
              <select
                id="mc-reject-reason"
                className="mc-select"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError('');
                }}
              >
                {MECHANIC_REJECTION_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {reason === 'Other' && (
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-reject-other">
                  Explanation (5–500 characters) *
                </label>
                <textarea
                  id="mc-reject-other"
                  className="mc-textarea"
                  rows={3}
                  maxLength={500}
                  value={otherText}
                  onChange={(e) => {
                    setOtherText(e.target.value);
                    setError('');
                  }}
                  placeholder="Provide a brief explanation..."
                />
                <span className="mc-list-sub">{otherText.trim().length} / 500 characters</span>
              </div>
            )}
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
              type="submit"
              className="mc-btn mc-btn--danger"
              disabled={submitting}
            >
              {submitting ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
