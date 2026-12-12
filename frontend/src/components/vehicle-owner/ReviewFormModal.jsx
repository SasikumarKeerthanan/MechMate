import React, { useState, useEffect } from 'react';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';

const MAX_COMMENT_LEN = 500;
const MIN_COMMENT_LEN = 10;

export default function ReviewFormModal({
  isOpen,
  mode = 'create', // 'create' | 'edit'
  target = null, // { provider_name, activity_reference, ... } or existing review
  onClose,
  onSubmit,
}) {
  const { isDemonstrationMode } = useVehicleOwner();
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !target) return;
    if (mode === 'edit') {
      setRating(Number(target.rating) || 5);
      setTitle(target.title || '');
      setComment(target.comment || '');
    } else {
      setRating(5);
      setTitle('');
      setComment('');
    }
    setError('');
    setSubmitting(false);
  }, [isOpen, mode, target]);

  if (!isOpen || !target) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (rating < 1 || rating > 5) {
      setError('Please select a star rating between 1 and 5.');
      return;
    }
    if (!title.trim() || title.trim().length < 3) {
      setError('Please enter a short review title (at least 3 characters).');
      return;
    }
    if (!comment.trim() || comment.trim().length < MIN_COMMENT_LEN) {
      setError(`Please write at least ${MIN_COMMENT_LEN} characters in your review.`);
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await onSubmit({ rating, title: title.trim(), comment: comment.trim() });
      if (res?.error) {
        setError(res.error);
        return;
      }
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to save review.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rev-modal-title">
      <div className="vo-modal vo-modal--sm">
        <div className="vo-modal-head">
          <div>
            <h2 id="rev-modal-title" className="vo-modal-title">
              {mode === 'edit'
                ? (isDemonstrationMode ? 'Edit Review (Demo)' : 'Edit Review')
                : (isDemonstrationMode ? 'Write Review (Demo)' : 'Write Review')}
            </h2>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              {target.provider_name} &bull; Ref: {target.activity_reference || target.reference_no}
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {error && <div className="vo-field-err">{error}</div>}

            <div className="vo-form-field">
              <label>Rating (1 to 5 Stars) *</label>
              <div style={{ display: 'flex', gap: '6px' }} role="radiogroup" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} star${star > 1 ? 's' : ''}`}
                    onClick={() => setRating(star)}
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '8px',
                      border: `1.5px solid ${star <= rating ? '#f59e0b' : '#cbd5e1'}`,
                      background: star <= rating ? '#fffbeb' : '#ffffff',
                      color: star <= rating ? '#d97706' : '#94a3b8',
                      fontSize: '1.1rem',
                      cursor: 'pointer',
                    }}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>

            <div className="vo-form-field">
              <label htmlFor="rev-title">Review Title *</label>
              <input
                id="rev-title"
                type="text"
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Summarize your experience"
              />
            </div>

            <div className="vo-form-field">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <label htmlFor="rev-comment">Review Description *</label>
                <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  {comment.length} / {MAX_COMMENT_LEN}
                </span>
              </div>
              <textarea
                id="rev-comment"
                rows={4}
                maxLength={MAX_COMMENT_LEN}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share helpful details about the service..."
              />
            </div>

            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Submitted reviews enter <strong>Pending</strong> moderation in demonstration state (not posted to Firestore).
            </div>
          </div>

          <div className="vo-modal-foot">
            <button type="button" className="vo-btn vo-btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="vo-btn vo-btn--primary">
              {mode === 'edit' ? 'Save Review Changes' : 'Submit Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
