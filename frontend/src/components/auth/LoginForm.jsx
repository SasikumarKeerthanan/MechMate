import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import PasswordInput from './PasswordInput';
import '../../pages/auth/Auth.css';

export default function LoginForm({
  docTitle = 'MechMate | Sign In',
  title = 'Sign In',
  subtitle = 'Sign in to your MechMate account.',
  emailPlaceholder = 'you@mechmate.lk',
  forgotPasswordPath = '/forgot-password',
  registerPath = null,
  registerLabel = null,
  showBackToHome = true,
  formId = 'login-form',
  onAuthenticate,
}) {
  useDocumentTitle(docTitle);

  const [form, setForm] = useState({ email: '', password: '' });
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    if (error) {
      setError('');
      setStatus('idle');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.email.trim() || !form.password) {
      setStatus('error');
      setError('Please enter both your email address and password.');
      return;
    }

    setStatus('loading');
    setError('');
    try {
      await onAuthenticate(form);
    } catch (err) {
      setStatus('error');
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Invalid credentials. Please try again.'
      );
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>
        <h2 className="auth-title">{title}</h2>
        <p className="auth-subtitle">{subtitle}</p>

        <form onSubmit={handleSubmit} className="auth-form" id={formId}>
          {status === 'error' && error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="login-email">Email Address</label>
            <input
              id="login-email"
              type="email"
              name="email"
              value={form.email}
              onChange={handleChange}
              placeholder={emailPlaceholder}
              required
              autoFocus
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label htmlFor="login-password">Password</label>
            <PasswordInput
              id="login-password"
              name="password"
              value={form.password}
              onChange={handleChange}
              placeholder="••••••••"
              required
              autoComplete="current-password"
            />
          </div>

          {forgotPasswordPath && (
            <div className="auth-form-footer">
              <Link to={forgotPasswordPath} className="auth-forgot-link">
                Forgot password?
              </Link>
            </div>
          )}

          <button
            id="login-submit-btn"
            type="submit"
            className="auth-btn"
            disabled={status === 'loading'}
          >
            {status === 'loading' ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              'Sign In'
            )}
          </button>

          {registerPath && registerLabel && (
            <div style={{ textAlign: 'center', marginTop: '6px' }}>
              <Link to={registerPath} className="auth-back-link">
                {registerLabel}
              </Link>
            </div>
          )}

          {showBackToHome && (
            <div style={{ textAlign: 'center', marginTop: '4px' }}>
              <Link to="/" className="auth-back-link" style={{ color: '#64748b' }}>
                &larr; Back to MechMate Home
              </Link>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
