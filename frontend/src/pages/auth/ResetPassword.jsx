import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { verifyPasswordResetCode, confirmPasswordReset } from 'firebase/auth';
import { auth } from '../../firebase';
import { getFirebaseErrorMessage } from '../../context/AuthContext';
import PasswordInput from '../../components/auth/PasswordInput';
import './Auth.css';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const portalParam = searchParams.get('portal');
  const backToLoginPath =
    portalParam === 'vehicle-owner'
      ? '/vehicle-owner/login'
      : portalParam === 'provider'
        ? '/provider/login'
        : '/admin/login';
  const forgotPath =
    portalParam === 'vehicle-owner'
      ? '/vehicle-owner/forgot-password'
      : portalParam === 'provider'
        ? '/provider/forgot-password'
        : '/forgot-password';

  const oobCode = searchParams.get('oobCode') || searchParams.get('code') || '';

  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [codeStatus, setCodeStatus] = useState(oobCode ? 'checking' : 'invalid'); // checking | valid | invalid
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');

  const [status, setStatus] = useState('idle'); // idle | loading | success | error
  const [errorMessage, setErrorMessage] = useState('');
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  useEffect(() => {
    document.title = 'MechMate | Reset Password';
  }, []);

  useEffect(() => {
    if (!oobCode) {
      setCodeStatus('invalid');
      setErrorMessage('Invalid or missing password reset link. Please request a new reset email.');
      return;
    }

    let cancelled = false;
    setCodeStatus('checking');
    verifyPasswordResetCode(auth, oobCode)
      .then((email) => {
        if (!cancelled) {
          setVerifiedEmail(email);
          setCodeStatus('valid');
          setErrorMessage('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCodeStatus('invalid');
          setErrorMessage(getFirebaseErrorMessage(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [oobCode]);

  const getPasswordStrength = (pwd) => {
    const checks = {
      length: pwd.length >= 8,
      number: /\d/.test(pwd),
      letter: /[A-Za-z]/.test(pwd),
      special: /[!@#$%^&*(),.?":{}|<>]/.test(pwd),
    };
    const passedCount = Object.values(checks).filter(Boolean).length;
    let label = 'Weak';
    let levelClass = 'weak';

    if (passedCount === 4) {
      label = 'Strong';
      levelClass = 'strong';
    } else if (passedCount === 3) {
      label = 'Good';
      levelClass = 'good';
    } else if (passedCount === 2) {
      label = 'Fair';
      levelClass = 'fair';
    }

    return { checks, passedCount, label, levelClass };
  };

  const strength = getPasswordStrength(password);
  const policyMet =
    password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!policyMet) {
      setStatus('error');
      setErrorMessage('Password must be at least 8 characters and include both letters and numbers.');
      return;
    }

    if (password !== passwordConfirmation) {
      setStatus('error');
      setErrorMessage('Passwords do not match.');
      return;
    }

    setStatus('loading');

    try {
      await confirmPasswordReset(auth, oobCode, password);
      setStatus('success');
      setShowSuccessModal(true);
    } catch (err) {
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
          {codeStatus === 'checking' && 'Validating your password reset link…'}
          {codeStatus === 'valid' &&
            `Choose a new password for ${verifiedEmail || 'your account'}.`}
          {codeStatus === 'invalid' &&
            'Your password reset link is invalid or has expired.'}
        </p>

        {errorMessage && (
          <div className="auth-error" role="alert" style={{ marginBottom: '14px' }}>
            <div style={{ flex: 1 }}>
              <div>{errorMessage}</div>
              {codeStatus === 'invalid' && (
                <div style={{ marginTop: '6px' }}>
                  <Link
                    to={forgotPath}
                    style={{
                      color: '#b91c1c',
                      fontWeight: '700',
                      textDecoration: 'underline',
                      fontSize: '0.8rem',
                    }}
                  >
                    Request a new password reset link &rarr;
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        {codeStatus === 'valid' && (
          <form onSubmit={handleSubmit} className="auth-form" id="reset-password-form">
            <div className="form-group">
              <label htmlFor="rp-password">New Password</label>
              <PasswordInput
                id="rp-password"
                name="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ chars, letters & numbers"
                autoComplete="new-password"
              />
            </div>

            {password && (
              <div className="strength-meter">
                <div className="strength-info">
                  <span style={{ color: '#64748b' }}>Strength:</span>
                  <span className={`strength-text ${strength.levelClass}`}>
                    {strength.label}
                  </span>
                </div>
                <div className="strength-bar-track">
                  <div className={`strength-bar-seg ${strength.passedCount >= 1 ? strength.levelClass : ''}`} />
                  <div className={`strength-bar-seg ${strength.passedCount >= 2 ? strength.levelClass : ''}`} />
                  <div className={`strength-bar-seg ${strength.passedCount >= 3 ? strength.levelClass : ''}`} />
                  <div className={`strength-bar-seg ${strength.passedCount >= 4 ? strength.levelClass : ''}`} />
                </div>
                <div className="strength-criteria">
                  <div className={`crit-item ${strength.checks.length ? 'met' : ''}`}>
                    <span className="crit-icon">{strength.checks.length ? '✓' : '•'}</span>
                    <span>8+ characters</span>
                  </div>
                  <div className={`crit-item ${strength.checks.number ? 'met' : ''}`}>
                    <span className="crit-icon">{strength.checks.number ? '✓' : '•'}</span>
                    <span>At least 1 number</span>
                  </div>
                  <div className={`crit-item ${strength.checks.letter ? 'met' : ''}`}>
                    <span className="crit-icon">{strength.checks.letter ? '✓' : '•'}</span>
                    <span>At least 1 letter</span>
                  </div>
                  <div className={`crit-item ${strength.checks.special ? 'met' : ''}`}>
                    <span className="crit-icon">{strength.checks.special ? '✓' : '•'}</span>
                    <span>Special character</span>
                  </div>
                </div>
              </div>
            )}

            <div className="form-group">
              <label htmlFor="rp-confirm">Confirm New Password</label>
              <PasswordInput
                id="rp-confirm"
                name="passwordConfirmation"
                value={passwordConfirmation}
                onChange={(e) => setPasswordConfirmation(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
              />
              {passwordConfirmation && (
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    color: password === passwordConfirmation ? '#10b981' : '#ef4444',
                    marginTop: '2px',
                  }}
                >
                  {password === passwordConfirmation ? '✓ Passwords match' : '✕ Passwords do not match'}
                </span>
              )}
            </div>

            <button
              id="rp-submit-btn"
              type="submit"
              className="auth-btn"
              disabled={status === 'loading' || !policyMet || password !== passwordConfirmation}
            >
              {status === 'loading' ? (
                <>
                  <div className="spinner" />
                  <span>Resetting Password…</span>
                </>
              ) : (
                'Reset Password'
              )}
            </button>
          </form>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '14px' }}>
          <Link to={forgotPath} className="auth-back-link">
            &larr; Request New Link
          </Link>
          <Link to={backToLoginPath} className="auth-back-link">
            Back to Login
          </Link>
        </div>
      </div>

      {showSuccessModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-content">
            <div className="modal-icon-circle">✓</div>
            <h3 className="modal-title">Password Reset Successful!</h3>
            <p className="modal-body">
              Your password has been updated in Firebase Authentication. You can now sign in with your new credentials.
            </p>
            <button
              type="button"
              className="modal-btn"
              onClick={() => navigate(backToLoginPath)}
            >
              Go to Login
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
