import React from 'react';
import { useNavigate } from 'react-router-dom';
import { BOOKING_TERMINAL_STATUSES } from '../../services/vehicleOwnerDemoData';

export default function BookingDetailsModal({
  booking,
  hasReview,
  onClose,
  onViewServiceCentre,
  onReschedule,
  onCancel,
  onWriteReview,
}) {
  const navigate = useNavigate();
  if (!booking) return null;

  const isTerminal = BOOKING_TERMINAL_STATUSES.includes(booking.status);
  const canReschedule = !isTerminal && booking.status !== 'In Progress';
  const canCancel = !isTerminal && booking.status !== 'In Progress';
  const canReview = booking.status === 'Completed' && !hasReview;

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="bk-details-title">
      <div className="vo-modal" style={{ maxWidth: '640px' }}>
        <div className="vo-modal-head">
          <div>
            <h2 id="bk-details-title" className="vo-modal-title">
              Booking Details — {booking.reference_no || booking.id}
            </h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {booking.provider_name} &bull; Created: {booking.created_at}
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="vo-badge vo-badge--blue">{booking.status}</span>
            {booking.is_preferred_only && (
              <span className="vo-badge vo-badge--amber">Preferred Appointment (Unconfirmed)</span>
            )}
          </div>

          <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <div>
              <span className="vo-spec-label">Service Centre</span>
              <span className="vo-spec-value">{booking.provider_name}</span>
            </div>
            <div>
              <span className="vo-spec-label">Provider Contact</span>
              <span className="vo-spec-value">{booking.provider_phone || 'Not listed'}</span>
            </div>
            <div>
              <span className="vo-spec-label">Selected Service</span>
              <span className="vo-spec-value">{booking.service_name}</span>
            </div>
            <div>
              <span className="vo-spec-label">Vehicle</span>
              <span className="vo-spec-value">{booking.vehicle_name}</span>
            </div>
            <div>
              <span className="vo-spec-label">
                {booking.status === 'Confirmed' ? 'Confirmed Date & Time' : 'Preferred Date & Time'}
              </span>
              <span className="vo-spec-value">
                {booking.scheduled_date} {booking.preferred_time ? `at ${booking.preferred_time}` : ''}
              </span>
            </div>
            <div>
              <span className="vo-spec-label">Estimated Price</span>
              <span className="vo-spec-value">
                {typeof booking.estimated_price === 'number'
                  ? `LKR ${booking.estimated_price.toLocaleString()}`
                  : 'Not specified'}
              </span>
            </div>
          </div>

          {booking.reschedule_request && (
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '12px', fontSize: '0.84rem', color: '#92400e' }}>
              <strong>Rescheduling Requested:</strong> {booking.reschedule_request.requested_date} at{' '}
              {booking.reschedule_request.requested_time}
              {booking.reschedule_request.reason ? ` — "${booking.reschedule_request.reason}"` : ''}
            </div>
          )}

          {booking.cancellation_reason && (
            <div className="auth-error" style={{ borderRadius: '10px', padding: '12px', fontSize: '0.84rem', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }}>
              <strong>Cancellation Reason:</strong> {booking.cancellation_reason}
              {booking.cancelled_at ? ` (${booking.cancelled_at})` : ''}
            </div>
          )}

          {booking.work_description && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', fontSize: '0.86rem', color: '#334155' }}>
              <strong>Work Description:</strong> {booking.work_description}
              {booking.notes ? <div style={{ marginTop: '4px', color: '#64748b' }}>Notes: {booking.notes}</div> : null}
            </div>
          )}
        </div>

        <div className="vo-modal-foot">
          {onViewServiceCentre && booking.provider_id && (
            <button
              type="button"
              className="vo-btn vo-btn--secondary vo-btn--sm"
              onClick={() => {
                onClose();
                onViewServiceCentre(booking.provider_id);
              }}
            >
              View Service Centre
            </button>
          )}
          <button
            type="button"
            className="vo-btn vo-btn--secondary vo-btn--sm"
            onClick={() => {
              onClose();
              navigate(`/vehicle-owner/messages-support?bookingId=${encodeURIComponent(booking.id)}`);
            }}
          >
            Send Inquiry
          </button>
          {canReschedule && onReschedule && (
            <button
              type="button"
              className="vo-btn vo-btn--secondary vo-btn--sm"
              onClick={() => {
                onClose();
                onReschedule(booking);
              }}
            >
              Request Rescheduling
            </button>
          )}
          {canCancel && onCancel && (
            <button
              type="button"
              className="vo-btn vo-btn--danger vo-btn--sm"
              onClick={() => {
                onClose();
                onCancel(booking);
              }}
            >
              Cancel Booking
            </button>
          )}
          {canReview && onWriteReview && (
            <button
              type="button"
              className="vo-btn vo-btn--primary vo-btn--sm"
              onClick={() => {
                onClose();
                onWriteReview(booking);
              }}
            >
              Write Review
            </button>
          )}
          <button type="button" className="vo-btn vo-btn--primary vo-btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
