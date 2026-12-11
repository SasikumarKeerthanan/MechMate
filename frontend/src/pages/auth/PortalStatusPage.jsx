import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './Auth.css';

export default function PortalStatusPage() {
  const { user, role, logout } = useAuth();
  const navigate = useNavigate();

  useDocumentTitle(`MechMate | ${role || 'Account'} Status`);

  const status = String(user?.status || '').toLowerCase();
  const approvalStatus = String(user?.approval_status || '').toLowerCase();
  const isPendingProvider =
    ['Shop Owner', 'Service Centre Owner', 'Mechanic'].includes(role) &&
    (status === 'pending' || approvalStatus === 'pending');

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: '500px' }}>
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h1 className="auth-title">
          {isPendingProvider ? 'Account Pending Approval' : `Welcome, ${user?.name || 'User'}`}
        </h1>
        <p className="auth-subtitle">
          Signed in as <strong>{role || 'Member'}</strong> ({user?.email}).
        </p>

        {isPendingProvider ? (
          <div
            style={{
              background: '#fffbeb',
              border: '1px solid #fde68a',
              color: '#92400e',
              borderRadius: '10px',
              padding: '14px 16px',
              fontSize: '0.88rem',
              lineHeight: 1.55,
              marginBottom: '20px',
              textAlign: 'left',
            }}
            role="status"
          >
            <strong>Approval Required:</strong> Your provider registration is currently{' '}
            <strong>pending administrator review</strong>. Operational dashboard access will be
            enabled once an administrator approves your account.
          </div>
        ) : (
          <div className="auth-info-banner" style={{ marginBottom: '20px', alignItems: 'flex-start' }}>
            <span>
              <strong>Authentication Active:</strong> Your dedicated {role} dashboard and operational
              tools are scheduled for Phase 04.
            </span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button type="button" className="auth-btn" onClick={handleLogout}>
            Sign Out
          </button>
          <Link to="/" className="auth-back-link" style={{ marginTop: '6px' }}>
            &larr; Back to MechMate Home
          </Link>
        </div>
      </div>
    </div>
  );
}
