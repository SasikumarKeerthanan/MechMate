import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import PasswordInput from '../../components/auth/PasswordInput';
import { POSTAL_CODE_REGEX, SL_PHONE_REGEX } from '../../utils/vehicleOwnerValidation';
import '../auth/Auth.css';
import './VehicleOwnerPages.css';

const VALID_TABS = ['personal', 'security', 'preferences'];
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

export default function ProfileSettingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    VALID_TABS.includes(tabParam) ? tabParam : 'personal'
  );

  const { user, logout } = useAuth();
  const {
    defaultVehicle,
    profilePreview,
    preferences,
    updateProfilePreview,
    removeProfileAvatar,
    updatePreferences,
    resetPreferences,
  } = useVehicleOwner();

  const [toast, setToast] = useState('');
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && VALID_TABS.includes(t) && t !== activeTab) {
      setActiveTab(t);
    }
  }, [searchParams, activeTab]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  // --- Genuine Authenticated Identity ---
  const authName = user?.name || 'Vehicle Owner';
  const authEmail = user?.email || 'Not available';
  const authRole = user?.role || 'Vehicle Owner';
  const authStatus = user?.status || 'active';
  const isEmailVerified = Boolean(user?.email_verified);

  const displayName = profilePreview.name || authName;
  const displayInitial = displayName.charAt(0).toUpperCase();

  // --- Tab 1: Personal Information Form ---
  const [formValues, setFormValues] = useState({
    name: profilePreview.name || user?.name || '',
    phone: profilePreview.phone || user?.phone || '',
    city: profilePreview.city || user?.city || '',
    district: profilePreview.district || user?.district || '',
    address: profilePreview.address || user?.address || '',
    postal_code: profilePreview.postal_code || user?.postal_code || '',
  });
  const [profileErrors, setProfileErrors] = useState({});
  const [avatarError, setAvatarError] = useState('');
  const [profileDirty, setProfileDirty] = useState(false);

  useEffect(() => {
    setFormValues({
      name: profilePreview.name || user?.name || '',
      phone: profilePreview.phone || user?.phone || '',
      city: profilePreview.city || user?.city || '',
      district: profilePreview.district || user?.district || '',
      address: profilePreview.address || user?.address || '',
      postal_code: profilePreview.postal_code || user?.postal_code || '',
    });
    setProfileDirty(false);
    setProfileErrors({});
  }, [user, profilePreview]);

  const handleFieldChange = (field, value) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    setProfileDirty(true);
    setProfileErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setAvatarError('Unsupported image format. Please choose JPG, PNG, or WEBP.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('Profile image must be 2 MB or smaller.');
      return;
    }
    setAvatarError('');
    const objectUrl = URL.createObjectURL(file);
    updateProfilePreview({ avatar_url: objectUrl });
    showToast('Profile image preview updated for this session.');
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!formValues.name.trim() || formValues.name.trim().length < 2) {
      nextErrors.name = 'Full name is required (at least 2 characters).';
    }
    const cleanPhone = formValues.phone.trim().replace(/\s+/g, '');
    if (cleanPhone && !SL_PHONE_REGEX.test(cleanPhone)) {
      nextErrors.phone = 'Enter a valid Sri Lankan phone number (e.g. 0771234567 or +94771234567).';
    }
    if (formValues.postal_code.trim() && !POSTAL_CODE_REGEX.test(formValues.postal_code.trim())) {
      nextErrors.postal_code = 'Postal code must be 5 digits.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setProfileErrors(nextErrors);
      return;
    }

    updateProfilePreview({
      name: formValues.name.trim(),
      phone: cleanPhone,
      city: formValues.city.trim(),
      district: formValues.district.trim(),
      address: formValues.address.trim(),
      postal_code: formValues.postal_code.trim(),
    });
    setProfileDirty(false);
    showToast('Personal information preview updated (local demonstration state; Firestore persistence is Phase 06).');
  };

  const handleCancelProfile = () => {
    setFormValues({
      name: profilePreview.name || user?.name || '',
      phone: profilePreview.phone || user?.phone || '',
      city: profilePreview.city || user?.city || '',
      district: profilePreview.district || user?.district || '',
      address: profilePreview.address || user?.address || '',
      postal_code: profilePreview.postal_code || user?.postal_code || '',
    });
    setProfileErrors({});
    setProfileDirty(false);
  };

  // --- Tab 2: Security (Change Password Interface) ---
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwErrors, setPwErrors] = useState({});
  const [pwPendingNotice, setPwPendingNotice] = useState('');

  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    setPwPendingNotice('');
    const nextErrors = {};
    if (!currentPassword) {
      nextErrors.currentPassword = 'Current password is required.';
    }
    if (!newPassword || newPassword.length < 8) {
      nextErrors.newPassword = 'New password must be at least 8 characters long.';
    } else if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      nextErrors.newPassword = 'New password must include at least one letter and one number.';
    } else if (currentPassword && newPassword === currentPassword) {
      nextErrors.newPassword = 'New password must differ from your current password.';
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = 'Password confirmation does not match.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setPwErrors(nextErrors);
      return;
    }

    setPwErrors({});
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwPendingNotice(
      'Validation passed. Live password updates via Firebase Authentication reauthentication are pending Phase 06 security integration. Use Forgot Password below if you need to reset your password via email now.'
    );
  };

  // --- Tab 3: Preferences ---
  const [prefDraft, setPrefDraft] = useState(preferences);
  const [prefDirty, setPrefDirty] = useState(false);

  useEffect(() => {
    setPrefDraft(preferences);
    setPrefDirty(false);
  }, [preferences]);

  const togglePref = (key) => {
    setPrefDraft((prev) => ({ ...prev, [key]: !prev[key] }));
    setPrefDirty(true);
  };

  const handleSavePreferences = (e) => {
    e.preventDefault();
    updatePreferences(prefDraft);
    setPrefDirty(false);
    showToast('Notification & communication preferences saved in demonstration state.');
  };

  const handleResetPreferences = () => {
    resetPreferences();
    setPrefDirty(false);
    showToast('Preferences reset to defaults.');
  };

  const handleSecureLogout = () => {
    logout();
    navigate('/vehicle-owner/login', { replace: true });
  };

  return (
    <div className="vo-page">
      {toast && (
        <div
          style={{
            background: '#0f172a',
            color: '#ffffff',
            padding: '10px 16px',
            borderRadius: '10px',
            fontSize: '0.86rem',
            fontWeight: 600,
          }}
          role="status"
        >
          {toast}
        </div>
      )}

      {/* Profile Header */}
      <section className="vo-welcome-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: '#2563eb',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.5rem',
              fontWeight: 800,
              overflow: 'hidden',
              flexShrink: 0,
              border: '2px solid rgba(255,255,255,0.25)',
            }}
          >
            {profilePreview.avatar_url ? (
              <img
                src={profilePreview.avatar_url}
                alt={`${displayName} avatar preview`}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              displayInitial
            )}
          </div>
          <div>
            <h2 className="vo-welcome-title" style={{ marginBottom: '4px' }}>{displayName}</h2>
            <div style={{ fontSize: '0.88rem', color: '#cbd5e1', marginBottom: '8px' }}>
              {authEmail}
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <span className="vo-badge vo-badge--blue">{authRole}</span>
              <span className={isEmailVerified ? 'vo-badge vo-badge--green' : 'vo-badge vo-badge--amber'}>
                {isEmailVerified ? 'Email Verified' : 'Email Unverified'}
              </span>
              <span className="vo-badge vo-badge--slate">Status: {authStatus}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="vo-tabs" role="tablist" aria-label="Profile and Settings Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'personal'}
          className={`vo-tab-btn ${activeTab === 'personal' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('personal')}
        >
          Personal Information
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'security'}
          className={`vo-tab-btn ${activeTab === 'security' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('security')}
        >
          Security
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'preferences'}
          className={`vo-tab-btn ${activeTab === 'preferences' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('preferences')}
        >
          Preferences
        </button>
      </div>

      {/* ================= TAB 1: PERSONAL INFORMATION ================= */}
      {activeTab === 'personal' && (
        <div className="vo-page" style={{ gap: '16px' }}>
          <div className="vo-demo-banner" role="note">
            <span>
              <strong>Preview Notice:</strong> Your authenticated name, email, role, and verification
              status come from Firebase Authentication. Profile edits and image uploads below are
              temporary session previews until Phase 06 Firestore profile APIs are connected.
            </span>
            <span className="vo-badge vo-badge--blue">Frontend Preview</span>
          </div>

          {/* Profile Image Preview */}
          <div className="vo-card">
            <h3 style={{ margin: '0 0 8px', fontSize: '1rem', color: '#0f172a' }}>Profile Image</h3>
            <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: '#64748b' }}>
              Preview a local profile picture (JPG, PNG, or WEBP, max 2 MB). Images are not uploaded
              to external storage in Phase 05.5.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <label className="vo-btn vo-btn--secondary vo-btn--sm" style={{ cursor: 'pointer' }}>
                {profilePreview.avatar_url ? 'Replace Image' : 'Select Profile Image'}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={handleAvatarChange}
                  style={{ display: 'none' }}
                />
              </label>
              {profilePreview.avatar_url && (
                <button
                  type="button"
                  className="vo-btn vo-btn--danger vo-btn--sm"
                  onClick={() => {
                    removeProfileAvatar();
                    showToast('Profile image preview removed.');
                  }}
                >
                  Remove Image
                </button>
              )}
            </div>
            {avatarError && <span className="vo-error-text" style={{ marginTop: '8px', display: 'block' }}>{avatarError}</span>}
          </div>

          {/* Editable Personal Information Form */}
          <form onSubmit={handleSaveProfile} className="vo-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a' }}>Personal Details</h3>
              {profileDirty && <span className="vo-badge vo-badge--amber">Unsaved Preview Changes</span>}
            </div>

            <div className="vo-form-grid" style={{ gap: '12px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-name">Full Name *</label>
                <input
                  id="prof-name"
                  className="vo-input"
                  value={formValues.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                />
                {profileErrors.name && <span className="vo-error-text">{profileErrors.name}</span>}
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-email">Email Address (Read-only)</label>
                <input
                  id="prof-email"
                  className="vo-input"
                  value={authEmail}
                  disabled
                />
                <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  Email changes require a verified Firebase security workflow (pending integration).
                </span>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-phone">Phone Number</label>
                <input
                  id="prof-phone"
                  className="vo-input"
                  placeholder="0771234567 or +94771234567"
                  value={formValues.phone}
                  onChange={(e) => handleFieldChange('phone', e.target.value)}
                />
                {profileErrors.phone && <span className="vo-error-text">{profileErrors.phone}</span>}
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-city">City</label>
                <input
                  id="prof-city"
                  className="vo-input"
                  placeholder="e.g. Colombo"
                  value={formValues.city}
                  onChange={(e) => handleFieldChange('city', e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-district">District</label>
                <input
                  id="prof-district"
                  className="vo-input"
                  placeholder="e.g. Colombo"
                  value={formValues.district}
                  onChange={(e) => handleFieldChange('district', e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-postal">Postal Code</label>
                <input
                  id="prof-postal"
                  className="vo-input"
                  placeholder="e.g. 10100"
                  value={formValues.postal_code}
                  onChange={(e) => handleFieldChange('postal_code', e.target.value)}
                  maxLength={5}
                />
                {profileErrors.postal_code && <span className="vo-error-text">{profileErrors.postal_code}</span>}
              </div>
            </div>

            <div className="vo-field">
              <label className="vo-label" htmlFor="prof-address">Address</label>
              <input
                id="prof-address"
                className="vo-input"
                placeholder="Street address"
                value={formValues.address}
                onChange={(e) => handleFieldChange('address', e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="vo-btn vo-btn--secondary"
                onClick={handleCancelProfile}
                disabled={!profileDirty}
              >
                Cancel
              </button>
              <button type="submit" className="vo-btn vo-btn--primary">
                Save Preview Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= TAB 2: SECURITY ================= */}
      {activeTab === 'security' && (
        <div className="vo-page" style={{ gap: '16px' }}>
          {/* Account Security Overview */}
          <div className="vo-card">
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#0f172a' }}>Account Security Overview</h3>
            <div className="vo-vehicle-specs">
              <div>
                <span className="vo-spec-label">Registered Email</span>
                <span className="vo-spec-value">{authEmail}</span>
              </div>
              <div>
                <span className="vo-spec-label">Email Verification</span>
                <span className="vo-spec-value">
                  {isEmailVerified ? 'Verified' : 'Pending Verification'}
                </span>
              </div>
              <div>
                <span className="vo-spec-label">Account Status</span>
                <span className="vo-spec-value">{authStatus}</span>
              </div>
              <div>
                <span className="vo-spec-label">Role</span>
                <span className="vo-spec-value">{authRole}</span>
              </div>
            </div>

            {!isEmailVerified && (
              <div style={{ marginTop: '12px' }}>
                <Link to="/verify-email" className="vo-btn vo-btn--primary vo-btn--sm">
                  Complete Email Verification
                </Link>
              </div>
            )}
          </div>

          {/* Change Password Interface */}
          <form onSubmit={handlePasswordSubmit} className="vo-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a' }}>Change Password</h3>
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
              Password policy: minimum 8 characters, at least one letter, and at least one number.
            </p>

            {pwPendingNotice && (
              <div
                style={{
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1e40af',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '0.84rem',
                  lineHeight: 1.5,
                }}
                role="status"
              >
                {pwPendingNotice}
              </div>
            )}

            <div className="vo-form-grid" style={{ gap: '12px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="sec-current-pw">Current Password *</label>
                <PasswordInput
                  id="sec-current-pw"
                  name="currentPassword"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required={false}
                  autoComplete="current-password"
                />
                {pwErrors.currentPassword && <span className="vo-error-text">{pwErrors.currentPassword}</span>}
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="sec-new-pw">New Password *</label>
                <PasswordInput
                  id="sec-new-pw"
                  name="newPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required={false}
                  autoComplete="new-password"
                />
                {pwErrors.newPassword && <span className="vo-error-text">{pwErrors.newPassword}</span>}
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="sec-confirm-pw">Confirm New Password *</label>
                <PasswordInput
                  id="sec-confirm-pw"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required={false}
                  autoComplete="new-password"
                />
                {pwErrors.confirmPassword && <span className="vo-error-text">{pwErrors.confirmPassword}</span>}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '4px' }}>
              <Link to="/vehicle-owner/forgot-password" style={{ fontSize: '0.85rem', color: '#2563eb', fontWeight: 600 }}>
                Forgot Password? Request Firebase Reset Email →
              </Link>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary"
                  onClick={() => {
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmPassword('');
                    setPwErrors({});
                    setPwPendingNotice('');
                  }}
                >
                  Clear
                </button>
                <button type="submit" className="vo-btn vo-btn--primary">
                  Change Password
                </button>
              </div>
            </div>
          </form>

          {/* Session Logout */}
          <div className="vo-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '1rem', color: '#0f172a' }}>Sign Out</h3>
              <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
                End your authenticated session and return to the Vehicle Owner login portal.
              </p>
            </div>
            <button type="button" className="vo-btn vo-btn--danger" onClick={handleSecureLogout}>
              Logout
            </button>
          </div>
        </div>
      )}

      {/* ================= TAB 3: PREFERENCES ================= */}
      {activeTab === 'preferences' && (
        <form onSubmit={handleSavePreferences} className="vo-page" style={{ gap: '16px' }}>
          <div className="vo-demo-banner" role="note">
            <span>
              <strong>Notification &amp; Channel Previews:</strong> Preferences below are saved in
              isolated session state. Live notification delivery will be integrated in Phase 18.
              Essential account security notices cannot be disabled.
            </span>
            {prefDirty && <span className="vo-badge vo-badge--amber">Unsaved Changes</span>}
          </div>

          {/* Notification Preferences */}
          <div className="vo-card">
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#0f172a' }}>Notification Preferences</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {[
                { key: 'booking_updates', label: 'Service booking updates' },
                { key: 'emergency_updates', label: 'Emergency assistance updates' },
                { key: 'inquiry_replies', label: 'Provider inquiry replies' },
                { key: 'ticket_updates', label: 'Support ticket updates' },
                { key: 'review_updates', label: 'Review and rating updates' },
                { key: 'maintenance_reminders', label: 'Vehicle maintenance reminders' },
              ].map((item) => (
                <label
                  key={item.key}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    cursor: 'pointer',
                    fontSize: '0.88rem',
                    color: '#0f172a',
                  }}
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefDraft[item.key])}
                    onChange={() => togglePref(item.key)}
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Communication Channels */}
          <div className="vo-card">
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#0f172a' }}>Communication Channels (Preview)</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  cursor: 'pointer',
                  fontSize: '0.88rem',
                  color: '#0f172a',
                }}
              >
                <span>In-app notifications</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefDraft.in_app_notifications)}
                  onChange={() => togglePref('in_app_notifications')}
                />
              </label>
              <label
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  cursor: 'pointer',
                  fontSize: '0.88rem',
                  color: '#0f172a',
                }}
              >
                <span>Optional email updates (pending Phase 18 email delivery)</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefDraft.email_updates)}
                  onChange={() => togglePref('email_updates')}
                />
              </label>
            </div>
          </div>

          {/* Default Vehicle & Legal Links */}
          <div className="vo-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '1rem', color: '#0f172a' }}>Default Vehicle</h3>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
                  {defaultVehicle
                    ? `${defaultVehicle.brand} ${defaultVehicle.model} (${defaultVehicle.year})`
                    : 'No default vehicle selected.'}
                </p>
              </div>
              <Link to="/vehicle-owner/my-vehicles" className="vo-btn vo-btn--secondary vo-btn--sm">
                Manage in My Vehicles
              </Link>
            </div>

            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: '0.96rem', color: '#0f172a' }}>Privacy &amp; Legal Information</h3>
              <p style={{ margin: '0 0 8px', fontSize: '0.82rem', color: '#64748b' }}>
                Legal documents are currently placeholders pending finalisation.
              </p>
              <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '0.85rem' }}>
                <Link to="/privacy-policy" style={{ color: '#2563eb', fontWeight: 600 }}>
                  Privacy Policy
                </Link>
                <Link to="/terms-and-conditions" style={{ color: '#2563eb', fontWeight: 600 }}>
                  Terms and Conditions
                </Link>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="vo-btn vo-btn--secondary"
              onClick={handleResetPreferences}
            >
              Reset to Defaults
            </button>
            <button type="submit" className="vo-btn vo-btn--primary">
              Save Preferences
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
