import React, { useEffect, useState } from 'react';
import {
  computeRepairCostSummary,
  formatLkr,
  validateJobCompletionPayload,
} from '../../utils/mechanicValidation';

export default function CompleteJobModal({ isOpen, job, onClose, onConfirm }) {
  const [finalSummary, setFinalSummary] = useState('');
  const [finalCost, setFinalCost] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const costSummary = computeRepairCostSummary({
    materials: job?.materials,
    labourCharge: job?.labour_charge,
    otherCharges: job?.other_charges,
    finalPrice: job?.final_price,
  });

  useEffect(() => {
    if (!isOpen || !job) return;
    setFinalSummary(job.final_summary || '');
    const defaultCost =
      job.final_price !== null && job.final_price !== undefined
        ? String(job.final_price)
        : costSummary.estimatedCost !== null
          ? String(costSummary.estimatedCost)
          : '';
    setFinalCost(defaultCost);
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

  const snap = job.vehicle_snapshot || {};
  const vehicleLabel =
    [snap.brand, snap.model, snap.year].filter(Boolean).join(' ') || snap.vehicle_type || 'Vehicle';
  const materialsCount = Array.isArray(job.materials) ? job.materials.length : 0;
  const notesCount = Array.isArray(job.repair_notes) ? job.repair_notes.length : 0;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateJobCompletionPayload({ finalSummary, finalCost });
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    setError('');
    const res = onConfirm(job.id, { finalSummary, finalCost });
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
      aria-labelledby="mc-complete-job-title"
    >
      <div className="mc-modal">
        <div className="mc-modal-head">
          <div>
            <h2 id="mc-complete-job-title" className="mc-modal-title">
              Complete Repair Job (Demo)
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
            aria-label="Close completion modal"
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

            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Vehicle</span>
                <span className="mc-spec-value">
                  {vehicleLabel} ({snap.vehicle_type || 'N/A'})
                </span>
              </div>
              <div>
                <span className="mc-spec-label">Repair Notes / Materials</span>
                <span className="mc-spec-value">
                  {notesCount} note(s) &bull; {materialsCount} material(s)
                </span>
              </div>
              <div>
                <span className="mc-spec-label">Materials Subtotal</span>
                <span className="mc-spec-value">{formatLkr(costSummary.materialsSubtotal)}</span>
              </div>
              <div>
                <span className="mc-spec-label">Estimated Repair Cost</span>
                <span className="mc-spec-value">{formatLkr(costSummary.estimatedCost)}</span>
              </div>
            </div>

            <div className="mc-field">
              <label className="mc-label" htmlFor="mc-complete-final-cost">
                Final Repair Cost (LKR) *
              </label>
              <input
                id="mc-complete-final-cost"
                type="number"
                min="0"
                step="0.01"
                className="mc-input"
                value={finalCost}
                onChange={(e) => {
                  setFinalCost(e.target.value);
                  setError('');
                }}
                placeholder="Enter final cost in LKR (0 or higher)"
              />
              <span className="mc-list-sub">
                Estimated and final costs may differ. Final cost does not trigger customer billing or payment.
              </span>
            </div>

            <div className="mc-field">
              <label className="mc-label" htmlFor="mc-complete-summary">
                Final Repair Summary (10–1000 characters) *
              </label>
              <textarea
                id="mc-complete-summary"
                className="mc-textarea"
                rows={4}
                maxLength={1000}
                value={finalSummary}
                onChange={(e) => {
                  setFinalSummary(e.target.value);
                  setError('');
                }}
                placeholder="Summarize the completed repair work, replaced parts, and roadworthiness checks..."
              />
            </div>

            <div className="mc-alert mc-alert--warn">
              Demonstration confirmation only: this moves the job to local Job History without
              sending customer notifications, creating invoices, or writing to Firestore.
            </div>
          </div>

          <div className="mc-modal-foot">
            <button
              type="button"
              className="mc-btn mc-btn--secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Back
            </button>
            <button type="submit" className="mc-btn mc-btn--primary" disabled={submitting}>
              {submitting ? 'Completing...' : 'Confirm Completion (Demo)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
