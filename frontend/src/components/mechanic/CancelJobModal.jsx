import React, { useEffect, useState } from 'react';
import {
  MECHANIC_JOB_CANCELLATION_REASONS,
  validateJobCancellationPayload,
} from '../../utils/mechanicValidation';

export default function CancelJobModal({ isOpen, job, onClose, onConfirm }) {
  const [reason, setReason] = useState(MECHANIC_JOB_CANCELLATION_REASONS[0]);
  const [otherText, setOtherText] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !job) return;
    setReason(MECHANIC_JOB_CANCELLATION_REASONS[0]);
    setOtherText('');
    setError('');
    setSubmitting(false);
  }, [isOpen, job?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen || !job) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateJobCancellationPayload({ reason, otherText });
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    setError('');
    const res = onConfirm(job.id, { reason, otherText });
    if (res?.error) {
      setError(res.error);
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
  };

  return (
    <div
      className="mc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mc-cancel-job-title"
    >
      <div className="mc-modal mc-modal--sm">
        <div className="mc-modal-head">
          <div>
            <h2 id="mc-cancel-job-title" className="mc-modal-title">
              Cancel Active Job (Demo)
            </h2>
            <span className="mc-list-sub">
              Job: {job.reference_no || job.id} &bull; Request: {job.request_id}
            </span>
          </div>
          <button
            type="button"
            className="mc-modal-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close cancellation modal"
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
              <label className="mc-label" htmlFor="mc-cancel-reason">
                Cancellation Reason *
              </label>
              <select
                id="mc-cancel-reason"
                className="mc-select"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError('');
                }}
              >
                {MECHANIC_JOB_CANCELLATION_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {reason === 'Other' && (
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-cancel-other">
                  Explanation (5–500 characters) *
                </label>
                <textarea
                  id="mc-cancel-other"
                  className="mc-textarea"
                  rows={3}
                  maxLength={500}
                  value={otherText}
                  onChange={(e) => {
                    setOtherText(e.target.value);
                    setError('');
                  }}
                  placeholder="Explain why you need to cancel this job..."
                />
              </div>
            )}

            <div className="mc-alert mc-alert--warn">
              Cancellation is permitted before arrival only. This updates demonstration state
              locally without reassigning the request or applying cancellation fees.
            </div>
          </div>

          <div className="mc-modal-foot">
            <button
              type="button"
              className="mc-btn mc-btn--secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Keep Job Active
            </button>
            <button type="submit" className="mc-btn mc-btn--danger" disabled={submitting}>
              {submitting ? 'Cancelling...' : 'Confirm Cancellation (Demo)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
