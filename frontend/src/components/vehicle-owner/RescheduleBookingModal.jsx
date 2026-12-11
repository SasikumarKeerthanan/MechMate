import React, { useState, useEffect } from 'react';

export default function RescheduleBookingModal({ booking, onClose, onSubmit }) {
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('10:00');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const todayStr = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (!booking) return;
    setNewDate(booking.scheduled_date || todayStr);
    setNewTime(booking.preferred_time || '10:00');
    setReason('');
    setError('');
  }, [booking, todayStr]);

  if (!booking) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!newDate) {
      setError('Please select a new preferred date.');
      return;
    }
    if (newDate < todayStr) {
      setError('Past dates cannot be selected.');
      return;
    }
    if (!newTime) {
      setError('Please select a new preferred time.');
      return;
    }
    if (newDate === booking.scheduled_date && newTime === booking.preferred_time) {
      setError('Please choose a different date or time from the current appointment.');
      return;
    }

    onSubmit(booking.id, { new_date: newDate, new_time: newTime, reason });
    onClose();
  };

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="resched-title">
      <div className="vo-modal vo-modal--sm">
        <div className="vo-modal-head">
          <h2 id="resched-title" className="vo-modal-title">Request Rescheduling (Demo)</h2>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ fontSize: '0.84rem', color: '#475569' }}>
              <strong>{booking.reference_no}</strong> &bull; {booking.provider_name}
              <div>
                Current appointment: {booking.scheduled_date} {booking.preferred_time ? `at ${booking.preferred_time}` : ''}
              </div>
            </div>

            {error && <div className="vo-field-err">{error}</div>}

            <div className="vo-form-field">
              <label htmlFor="rs-date">Requested New Date *</label>
              <input
                id="rs-date"
                type="date"
                min={todayStr}
                value={newDate}
                onChange={(e) => {
                  setNewDate(e.target.value);
                  setError('');
                }}
              />
            </div>

            <div className="vo-form-field">
              <label htmlFor="rs-time">Requested New Time *</label>
              <input
                id="rs-time"
                type="time"
                value={newTime}
                onChange={(e) => {
                  setNewTime(e.target.value);
                  setError('');
                }}
              />
            </div>

            <div className="vo-form-field">
              <label htmlFor="rs-reason">Reason (Optional)</label>
              <input
                id="rs-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Schedule conflict"
              />
            </div>

            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
              This records a rescheduling request in demonstration state. Provider acceptance will be handled in Phase 17.
            </div>
          </div>

          <div className="vo-modal-foot">
            <button type="button" className="vo-btn vo-btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="vo-btn vo-btn--primary">
              Submit Reschedule Request
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
