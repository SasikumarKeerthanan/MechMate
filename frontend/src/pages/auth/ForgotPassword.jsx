import React, { useState, useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../../firebase';
import { getFirebaseErrorMessage } from '../../context/AuthContext';
import './Auth.css';

const GENERIC_SUCCESS_MESSAGE =
  'If an account exists for that email address, a password reset link has been requested via Firebase Authentication. Please check your inbox and spam folder.';

export default function ForgotPassword() {
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const portalParam = searchParams.get('portal');
  const backToLoginPath =
    location.pathname.startsWith('/vehicle-owner') || portalParam === 'vehicle-owner'
      ? '/vehicle-owner/login'
      : location.pathname.startsWith('/provider') || portalParam === 'provider'
        ? '/provider/login'
        : '/admin/login';

  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | submitted | error
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  useEffect(() => {
    document.title = 'MechMate | Forgot Password';
  }, []);

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setStatus('error');
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setStatus('loading');
    setErrorMessage('');
    setInfoMessage('');

    try {
      await sendPasswordResetEmail(auth, trimmed, {
        url: `${window.location.origin}/auth/action`,
      });
      setStatus('submitted');
      setInfoMessage(GENERIC_SUCCESS_MESSAGE);
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        // Generic response avoids revealing whether a specific account exists
        setStatus('submitted');
        setInfoMessage(GENERIC_SUCCESS_MESSAGE);
        return;
      }
      setStatus('error');
      setErrorMessage(getFirebaseErrorMessage(err));
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h2 className="auth-title">Reset Password</h2>
        <p className="auth-subtitle">
          Enter your MechMate account email address to receive a password reset link.
        </p>

        {errorMessage && (
          <div className="auth-error" role="alert" style={{ marginBottom: '14px' }}>
            <span>{errorMessage}</span>
          </div>
        )}

        {infoMessage && (
          <div className="auth-info-banner" role="status" style={{ marginBottom: '14px' }}>
            <span>{infoMessage}</span>
          </div>
        )}

        <form onSubmit={handleEmailSubmit} className="auth-form" id="forgot-password-form">
          <div className="form-group">
            <label htmlFor="fp-email">Account Email Address</label>
            <input
              id="fp-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. you@example.com"
              required
              autoFocus
              autoComplete="email"
            />
          </div>

          <button
            id="fp-submit-btn"
            type="submit"
            className="auth-btn"
            disabled={status === 'loading'}
          >
            {status === 'loading' ? (
              <>
                <div className="spinner" />
                <span>Requesting Reset Link…</span>
              </>
            ) : (
              'Send Password Reset Email'
            )}
          </button>

          <Link to={backToLoginPath} className="auth-back-link">
            &larr; Back to Login
          </Link>
        </form>
      </div>
    </div>
  );
}
