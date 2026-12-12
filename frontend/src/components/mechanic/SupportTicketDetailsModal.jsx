import React, { useEffect, useState } from 'react';
import {
  formatAsiaColomboDateTime,
  getSupportTicketStatusLabel,
  normalizeSupportTicketStatus,
  validateTicketReplyPayload,
} from '../../utils/mechanicValidation';

export default function SupportTicketDetailsModal({
  isOpen,
  ticket,
  isDemonstrationMode,
  onClose,
  onReply,
  onCloseTicket,
}) {
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState('');
  const [confirmingClose, setConfirmingClose] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setReplyText('');
    setReplyError('');
    setConfirmingClose(false);
  }, [isOpen, ticket?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !ticket) return null;

  const status = normalizeSupportTicketStatus(ticket.status);
  const isClosed = status === 'closed';
  const messages = Array.isArray(ticket.messages) ? ticket.messages : [];

  const handleReplySubmit = (e) => {
    e.preventDefault();
    if (!isDemonstrationMode || isClosed) return;
    const check = validateTicketReplyPayload(replyText);
    if (!check.valid) {
      setReplyError(check.error);
      return;
    }
    const res = onReply(ticket.id, replyText);
    if (res?.error) {
      setReplyError(res.error);
      return;
    }
    setReplyText('');
    setReplyError('');
  };

  const handleConfirmClose = () => {
    if (!isDemonstrationMode || isClosed) return;
    const res = onCloseTicket(ticket.id);
    if (res?.error) {
      setReplyError(res.error);
      return;
    }
    setConfirmingClose(false);
  };

  return (
    <div
      className="mc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mc-tkt-detail-title"
    >
      <div className="mc-modal" style={{ maxWidth: '720px' }}>
        <div className="mc-modal-head">
          <div>
            <h2 id="mc-tkt-detail-title" className="mc-modal-title">
              {ticket.subject}
            </h2>
            <span className="mc-list-sub">
              Ref: {ticket.reference_no || ticket.id} &bull; {ticket.category} &bull; Priority:{' '}
              {ticket.priority}
            </span>
          </div>
          <button
            type="button"
            className="mc-modal-close"
            onClick={onClose}
            aria-label="Close ticket details"
          >
            ✕
          </button>
        </div>

        <div className="mc-modal-body">
          <div className="mc-specs">
            <div>
              <span className="mc-spec-label">Status</span>
              <span className="mc-spec-value">{getSupportTicketStatusLabel(ticket.status)}</span>
            </div>
            <div>
              <span className="mc-spec-label">Created</span>
              <span className="mc-spec-value">{formatAsiaColomboDateTime(ticket.created_at)}</span>
            </div>
            <div>
              <span className="mc-spec-label">Latest Update</span>
              <span className="mc-spec-value">
                {formatAsiaColomboDateTime(ticket.updated_at || ticket.created_at)}
              </span>
            </div>
            {ticket.closed_at && (
              <div>
                <span className="mc-spec-label">Closed At</span>
                <span className="mc-spec-value">{formatAsiaColomboDateTime(ticket.closed_at)}</span>
              </div>
            )}
          </div>

          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px' }}>
            <span className="mc-spec-label">Original Description</span>
            <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: '#0f172a', lineHeight: 1.55 }}>
              {ticket.message}
            </p>
          </div>

          {/* Conversation History */}
          <div>
            <span className="mc-spec-label" style={{ marginBottom: '6px' }}>
              Conversation History ({messages.length})
            </span>
            {messages.length === 0 ? (
              <div className="mc-empty-state" style={{ padding: '12px' }}>
                No replies yet. Demonstration tickets do not generate automated Administrator
                responses.
              </div>
            ) : (
              <div className="mc-list">
                {messages.map((m) => (
                  <div key={m.id} className="mc-list-item">
                    <div style={{ width: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>
                          {m.sender_role === 'Mechanic'
                            ? 'You (Mechanic Demo)'
                            : 'Support Representative (Demo Fixture)'}
                        </strong>
                        <span className="mc-list-sub">
                          {formatAsiaColomboDateTime(m.created_at)}
                        </span>
                      </div>
                      <p style={{ margin: '6px 0 0', fontSize: '0.86rem', color: '#1e293b', lineHeight: 1.45 }}>
                        {m.message}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isClosed ? (
            <div className="mc-alert mc-alert--warn">
              This support ticket is closed. Replies and further modifications are locked.
            </div>
          ) : isDemonstrationMode ? (
            <form onSubmit={handleReplySubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {replyError && (
                <div className="mc-alert mc-alert--error" role="alert">
                  {replyError}
                </div>
              )}
              <label className="mc-label" htmlFor="mc-tkt-reply-input">
                Add Demonstration Reply (5–2000 characters)
              </label>
              <textarea
                id="mc-tkt-reply-input"
                rows={3}
                maxLength={2000}
                className="mc-textarea"
                value={replyText}
                onChange={(e) => {
                  setReplyText(e.target.value);
                  setReplyError('');
                }}
                placeholder="Write a follow-up message..."
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button type="submit" className="mc-btn mc-btn--primary mc-btn--sm">
                  Send Reply (Demo)
                </button>
                {!confirmingClose ? (
                  <button
                    type="button"
                    className="mc-btn mc-btn--danger mc-btn--sm"
                    onClick={() => setConfirmingClose(true)}
                  >
                    Close Ticket (Demo)
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.8rem', color: '#991b1b', fontWeight: 600 }}>
                      Confirm closing this ticket?
                    </span>
                    <button
                      type="button"
                      className="mc-btn mc-btn--danger mc-btn--sm"
                      onClick={handleConfirmClose}
                    >
                      Yes, Close
                    </button>
                    <button
                      type="button"
                      className="mc-btn mc-btn--secondary mc-btn--sm"
                      onClick={() => setConfirmingClose(false)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </form>
          ) : null}
        </div>

        <div className="mc-modal-foot">
          <button type="button" className="mc-btn mc-btn--secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
