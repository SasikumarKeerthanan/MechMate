import React, { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import PasswordInput from '../../components/auth/PasswordInput';
import './Auth.css';

const SL_PHONE_REGEX = /^(?:\+94|0)[1-9][0-9]{8}$/;

const ROLE_CONFIGS = {
  shop: {
    title: 'Spare Part Shop Registration',
    subtitle: 'Register your spare parts business on MechMate.',
    businessLabel: 'Shop Name',
    businessPlaceholder: 'Kandy Auto Spares',
    showBusinessFields: true,
  },
  garage: {
    title: 'Service Centre / Garage Registration',
    subtitle: 'Register your service centre or garage on MechMate.',
    businessLabel: 'Service Centre / Garage Name',
    businessPlaceholder: 'SpeedServe Auto Care',
    showBusinessFields: true,
  },
  mechanic: {
    title: 'Mechanic Registration',
    subtitle: 'Register as an independent or mobile mechanic on MechMate.',
    businessLabel: 'Workshop / Trading Name (Optional)',
    businessPlaceholder: 'Kamal Mobile Auto Repair',
    showBusinessFields: false,
  },
};

export default function ProviderRegisterPage() {
  const { roleType } = useParams();
  const config = ROLE_CONFIGS[roleType];

  useDocumentTitle(config ? `MechMate | ${config.title}` : 'MechMate | Provider Registration');
  const { registerProvider } = useAuth();

  const [form, setForm] = useState({
    owner_name: '',
    business_name: '',
    email: '',
    phone: '',
    city: '',
    address: '',
    password: '',
    passwordConfirmation: '',
    acceptedTerms: false,
  });
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  if (!config) {
    return <Navigate to="/provider/register" replace />;
  }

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

    if (
      !form.owner_name.trim() ||
      (config.showBusinessFields && !form.business_name.trim()) ||
      !form.email.trim() ||
      !cleanPhone ||
      !form.city.trim() ||
      !form.address.trim()
    ) {
      setStatus('error');
      setError('Please complete all required fields.');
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
      const payload = {
        provider_type: roleType,
        owner_name: form.owner_name.trim(),
        business_name: form.business_name.trim() || form.owner_name.trim(),
        email: form.email.trim(),
        phone: cleanPhone,
        city: form.city.trim(),
        address: form.address.trim(),
        password: form.password,
        accepted_terms: form.acceptedTerms,
      };
      const result = await registerProvider(payload);
      setStatus('success');
      setSuccessMessage(
        result?.message ||
          'Provider registration submitted successfully. Your account is pending administrator approval.'
      );
    } catch (err) {
      setStatus('error');
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Provider registration failed. Please try again.'
      );
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: '520px' }}>
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>
        <h2 className="auth-title">{config.title}</h2>
        <p className="auth-subtitle">{config.subtitle}</p>

        {status === 'success' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="auth-info-banner" role="status">
              <span>{successMessage}</span>
            </div>
            <Link to="/provider/login" className="auth-btn" style={{ textDecoration: 'none' }}>
              Go to Provider Login
            </Link>
            <Link to="/" className="auth-back-link" style={{ color: '#64748b' }}>
              &larr; Back to MechMate Home
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form" id={`provider-register-${roleType}`}>
            {status === 'error' && error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="pr-owner-name">Owner / Full Name</label>
              <input
                id="pr-owner-name"
                type="text"
                name="owner_name"
                value={form.owner_name}
                onChange={handleChange}
                placeholder="Enter full name"
                required
                autoFocus
              />
            </div>

            <div className="form-group">
              <label htmlFor="pr-business-name">{config.businessLabel}</label>
              <input
                id="pr-business-name"
                type="text"
                name="business_name"
                value={form.business_name}
                onChange={handleChange}
                placeholder={config.businessPlaceholder}
                required={config.showBusinessFields}
              />
            </div>

            <div className="form-group">
              <label htmlFor="pr-email">Email Address</label>
              <input
                id="pr-email"
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                placeholder="business@example.com"
                required
                autoComplete="email"
              />
            </div>

            <div className="form-group">
              <label htmlFor="pr-phone">Sri Lankan Phone Number</label>
              <input
                id="pr-phone"
                type="tel"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                placeholder="0771234567 or +94771234567"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="pr-city">City / District</label>
              <input
                id="pr-city"
                type="text"
                name="city"
                value={form.city}
                onChange={handleChange}
                placeholder="Kandy"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="pr-address">Business / Service Address</label>
              <input
                id="pr-address"
                type="text"
                name="address"
                value={form.address}
                onChange={handleChange}
                placeholder="Street address"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="pr-password">Password</label>
              <PasswordInput
                id="pr-password"
                name="password"
                value={form.password}
                onChange={handleChange}
                placeholder="8+ chars, letters & numbers"
                autoComplete="new-password"
              />
            </div>

            <div className="form-group">
              <label htmlFor="pr-password-confirm">Confirm Password</label>
              <PasswordInput
                id="pr-password-confirm"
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
                  Submitting Registration…
                </>
              ) : (
                'Submit Provider Registration'
              )}
            </button>

            <div style={{ textAlign: 'center', marginTop: '6px' }}>
              <Link to="/provider/register" className="auth-back-link">
                &larr; Choose a different provider category
              </Link>
            </div>
            <div style={{ textAlign: 'center' }}>
              <Link to="/provider/login" className="auth-back-link" style={{ color: '#64748b' }}>
                Already registered? Provider Login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
