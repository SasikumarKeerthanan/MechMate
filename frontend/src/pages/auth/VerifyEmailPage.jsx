import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './Auth.css';

export default function VerifyEmailPage() {
  useDocumentTitle('MechMate | Verify Email');
  const {
    user,
    role,
    isAuthenticated,
    resendVerificationEmail,
    refreshAndSyncEmailVerification,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [cooldown, setCooldown] = useState(0);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const loginPath =
    role === 'Administrator'
      ? '/admin/login'
      : role === 'Vehicle Owner'
        ? '/vehicle-owner/login'
        : '/provider/login';

  const handleResend = async () => {
    if (cooldown > 0) return;
    setStatus('resending');
    setError('');
    setMessage('');

    try {
      await resendVerificationEmail();
      setCooldown(60);
      setStatus('idle');
      setMessage(
        'Verification email request accepted by Firebase. Please check your inbox and spam folder.'
      );
    } catch (err) {
      setStatus('idle');
      setError(err?.message || 'Unable to send verification email. Please try again.');
    }
  };

  const handleCheckStatus = async () => {
    setStatus('checking');
    setError('');
    setMessage('');

    try {
      const result = await refreshAndSyncEmailVerification();
      if (result?.email_verified) {
        setMessage('Email verified successfully! Redirecting…');
        setTimeout(() => {
          navigate(result.redirect_to || '/', { replace: true });
        }, 700);
      } else {
        setStatus('idle');
        setError(
          'Your email is not verified yet. Please click the verification link in your inbox and check again.'
        );
      }
    } catch (err) {
      setStatus('idle');
      setError(err?.message || 'Unable to check verification status. Please try again.');
    }
  };

  const handleSignOut = () => {
    logout();
    navigate(loginPath, { replace: true });
  };

  if (!isAuthenticated) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo">
            <span className="logo-mech">Mech</span>
            <span className="logo-mate">Mate</span>
          </div>
          <h2 className="auth-title">Email Verification Required</h2>
          <p className="auth-subtitle">
            Please sign in to your account to resend or check your email verification status.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Link to="/vehicle-owner/login" className="auth-btn" style={{ textDecoration: 'none' }}>
              Vehicle Owner Login
            </Link>
            <Link to="/provider/login" className="auth-back-link">
              Provider Login
            </Link>
            <Link to="/" className="auth-back-link" style={{ color: '#64748b' }}>
              &larr; Back to MechMate Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: '480px' }}>
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h1 className="auth-title">Verify Your Email Address</h1>
        <p className="auth-subtitle">
          A verification link is required for <strong>{user?.email}</strong> before accessing your MechMate account.
        </p>

        {error && (
          <div className="auth-error" role="alert" style={{ marginBottom: '14px' }}>
            {error}
          </div>
        )}

        {message && (
          <div className="auth-info-banner" role="status" style={{ marginBottom: '14px' }}>
            {message}
          </div>
        )}

        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '14px 16px',
            fontSize: '0.86rem',
            color: '#475569',
            lineHeight: 1.55,
            marginBottom: '18px',
            textAlign: 'left',
          }}
        >
          1. Open the verification email sent to <strong>{user?.email}</strong>.<br />
          2. Click the verification link inside the message.<br />
          3. Return here and select <strong>Check Verification Status</strong>.
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button
            type="button"
            className="auth-btn"
            onClick={handleCheckStatus}
            disabled={status !== 'idle'}
          >
            {status === 'checking' ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Checking Verification Status…
              </>
            ) : (
              'Check Verification Status'
            )}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={status !== 'idle' || cooldown > 0}
            style={{
              padding: '11px 16px',
              borderRadius: '10px',
              border: '1.5px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.9rem',
              fontWeight: 700,
              cursor: cooldown > 0 ? 'not-allowed' : 'pointer',
              opacity: cooldown > 0 ? 0.65 : 1,
            }}
          >
            {status === 'resending'
              ? 'Requesting Verification Email…'
              : cooldown > 0
                ? `Resend Available in ${cooldown}s`
                : 'Resend Verification Email'}
          </button>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px' }}>
            <Link to={loginPath} className="auth-back-link">
              Return to Login
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="auth-back-link"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
