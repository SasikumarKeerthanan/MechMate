import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import PasswordInput from '../../components/auth/PasswordInput';
import { SL_PHONE_REGEX } from '../../utils/vehicleOwnerValidation';
import './Auth.css';

export default function VehicleOwnerRegisterPage() {
  useDocumentTitle('MechMate | Vehicle Owner Registration');
  const { registerVehicleOwner } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    city: '',
    password: '',
    passwordConfirmation: '',
    acceptedTerms: false,
  });
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const handleChange = (e) => {
    const { name, type, value, checked } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    if (error) {
      setError('');
      setStatus('idle');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanPhone = form.phone.replace(/[\s\-()]+/g, '');

    if (!form.name.trim() || !form.email.trim() || !cleanPhone || !form.city.trim()) {
      setStatus('error');
      setError('Please fill in all required fields.');
      return;
    }
    if (!SL_PHONE_REGEX.test(cleanPhone)) {
      setStatus('error');
      setError('Please enter a valid Sri Lankan phone number (e.g. 0771234567 or +94771234567).');
      return;
    }
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      setStatus('error');
      setError('Password must be at least 8 characters and include both letters and numbers.');
      return;
    }
    if (form.password !== form.passwordConfirmation) {
      setStatus('error');
      setError('Passwords do not match.');
      return;
    }
    if (!form.acceptedTerms) {
      setStatus('error');
      setError('Please acknowledge the Terms and Conditions and Privacy Policy notice.');
      return;
    }

    setStatus('loading');
    setError('');
    try {
      await registerVehicleOwner({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: cleanPhone,
        city: form.city.trim(),
        password: form.password,
        accepted_terms: form.acceptedTerms,
      });
      navigate('/verify-email', { replace: true });
    } catch (err) {
      setStatus('error');
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Registration failed. Please try again.'
      );
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: '480px' }}>
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>
        <h2 className="auth-title">Vehicle Owner Registration</h2>
        <p className="auth-subtitle">
          Create your MechMate account to manage your vehicle care.
        </p>

        <form onSubmit={handleSubmit} className="auth-form" id="vehicle-owner-register-form">
          {status === 'error' && error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="vo-name">Full Name</label>
            <input
              id="vo-name"
              type="text"
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="Kasun Perera"
              required
              autoFocus
            />
          </div>

          <div className="form-group">
            <label htmlFor="vo-email">Email Address</label>
            <input
              id="vo-email"
              type="email"
              name="email"
              value={form.email}
              onChange={handleChange}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label htmlFor="vo-phone">Sri Lankan Phone Number</label>
            <input
              id="vo-phone"
              type="tel"
              name="phone"
              value={form.phone}
              onChange={handleChange}
              placeholder="0771234567 or +94771234567"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="vo-city">City / District</label>
            <input
              id="vo-city"
              type="text"
              name="city"
              value={form.city}
              onChange={handleChange}
              placeholder="Colombo"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="vo-password">Password</label>
            <PasswordInput
              id="vo-password"
              name="password"
              value={form.password}
              onChange={handleChange}
              placeholder="8+ chars, letters & numbers"
              autoComplete="new-password"
            />
          </div>

          <div className="form-group">
            <label htmlFor="vo-password-confirm">Confirm Password</label>
            <PasswordInput
              id="vo-password-confirm"
              name="passwordConfirmation"
              value={form.passwordConfirmation}
              onChange={handleChange}
              placeholder="Re-enter password"
              autoComplete="new-password"
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              fontSize: '0.8rem',
              color: '#475569',
              textAlign: 'left',
              lineHeight: 1.45,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              name="acceptedTerms"
              checked={form.acceptedTerms}
              onChange={handleChange}
              style={{ marginTop: '3px', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <span>
              I acknowledge the{' '}
              <Link to="/terms-and-conditions" className="auth-back-link" style={{ marginTop: 0 }}>
                Terms and Conditions
              </Link>{' '}
              and{' '}
              <Link to="/privacy-policy" className="auth-back-link" style={{ marginTop: 0 }}>
                Privacy Policy
              </Link>{' '}
              (development placeholders; final legal terms will be published prior to launch).
            </span>
          </label>

          <button
            type="submit"
            className="auth-btn"
            disabled={status === 'loading'}
          >
            {status === 'loading' ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Creating Account…
              </>
            ) : (
              'Create Vehicle Owner Account'
            )}
          </button>

          <div style={{ textAlign: 'center', marginTop: '6px' }}>
            <Link to="/vehicle-owner/login" className="auth-back-link">
              Already have an account? Sign In
            </Link>
          </div>

          <div style={{ textAlign: 'center' }}>
            <Link to="/" className="auth-back-link" style={{ color: '#64748b' }}>
              &larr; Back to MechMate Home
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
