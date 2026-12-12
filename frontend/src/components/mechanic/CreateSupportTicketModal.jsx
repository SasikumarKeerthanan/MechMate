import React, { useEffect, useState } from 'react';
import {
  MECHANIC_SUPPORT_CATEGORIES,
  MECHANIC_SUPPORT_PRIORITIES,
  validateSupportTicketCreate,
} from '../../utils/mechanicValidation';

export default function CreateSupportTicketModal({
  isOpen,
  isDemonstrationMode = false,
  onClose,
  onConfirm,
}) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState(MECHANIC_SUPPORT_CATEGORIES[0]);
  const [priority, setPriority] = useState('Medium');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSubject('');
    setCategory(MECHANIC_SUPPORT_CATEGORIES[0]);
    setPriority('Medium');
    setDescription('');
    setError('');
    setSubmitting(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const check = validateSupportTicketCreate({ subject, category, priority, description });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setSubmitting(true);
    setError('');
    const res = await onConfirm({ subject, category, priority, description });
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
      aria-labelledby="mc-create-tkt-title"
    >
      <div className="mc-modal">
        <div className="mc-modal-head">
          <div>
            <h2 id="mc-create-tkt-title" className="mc-modal-title">
              {isDemonstrationMode ? 'Create Support Ticket (Demo)' : 'Create Support Ticket'}
            </h2>
            <span className="mc-list-sub">
              {isDemonstrationMode
                ? 'Account-scoped demonstration ticket — no Firestore writes occur.'
                : 'Submit a support inquiry to the MechMate team.'}
            </span>
          </div>
          <button
            type="button"
            className="mc-modal-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close support ticket modal"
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
              <label className="mc-label" htmlFor="mc-tkt-subject">
                Subject (5–150 characters) *
              </label>
              <input
                id="mc-tkt-subject"
                type="text"
                maxLength={150}
                className="mc-input"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setError('');
                }}
                placeholder="Brief summary of your question or issue"
              />
            </div>

            <div className="mc-filter-grid">
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-tkt-category">
                  Category *
                </label>
                <select
                  id="mc-tkt-category"
                  className="mc-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {MECHANIC_SUPPORT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-tkt-priority">
                  Priority *
                </label>
                <select
                  id="mc-tkt-priority"
                  className="mc-select"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  {MECHANIC_SUPPORT_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mc-field">
              <label className="mc-label" htmlFor="mc-tkt-desc">
                Description (10–2000 characters) *
              </label>
              <textarea
                id="mc-tkt-desc"
                rows={4}
                maxLength={2000}
                className="mc-textarea"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setError('');
                }}
                placeholder="Describe the issue clearly..."
              />
            </div>

            <div className="mc-alert mc-alert--warn">
              {isDemonstrationMode
                ? 'File attachments are not supported in Phase 07.5. Submitting creates a local demonstration ticket with status Open and does not fabricate an Administrator reply.'
                : 'File attachments are not supported. Submitting creates a genuine support ticket with status Open.'}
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
            <button type="submit" className="mc-btn mc-btn--primary" disabled={submitting}>
              {submitting
                ? 'Submitting...'
                : isDemonstrationMode
                  ? 'Submit Ticket (Demo)'
                  : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
