import React, { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { applyActionCode } from 'firebase/auth';
import { auth } from '../../firebase';
import { useAuth, getFirebaseErrorMessage } from '../../context/AuthContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './Auth.css';

export default function AuthActionPage() {
  useDocumentTitle('MechMate | Account Action');
  const [searchParams] = useSearchParams();
  const { isAuthenticated, refreshAndSyncEmailVerification } = useAuth();

  const mode = searchParams.get('mode') || '';
  const oobCode = searchParams.get('oobCode') || '';

  const [status, setStatus] = useState(mode === 'verifyEmail' ? 'verifying' : 'idle');
  const [error, setError] = useState('');
  const [nextPath, setNextPath] = useState('/verify-email');

  useEffect(() => {
    if (mode !== 'verifyEmail') return;

    if (!oobCode) {
      setStatus('error');
      setError('Invalid or missing email verification code.');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        await applyActionCode(auth, oobCode);
        if (isAuthenticated && auth.currentUser) {
          const synced = await refreshAndSyncEmailVerification().catch(() => null);
          if (!cancelled && synced?.redirect_to) {
            setNextPath(synced.redirect_to);
          }
        }
        if (!cancelled) {
          setStatus('success');
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setError(getFirebaseErrorMessage(err));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode, oobCode, isAuthenticated, refreshAndSyncEmailVerification]);

  if (mode === 'resetPassword' && oobCode) {
    return <Navigate to={`/reset-password?oobCode=${encodeURIComponent(oobCode)}`} replace />;
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h1 className="auth-title">
          {status === 'verifying' && 'Verifying Your Email…'}
          {status === 'success' && 'Email Verified'}
          {status === 'error' && 'Verification Failed'}
          {status === 'idle' && 'Invalid Action Link'}
        </h1>

        {status === 'verifying' && (
          <p className="auth-subtitle">
            Please wait while we confirm your email verification link.
          </p>
        )}

        {status === 'success' && (
          <>
            <div className="auth-info-banner" style={{ marginBottom: '18px' }}>
              Your email address has been verified successfully.
            </div>
            <Link
              to={isAuthenticated ? nextPath : '/vehicle-owner/login'}
              className="auth-btn"
              style={{ textDecoration: 'none' }}
            >
              Continue to MechMate
            </Link>
          </>
        )}

        {(status === 'error' || status === 'idle') && (
          <>
            <div className="auth-error" role="alert" style={{ marginBottom: '18px' }}>
              {error || 'This verification link is invalid or unsupported.'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'center' }}>
              <Link to="/verify-email" className="auth-back-link">
                Go to Email Verification Page
              </Link>
              <Link to="/" className="auth-back-link" style={{ color: '#64748b' }}>
                &larr; Back to MechMate Home
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
