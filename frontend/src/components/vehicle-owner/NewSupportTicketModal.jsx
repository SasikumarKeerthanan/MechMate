import React, { useEffect, useState } from 'react';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
} from '../../services/vehicleOwnerDemoData';

const ALLOWED_ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB

export default function NewSupportTicketModal({ isOpen, onClose, onSubmit }) {
  const { isDemonstrationMode } = useVehicleOwner();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState(SUPPORT_TICKET_CATEGORIES[0]);
  const [priority, setPriority] = useState('Medium');
  const [relatedReference, setRelatedReference] = useState('');
  const [description, setDescription] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSubject('');
    setCategory(SUPPORT_TICKET_CATEGORIES[0]);
    setPriority('Medium');
    setRelatedReference('');
    setDescription('');
    setAttachment(null);
    setErrors({});
    setSubmitting(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_ATTACHMENT_TYPES.includes(file.type)) {
      setErrors((prev) => ({
        ...prev,
        attachment: 'Unsupported file type. Only JPG, PNG, WEBP, or PDF files are allowed.',
      }));
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setErrors((prev) => ({
        ...prev,
        attachment: 'Attachment must be 2 MB or smaller.',
      }));
      return;
    }
    setErrors((prev) => ({ ...prev, attachment: '' }));
    setAttachment({
      name: file.name,
      size_label: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      type: file.type,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = {};
    if (!subject.trim() || subject.trim().length < 4) {
      nextErrors.subject = 'Please enter a subject (at least 4 characters).';
    }
    if (!description.trim() || description.trim().length < 10) {
      nextErrors.description = 'Please describe your issue in at least 10 characters.';
    } else if (description.trim().length > 1500) {
      nextErrors.description = 'Description cannot exceed 1500 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmit({
        subject,
        category,
        priority,
        related_reference: relatedReference,
        description,
        attachment: isDemonstrationMode ? attachment : null,
      });
      if (res?.error) {
        setErrors((prev) => ({ ...prev, submit: res.error }));
      }
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        submit: err?.response?.data?.message || 'Unable to create support ticket.',
      }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-tkt-title">
      <div className="vo-modal" style={{ maxWidth: '600px' }}>
        <div className="vo-modal-head">
          <div>
            <h2 id="new-tkt-title" className="vo-modal-title">Create Support Ticket</h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {isDemonstrationMode
                ? 'Demonstration Mode — Support tickets are stored locally in this session and not dispatched to live Administrators.'
                : 'Support tickets are saved to Firestore. Administrator support inbox & attachment delivery are pending Phase 18.'}
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="vo-field">
            <label className="vo-label" htmlFor="tkt-subject">Subject *</label>
            <input
              id="tkt-subject"
              className="vo-input"
              placeholder="Brief summary of the issue or question..."
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={120}
            />
            {errors.subject && <span className="vo-error-text">{errors.subject}</span>}
          </div>

          <div className="vo-form-grid" style={{ gap: '10px' }}>
            <div className="vo-field">
              <label className="vo-label" htmlFor="tkt-category">Support Category *</label>
              <select
                id="tkt-category"
                className="vo-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {SUPPORT_TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="vo-field">
              <label className="vo-label" htmlFor="tkt-priority">Priority</label>
              <select
                id="tkt-priority"
                className="vo-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                {SUPPORT_TICKET_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="vo-field">
            <label className="vo-label" htmlFor="tkt-ref">Related Activity / Reference (Optional)</label>
            <input
              id="tkt-ref"
              className="vo-input"
              placeholder="e.g. BK-DEMO-1001 or Toyota Corolla Axio"
              value={relatedReference}
              onChange={(e) => setRelatedReference(e.target.value)}
              maxLength={80}
            />
          </div>

          <div className="vo-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="vo-label" htmlFor="tkt-desc">Issue Description *</label>
              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                {description.length} / 1500 characters
              </span>
            </div>
            <textarea
              id="tkt-desc"
              className="vo-textarea"
              rows={5}
              placeholder="Explain the issue in detail..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1500}
            />
            {errors.description && <span className="vo-error-text">{errors.description}</span>}
          </div>

          <div className="vo-field">
            <label className="vo-label" htmlFor="tkt-attach">Attachment Preview (Optional — JPG, PNG, WEBP, PDF ≤ 2 MB)</label>
            <input
              id="tkt-attach"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              onChange={handleFileChange}
            />
            {errors.attachment && <span className="vo-error-text">{errors.attachment}</span>}
            {attachment && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', fontSize: '0.82rem', color: '#334155' }}>
                <span>Attached (Demo): <strong>{attachment.name}</strong> ({attachment.size_label})</span>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary vo-btn--sm"
                  onClick={() => setAttachment(null)}
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <div className="vo-modal-foot" style={{ padding: 0, borderTop: 'none' }}>
            <button type="button" className="vo-btn vo-btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="vo-btn vo-btn--primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Ticket (Demo)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
