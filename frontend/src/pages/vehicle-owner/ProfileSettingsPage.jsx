import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import { vehicleOwnerApi } from '../../api/services';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../../services/vehicleOwnerDemoData';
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

  const { user, changePassword, syncDisplayProfile, logout } = useAuth();
  const {
    defaultVehicle,
    avatarUrl,
    setAvatarFromBlob,
    clearAvatarUrl,
    loadAuthenticatedAvatar,
  } = useVehicleOwner();

  const sessionId = user?.id || user?.firebase_uid || 'guest';
  const activeSessionRef = useRef(sessionId);
  activeSessionRef.current = sessionId;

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

  // --- Tab 1: Personal Information State ---
  const [savedProfile, setSavedProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState('');

  const [formValues, setFormValues] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    city: user?.city || '',
    district: user?.district || '',
    address: user?.address || '',
    postal_code: user?.postal_code || '',
  });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileDirty, setProfileDirty] = useState(false);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  const applyProfileToForm = useCallback((prof) => {
    setFormValues({
      name: prof?.name || '',
      phone: prof?.phone || '',
      city: prof?.city || '',
      district: prof?.district || '',
      address: prof?.address || '',
      postal_code: prof?.postal_code || '',
    });
    setProfileDirty(false);
    setProfileErrors({});
  }, []);

  const fetchProfile = useCallback(async () => {
    const capturedSession = activeSessionRef.current;
    setProfileLoading(true);
    setProfileLoadError('');
    try {
      const { data } = await vehicleOwnerApi.getProfile();
      if (activeSessionRef.current !== capturedSession) return;
      if (data?.profile) {
        setSavedProfile(data.profile);
        applyProfileToForm(data.profile);
        syncDisplayProfile(data.profile);
        loadAuthenticatedAvatar(Boolean(data.profile.has_avatar));
      }
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      setProfileLoadError(
        err?.response?.data?.message || 'Unable to load your profile from the server.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setProfileLoading(false);
      }
    }
  }, [applyProfileToForm, syncDisplayProfile, loadAuthenticatedAvatar]);

  // --- Tab 3: Preferences State ---
  const [savedPrefs, setSavedPrefs] = useState(DEFAULT_NOTIFICATION_PREFERENCES);
  const [prefDraft, setPrefDraft] = useState(DEFAULT_NOTIFICATION_PREFERENCES);
  const [prefsLoading, setPrefsLoading] = useState(true);
  const [prefsLoadError, setPrefsLoadError] = useState('');
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsSaveError, setPrefsSaveError] = useState('');
  const [prefDirty, setPrefDirty] = useState(false);

  const fetchPreferences = useCallback(async () => {
    const capturedSession = activeSessionRef.current;
    setPrefsLoading(true);
    setPrefsLoadError('');
    try {
      const { data } = await vehicleOwnerApi.getPreferences();
      if (activeSessionRef.current !== capturedSession) return;
      if (data?.preferences) {
        setSavedPrefs(data.preferences);
        setPrefDraft(data.preferences);
        setPrefDirty(false);
      }
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      setPrefsLoadError(
        err?.response?.data?.message || 'Unable to load saved preferences from the server.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setPrefsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchProfile();
    fetchPreferences();
  }, [sessionId, fetchProfile, fetchPreferences]);

  const handleFieldChange = (field, value) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    setProfileDirty(true);
    setProfileSaveError('');
    setProfileErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileSaveError('');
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

    const capturedSession = activeSessionRef.current;
    setProfileSaving(true);
    try {
      const payload = {
        name: formValues.name.trim(),
        phone: cleanPhone || null,
        city: formValues.city.trim() || null,
        district: formValues.district.trim() || null,
        address: formValues.address.trim() || null,
        postal_code: formValues.postal_code.trim() || null,
      };
      const { data } = await vehicleOwnerApi.updateProfile(payload);
      if (activeSessionRef.current !== capturedSession) return;
      if (data?.profile) {
        setSavedProfile(data.profile);
        applyProfileToForm(data.profile);
        syncDisplayProfile(data.profile);
        showToast('Personal information saved.');
      }
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      const serverErrors = err?.response?.data?.errors;
      if (serverErrors && typeof serverErrors === 'object') {
        const mapped = {};
        Object.entries(serverErrors).forEach(([k, v]) => {
          mapped[k] = Array.isArray(v) ? v[0] : String(v);
        });
        setProfileErrors(mapped);
      }
      setProfileSaveError(
        err?.response?.data?.message || 'Unable to save profile changes. Please try again.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setProfileSaving(false);
      }
    }
  };

  const handleCancelProfile = () => {
    if (savedProfile) {
      applyProfileToForm(savedProfile);
    } else {
      setProfileErrors({});
      setProfileDirty(false);
    }
    setProfileSaveError('');
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setAvatarError('Unsupported image format. Please choose JPG, PNG, or WEBP.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('Profile image must be 2 MB or smaller.');
      return;
    }

    const capturedSession = activeSessionRef.current;
    setAvatarError('');
    setAvatarBusy(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const { data } = await vehicleOwnerApi.uploadAvatar(formData);
      if (activeSessionRef.current !== capturedSession) return;
      if (data?.profile) {
        setSavedProfile(data.profile);
      }
      setAvatarFromBlob(file);
      showToast('Profile image uploaded securely.');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      setAvatarError(
        err?.response?.data?.message || 'Failed to upload profile image. Please try again.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setAvatarBusy(false);
      }
    }
  };

  const handleRemoveAvatar = async () => {
    const capturedSession = activeSessionRef.current;
    setAvatarError('');
    setAvatarBusy(true);
    try {
      const { data } = await vehicleOwnerApi.removeAvatar();
      if (activeSessionRef.current !== capturedSession) return;
      if (data?.profile) {
        setSavedProfile(data.profile);
      }
      clearAvatarUrl();
      showToast('Profile image removed.');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      setAvatarError(
        err?.response?.data?.message || 'Failed to remove profile image.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setAvatarBusy(false);
      }
    }
  };

  // --- Tab 2: Security (Genuine Firebase Change Password) ---
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwErrors, setPwErrors] = useState({});
  const [pwStatus, setPwStatus] = useState({ state: 'idle', message: '' });

  useEffect(() => {
    return () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    };
  }, []);

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (pwStatus.state === 'loading') return;
    setPwStatus({ state: 'idle', message: '' });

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
    setPwStatus({ state: 'loading', message: '' });
    try {
      const result = await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwStatus({
        state: 'success',
        message:
          result?.warning ||
          'Your password has been updated via Firebase Authentication.',
      });
    } catch (err) {
      setPwStatus({
        state: 'error',
        message: err?.message || 'Unable to update password. Please verify your current password.',
      });
    }
  };

  const togglePref = (key) => {
    setPrefDraft((prev) => ({ ...prev, [key]: !prev[key] }));
    setPrefDirty(true);
    setPrefsSaveError('');
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    const capturedSession = activeSessionRef.current;
    setPrefsSaving(true);
    setPrefsSaveError('');
    try {
      const { data } = await vehicleOwnerApi.updatePreferences(prefDraft);
      if (activeSessionRef.current !== capturedSession) return;
      if (data?.preferences) {
        setSavedPrefs(data.preferences);
        setPrefDraft(data.preferences);
        setPrefDirty(false);
        showToast('Notification and communication preferences saved.');
      }
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      setPrefsSaveError(
        err?.response?.data?.message || 'Unable to save preferences. Please try again.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setPrefsSaving(false);
      }
    }
  };

  const handleResetPreferences = async () => {
    const capturedSession = activeSessionRef.current;
    setPrefsSaving(true);
    setPrefsSaveError('');
    try {
      const { data } = await vehicleOwnerApi.updatePreferences(DEFAULT_NOTIFICATION_PREFERENCES);
      if (activeSessionRef.current !== capturedSession) return;
      if (data?.preferences) {
        setSavedPrefs(data.preferences);
        setPrefDraft(data.preferences);
        setPrefDirty(false);
        showToast('Preferences reset to defaults and saved.');
      }
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      setPrefsSaveError(
        err?.response?.data?.message || 'Unable to reset preferences. Please try again.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setPrefsSaving(false);
      }
    }
  };

  const handleSecureLogout = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    clearAvatarUrl();
    logout();
    navigate('/vehicle-owner/login', { replace: true });
  };

  const displayName = savedProfile?.name || authName;
  const displayInitial = displayName.charAt(0).toUpperCase();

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
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={`${displayName} avatar`}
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
        <div className="vo-page" style={{ gap: '16px', margin: 0, maxWidth: 'none' }}>
          {profileLoadError && (
            <div className="vo-card" style={{ borderColor: '#fecaca', background: '#fef2f2', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span className="vo-error-text">{profileLoadError}</span>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={fetchProfile}>
                Retry
              </button>
            </div>
          )}

          {/* Profile Image Management */}
          <div className="vo-card vo-card--padded">
            <h3 style={{ margin: '0 0 8px', fontSize: '1rem', color: '#0f172a' }}>Profile Image</h3>
            <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: '#64748b' }}>
              Upload a JPG, PNG, or WEBP image (max 2 MB). Stored in private authenticated server storage.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <label className="vo-btn vo-btn--secondary vo-btn--sm" style={{ cursor: avatarBusy ? 'not-allowed' : 'pointer' }}>
                {avatarBusy ? 'Uploading...' : savedProfile?.has_avatar || avatarUrl ? 'Replace Image' : 'Select Profile Image'}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={handleAvatarChange}
                  disabled={avatarBusy}
                  style={{ display: 'none' }}
                />
              </label>
              {(savedProfile?.has_avatar || avatarUrl) && (
                <button
                  type="button"
                  className="vo-btn vo-btn--danger vo-btn--sm"
                  onClick={handleRemoveAvatar}
                  disabled={avatarBusy}
                >
                  Remove Image
                </button>
              )}
            </div>
            {avatarError && <span className="vo-error-text" style={{ marginTop: '8px', display: 'block' }}>{avatarError}</span>}
          </div>

          {/* Editable Personal Information Form */}
          <form onSubmit={handleSaveProfile} className="vo-card vo-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a' }}>Personal Details</h3>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {profileLoading && <span className="vo-badge vo-badge--blue">Loading...</span>}
                {profileDirty && <span className="vo-badge vo-badge--amber">Unsaved Changes</span>}
              </div>
            </div>

            {profileSaveError && <div className="vo-error-text">{profileSaveError}</div>}

            <div className="vo-form-grid" style={{ gap: '12px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-name">Full Name *</label>
                <input
                  id="prof-name"
                  className="vo-input"
                  value={formValues.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  disabled={profileLoading || profileSaving}
                  maxLength={100}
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
                  Email changes require a verified Firebase security workflow.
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
                  disabled={profileLoading || profileSaving}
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
                  disabled={profileLoading || profileSaving}
                  maxLength={80}
                />
                {profileErrors.city && <span className="vo-error-text">{profileErrors.city}</span>}
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-district">District</label>
                <input
                  id="prof-district"
                  className="vo-input"
                  placeholder="e.g. Colombo"
                  value={formValues.district}
                  onChange={(e) => handleFieldChange('district', e.target.value)}
                  disabled={profileLoading || profileSaving}
                  maxLength={80}
                />
                {profileErrors.district && <span className="vo-error-text">{profileErrors.district}</span>}
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="prof-postal">Postal Code</label>
                <input
                  id="prof-postal"
                  className="vo-input"
                  placeholder="e.g. 10100"
                  value={formValues.postal_code}
                  onChange={(e) => handleFieldChange('postal_code', e.target.value)}
                  disabled={profileLoading || profileSaving}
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
                disabled={profileLoading || profileSaving}
                maxLength={255}
              />
              {profileErrors.address && <span className="vo-error-text">{profileErrors.address}</span>}
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="vo-btn vo-btn--secondary"
                onClick={handleCancelProfile}
                disabled={!profileDirty || profileSaving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="vo-btn vo-btn--primary"
                disabled={profileLoading || profileSaving}
              >
                {profileSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= TAB 2: SECURITY ================= */}
      {activeTab === 'security' && (
        <div className="vo-page" style={{ gap: '16px', margin: 0, maxWidth: 'none' }}>
          <div className="vo-card vo-card--padded">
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

          <form onSubmit={handlePasswordSubmit} className="vo-card vo-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a' }}>Change Password</h3>
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
              Password policy: minimum 8 characters, at least one letter, and at least one number.
            </p>

            {pwStatus.state === 'success' && (
              <div
                style={{
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  color: '#166534',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '0.84rem',
                }}
                role="status"
              >
                {pwStatus.message}
              </div>
            )}

            {pwStatus.state === 'error' && (
              <div className="vo-error-text" role="alert">
                {pwStatus.message}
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
                  disabled={pwStatus.state === 'loading'}
                  onClick={() => {
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmPassword('');
                    setPwErrors({});
                    setPwStatus({ state: 'idle', message: '' });
                  }}
                >
                  Clear
                </button>
                <button
                  type="submit"
                  className="vo-btn vo-btn--primary"
                  disabled={pwStatus.state === 'loading'}
                >
                  {pwStatus.state === 'loading' ? 'Updating...' : 'Change Password'}
                </button>
              </div>
            </div>
          </form>

          <div className="vo-card vo-card--padded" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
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
              <strong>Notification Delivery Notice:</strong> Your preferences are saved persistently
              to your account, while automated notification delivery will be activated in Phase 18.
              Essential account verification and security emails cannot be disabled.
            </span>
            {prefDirty && <span className="vo-badge vo-badge--amber">Unsaved Changes</span>}
          </div>

          {prefsLoadError && (
            <div className="vo-card" style={{ borderColor: '#fecaca', background: '#fef2f2', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span className="vo-error-text">{prefsLoadError}</span>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={fetchPreferences}>
                Retry
              </button>
            </div>
          )}

          {prefsSaveError && <div className="vo-error-text">{prefsSaveError}</div>}

          <div className="vo-card vo-card--padded">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a' }}>Notification Preferences</h3>
              {prefsLoading && <span className="vo-badge vo-badge--blue">Loading...</span>}
            </div>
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
                    disabled={prefsLoading || prefsSaving}
                    onChange={() => togglePref(item.key)}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="vo-card vo-card--padded">
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#0f172a' }}>Communication Channels</h3>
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
                  disabled={prefsLoading || prefsSaving}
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
                  disabled={prefsLoading || prefsSaving}
                  onChange={() => togglePref('email_updates')}
                />
              </label>
            </div>
          </div>

          <div className="vo-card vo-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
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
              disabled={prefsLoading || prefsSaving}
              onClick={handleResetPreferences}
            >
              Reset to Defaults
            </button>
            <button
              type="submit"
              className="vo-btn vo-btn--primary"
              disabled={prefsLoading || prefsSaving || (!prefDirty && JSON.stringify(prefDraft) === JSON.stringify(savedPrefs))}
            >
              {prefsSaving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
