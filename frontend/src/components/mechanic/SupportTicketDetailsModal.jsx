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
  loading = false,
  error = '',
  replySubmitting = false,
  closing = false,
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
      if (e.key === 'Escape' && !replySubmitting && !closing) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, replySubmitting, closing, onClose]);

  if (!isOpen) return null;

  if (loading || error || !ticket) {
    return (
      <div
        className="mc-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mc-tkt-detail-title"
      >
        <div className="mc-modal" style={{ maxWidth: '640px' }}>
          <div className="mc-modal-head">
            <h2 id="mc-tkt-detail-title" className="mc-modal-title">
              Support Ticket Details
            </h2>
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
            {loading ? (
              <div className="mc-empty-state">Loading support ticket...</div>
            ) : (
              <div className="mc-alert mc-alert--warn" role="alert">
                {error || 'Support ticket details are unavailable.'}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const status = normalizeSupportTicketStatus(ticket.status);
  const isClosed = status === 'closed';
  const canReply = isDemonstrationMode ? !isClosed : Boolean(ticket.can_reply);
  const canClose = isDemonstrationMode ? !isClosed : Boolean(ticket.can_close);
  const messages = Array.isArray(ticket.messages) ? ticket.messages : [];

  const handleReplySubmit = async (e) => {
    e.preventDefault();
    if (!canReply || replySubmitting || closing) return;
    const check = validateTicketReplyPayload(replyText);
    if (!check.valid) {
      setReplyError(check.error);
      return;
    }
    const res = await onReply(ticket.id, replyText);
    if (res?.error) {
      setReplyError(res.error);
      return;
    }
    setReplyText('');
    setReplyError('');
  };

  const handleConfirmClose = async () => {
    if (!canClose || closing || replySubmitting) return;
    const res = await onCloseTicket(ticket.id);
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
          ) : (canReply || canClose) ? (
            <form onSubmit={handleReplySubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {replyError && (
                <div className="mc-alert mc-alert--error" role="alert">
                  {replyError}
                </div>
              )}
              {canReply ? (
                <>
                  <label className="mc-label" htmlFor="mc-tkt-reply-input">
                    {isDemonstrationMode
                      ? 'Add Demonstration Reply (5–2000 characters)'
                      : 'Add Reply (5–2000 characters)'}
                  </label>
                  <textarea
                    id="mc-tkt-reply-input"
                    rows={3}
                    maxLength={2000}
                    disabled={replySubmitting || closing}
                    className="mc-textarea"
                    value={replyText}
                    onChange={(e) => {
                      setReplyText(e.target.value);
                      setReplyError('');
                    }}
                    placeholder="Write a follow-up message..."
                  />
                </>
              ) : (
                <div className="mc-alert mc-alert--info">
                  This ticket is resolved. You may close it if your issue is complete.
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                {canReply ? (
                  <button
                    type="submit"
                    className="mc-btn mc-btn--primary mc-btn--sm"
                    disabled={replySubmitting || closing}
                  >
                    {replySubmitting
                      ? 'Sending...'
                      : isDemonstrationMode
                        ? 'Send Reply (Demo)'
                        : 'Send Reply'}
                  </button>
                ) : <span />}
                {canClose && (!confirmingClose ? (
                  <button
                    type="button"
                    className="mc-btn mc-btn--danger mc-btn--sm"
                    disabled={replySubmitting || closing}
                    onClick={() => setConfirmingClose(true)}
                  >
                    {isDemonstrationMode ? 'Close Ticket (Demo)' : 'Close Ticket'}
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.8rem', color: '#991b1b', fontWeight: 600 }}>
                      Confirm closing this ticket?
                    </span>
                    <button
                      type="button"
                      className="mc-btn mc-btn--danger mc-btn--sm"
                      disabled={closing}
                      onClick={handleConfirmClose}
                    >
                      {closing ? 'Closing...' : 'Yes, Close'}
                    </button>
                    <button
                      type="button"
                      className="mc-btn mc-btn--secondary mc-btn--sm"
                      disabled={closing}
                      onClick={() => setConfirmingClose(false)}
                    >
                      Cancel
                    </button>
                  </div>
                ))}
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
