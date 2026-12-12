import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMechanic } from '../../context/MechanicContext';
import PasswordInput from '../../components/auth/PasswordInput';
import { MECHANIC_AVAILABILITY_OPTIONS } from '../../services/mechanicDemoData';
import {
  DAYS_OF_WEEK,
  MECHANIC_BREAKDOWN_CATEGORY_OPTIONS,
  MECHANIC_SKILL_CATEGORIES,
  MECHANIC_VEHICLE_TYPE_OPTIONS,
  SRI_LANKAN_DISTRICTS,
  validateMechanicPersonalProfile,
  validateMechanicProfessionalProfile,
  validateMechanicProfileImageFile,
  validateMechanicSkillsAndVehicles,
  validatePasswordChangeInputs,
  validateServiceAreaConfig,
  validateWorkingHoursSchedule,
} from '../../utils/mechanicValidation';
import '../auth/Auth.css';
import './MechanicPages.css';

const VALID_TABS = ['personal', 'professional', 'skills', 'availability', 'security'];

function getInitials(name) {
  if (!name) return 'MC';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function MechanicProfileSettingsPage() {
  const { user, changePassword } = useAuth();
  const sessionKey = user?.id || user?.firebase_uid || 'guest';
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

  const {
    isDemonstrationMode,
    availability,
    availabilityMeta,
    availabilityUpdating,
    updateAvailabilityStatus,
    personalProfile,
    professionalProfile,
    supportedSkills,
    supportedVehicleTypes,
    supportedBreakdownCategories,
    workingHours,
    serviceArea,
    profileAvatarUrl,
    profileLoading,
    profileError,
    professionalLoading,
    professionalError,
    preferencesLoading,
    preferencesError,
    preferencesConfigured,
    workingHoursConfigured,
    serviceAreaConfigured,
    avatarLoading,
    savePersonalProfile,
    saveProfessionalDetails,
    uploadProfileAvatar,
    deleteProfileAvatar,
    saveSkillsAndVehicles,
    saveWorkingHours,
    saveServiceAreas,
  } = useMechanic();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = VALID_TABS.includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'personal';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [toast, setToast] = useState('');

  // Personal form draft
  const [personalDraft, setPersonalDraft] = useState(() => ({
    full_name: personalProfile?.full_name || user?.name || '',
    phone: personalProfile?.phone || user?.phone || '',
    address: personalProfile?.address || '',
    district: personalProfile?.district || 'Colombo',
    city: personalProfile?.city || '',
    postal_code: personalProfile?.postal_code || '',
  }));
  const [personalErrors, setPersonalErrors] = useState({});
  const [personalDirty, setPersonalDirty] = useState(false);
  const [personalSaving, setPersonalSaving] = useState(false);
  const [personalSubmitError, setPersonalSubmitError] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const avatarInputRef = useRef(null);

  // Professional form draft
  const [profDraft, setProfDraft] = useState(() => ({
    professional_title: professionalProfile?.professional_title || '',
    experience_years:
      professionalProfile?.experience_years !== undefined
        ? String(professionalProfile.experience_years)
        : '',
    bio: professionalProfile?.bio || '',
    qualifications: professionalProfile?.qualifications || '',
  }));
  const [profErrors, setProfErrors] = useState({});
  const [profDirty, setProfDirty] = useState(false);
  const [profSaving, setProfSaving] = useState(false);
  const [profSubmitError, setProfSubmitError] = useState('');

  // Skills & Vehicles draft
  const [skillsDraft, setSkillsDraft] = useState(() => supportedSkills || []);
  const [vehiclesDraft, setVehiclesDraft] = useState(() => supportedVehicleTypes || []);
  const [categoriesDraft, setCategoriesDraft] = useState(
    () => supportedBreakdownCategories || []
  );
  const [skillsError, setSkillsError] = useState('');
  const [skillsDirty, setSkillsDirty] = useState(false);
  const [skillsSaving, setSkillsSaving] = useState(false);

  // Availability, Working Hours & Service Area drafts
  const [availabilityError, setAvailabilityError] = useState('');
  const [hoursDraft, setHoursDraft] = useState(() =>
    Array.isArray(workingHours) && workingHours.length === 7
      ? workingHours
      : DAYS_OF_WEEK.map((day) => ({ day, enabled: false, open_time: '', close_time: '' }))
  );
  const [hoursError, setHoursError] = useState('');
  const [hoursDirty, setHoursDirty] = useState(false);
  const [hoursSaving, setHoursSaving] = useState(false);

  const [areaDraft, setAreaDraft] = useState(() => ({
    primary_district: serviceArea?.primary_district || 'Colombo',
    primary_city: serviceArea?.primary_city || '',
    additional_areas: serviceArea?.additional_areas || [],
    service_radius_km: serviceArea?.service_radius_km ?? 15,
  }));
  const [newAreaInput, setNewAreaInput] = useState('');
  const [areaError, setAreaError] = useState('');
  const [areaDirty, setAreaDirty] = useState(false);
  const [areaSaving, setAreaSaving] = useState(false);

  // Security (Genuine Firebase Password Change)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwErrors, setPwErrors] = useState({});
  const [pwStatus, setPwStatus] = useState({ state: 'idle', message: '' });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  // Sync URL tab safely without mutating data
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && VALID_TABS.includes(t)) {
      setActiveTab(t);
    } else if (t && !VALID_TABS.includes(t)) {
      setActiveTab('personal');
    }
  }, [searchParams]);

  // Reset all form drafts and password fields on account switch / logout
  useEffect(() => {
    setPersonalDraft({
      full_name: personalProfile?.full_name || user?.name || '',
      phone: personalProfile?.phone || user?.phone || '',
      address: personalProfile?.address || '',
      district: personalProfile?.district || 'Colombo',
      city: personalProfile?.city || '',
      postal_code: personalProfile?.postal_code || '',
    });
    setPersonalErrors({});
    setPersonalDirty(false);
    setAvatarError('');

    setProfDraft({
      professional_title: professionalProfile?.professional_title || '',
      experience_years:
        professionalProfile?.experience_years !== undefined
          ? String(professionalProfile.experience_years)
          : '',
      bio: professionalProfile?.bio || '',
      qualifications: professionalProfile?.qualifications || '',
    });
    setProfErrors({});
    setProfDirty(false);

    setSkillsDraft(supportedSkills || []);
    setVehiclesDraft(supportedVehicleTypes || []);
    setCategoriesDraft(supportedBreakdownCategories || []);
    setSkillsError('');
    setSkillsDirty(false);

    setHoursDraft(
      Array.isArray(workingHours) && workingHours.length === 7
        ? workingHours
        : DAYS_OF_WEEK.map((day) => ({ day, enabled: false, open_time: '', close_time: '' }))
    );
    setHoursError('');
    setHoursDirty(false);

    setAreaDraft({
      primary_district: serviceArea?.primary_district || 'Colombo',
      primary_city: serviceArea?.primary_city || '',
      additional_areas: serviceArea?.additional_areas || [],
      service_radius_km: serviceArea?.service_radius_km ?? 15,
    });
    setNewAreaInput('');
    setAreaError('');
    setAreaDirty(false);

    setAvailabilityError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwErrors({});
    setPwStatus({ state: 'idle', message: '' });
  }, [
    sessionKey,
    user?.name,
    user?.phone,
    personalProfile,
    professionalProfile,
    supportedSkills,
    supportedVehicleTypes,
    supportedBreakdownCategories,
    workingHours,
    serviceArea,
  ]);

  const switchTab = (nextTab) => {
    if (!VALID_TABS.includes(nextTab)) return;
    setActiveTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  // Genuine Auth Metadata (never derived from demo fixtures)
  const verifiedEmail = user?.email || 'Unavailable';
  const emailVerified = Boolean(user?.email_verified);
  const accountRole = user?.role || 'Mechanic';
  const approvalStatus = String(user?.approval_status || user?.status || 'Unknown');
  const displayName = user?.name || personalProfile?.full_name || 'Mechanic';

  const availabilityLabel = availability === 'available'
    ? `Available${isDemonstrationMode ? ' (Demo)' : ''}`
    : availability === 'busy'
      ? `Busy${isDemonstrationMode ? ' (Demo)' : ''}`
      : availability === 'offline'
        ? `Offline${isDemonstrationMode ? ' (Demo)' : ''}`
        : 'Not Configured';

  const handleAvatarSelect = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file || avatarLoading) return;
    const check = validateMechanicProfileImageFile(file);
    if (!check.valid) {
      setAvatarError(check.error);
      return;
    }
    const res = await uploadProfileAvatar(file);
    if (res?.error) {
      setAvatarError(res.error);
      return;
    }
    setAvatarError('');
    showToast(
      isDemonstrationMode
        ? 'Demonstration profile photo updated locally (temporary browser preview only).'
        : 'Profile photo uploaded and saved securely.'
    );
  };

  const handleAvatarRemove = async () => {
    if (avatarLoading) return;
    const res = await deleteProfileAvatar();
    if (res?.error) {
      setAvatarError(res.error);
      return;
    }
    setAvatarError('');
    showToast(
      isDemonstrationMode
        ? 'Demonstration profile photo removed.'
        : 'Profile photo removed.'
    );
  };

  const handlePersonalSave = async (e) => {
    e.preventDefault();
    if (personalSaving) return;
    setPersonalSubmitError('');
    const check = validateMechanicPersonalProfile(personalDraft);
    if (!check.valid) {
      setPersonalErrors(check.errors);
      return;
    }
    setPersonalSaving(true);
    const res = await savePersonalProfile(personalDraft);
    setPersonalSaving(false);
    if (res?.error) {
      setPersonalErrors(res.errors || {});
      setPersonalSubmitError(res.error);
      return;
    }
    setPersonalErrors({});
    setPersonalDirty(false);
    showToast(
      isDemonstrationMode
        ? 'Demonstration personal details updated locally (not persisted to Firestore).'
        : 'Personal details saved to your Mechanic profile.'
    );
  };

  const handlePersonalCancel = () => {
    setPersonalDraft({
      full_name: personalProfile?.full_name || user?.name || '',
      phone: personalProfile?.phone || user?.phone || '',
      address: personalProfile?.address || '',
      district: personalProfile?.district || 'Colombo',
      city: personalProfile?.city || '',
      postal_code: personalProfile?.postal_code || '',
    });
    setPersonalErrors({});
    setPersonalSubmitError('');
    setPersonalDirty(false);
  };

  const handleProfessionalSave = async (e) => {
    e.preventDefault();
    if (profSaving) return;
    setProfSubmitError('');
    const check = validateMechanicProfessionalProfile(profDraft);
    if (!check.valid) {
      setProfErrors(check.errors);
      return;
    }
    setProfSaving(true);
    const res = await saveProfessionalDetails(profDraft);
    setProfSaving(false);
    if (res?.error) {
      setProfErrors(res.errors || {});
      setProfSubmitError(res.error);
      return;
    }
    setProfErrors({});
    setProfDirty(false);
    showToast(
      isDemonstrationMode
        ? 'Demonstration professional details updated locally.'
        : 'Self-declared professional details saved.'
    );
  };

  const handleProfessionalCancel = () => {
    setProfDraft({
      professional_title: professionalProfile?.professional_title || '',
      experience_years:
        professionalProfile?.experience_years !== undefined
          ? String(professionalProfile.experience_years)
          : '',
      bio: professionalProfile?.bio || '',
      qualifications: professionalProfile?.qualifications || '',
    });
    setProfErrors({});
    setProfDirty(false);
  };

  const toggleItem = (list, setList, value, setDirty) => {
    setList((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
    setDirty(true);
    setSkillsError('');
  };

  const handleSkillsSave = async (e) => {
    e.preventDefault();
    if (skillsSaving) return;
    const check = validateMechanicSkillsAndVehicles({
      skills: skillsDraft,
      vehicleTypes: vehiclesDraft,
      breakdownCategories: categoriesDraft,
    });
    if (!check.valid) {
      setSkillsError(check.error);
      return;
    }
    setSkillsSaving(true);
    const res = await saveSkillsAndVehicles(check.cleaned);
    setSkillsSaving(false);
    if (res?.error) {
      setSkillsError(res.error);
      return;
    }
    setSkillsError('');
    setSkillsDirty(false);
    showToast(
      isDemonstrationMode
        ? 'Demonstration skills and vehicle preferences updated locally.'
        : 'Skills and vehicle preferences saved.'
    );
  };

  const handleHoursSave = async (e) => {
    e.preventDefault();
    if (hoursSaving) return;
    const check = validateWorkingHoursSchedule(hoursDraft);
    if (!check.valid) {
      setHoursError(check.error);
      return;
    }
    setHoursSaving(true);
    const res = await saveWorkingHours(check.cleaned);
    setHoursSaving(false);
    if (res?.error) {
      setHoursError(res.error);
      return;
    }
    setHoursError('');
    setHoursDirty(false);
    showToast(
      isDemonstrationMode
        ? 'Demonstration working hours updated locally.'
        : 'Working hours saved.'
    );
  };

  const handleAddServiceArea = () => {
    const clean = newAreaInput.trim();
    if (!clean) return;
    if (areaDraft.additional_areas.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      setAreaError(`"${clean}" is already listed.`);
      return;
    }
    setAreaDraft((prev) => ({
      ...prev,
      additional_areas: [...prev.additional_areas, clean],
    }));
    setNewAreaInput('');
    setAreaError('');
    setAreaDirty(true);
  };

  const handleAreaSave = async (e) => {
    e.preventDefault();
    if (areaSaving) return;
    const check = validateServiceAreaConfig(areaDraft);
    if (!check.valid) {
      setAreaError(check.error);
      return;
    }
    setAreaSaving(true);
    const res = await saveServiceAreas(check.cleaned);
    setAreaSaving(false);
    if (res?.error) {
      setAreaError(res.error);
      return;
    }
    setAreaError('');
    setAreaDirty(false);
    showToast(
      isDemonstrationMode
        ? 'Demonstration service areas updated locally.'
        : 'Service areas saved.'
    );
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (pwStatus.state === 'loading') return;
    setPwStatus({ state: 'idle', message: '' });

    const check = validatePasswordChangeInputs({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!check.valid) {
      setPwErrors(check.errors);
      return;
    }

    setPwErrors({});
    setPwStatus({ state: 'loading', message: '' });
    const capturedSession = activeSessionRef.current;
    try {
      const result = await changePassword(currentPassword, newPassword);
      if (activeSessionRef.current !== capturedSession) return;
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
      if (activeSessionRef.current !== capturedSession) return;
      setPwStatus({
        state: 'error',
        message:
          err?.message || 'Unable to update password. Please verify your current password.',
      });
    }
  };

  return (
    <div className="mc-page">
      {isDemonstrationMode ? (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Profile &amp; Settings (Development Only):</strong> Profile edits, avatar previews,
            skills, working hours, and service areas update local demonstration state only.
            Verified email, approval status, and password changes use genuine Firebase Auth.
          </span>
          <span className="mc-badge mc-badge--blue">Demonstration Data</span>
        </div>
      ) : (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Profile &amp; Settings (Live Profile &amp; Preferences):</strong> Personal
            details, professional details, avatar, skills, working hours, service areas, and
            availability are connected to the Mechanic backend API.
          </span>
          <span className="mc-badge mc-badge--green">Phase 08.3 Connected</span>
        </div>
      )}

      {toast && (
        <div className="mc-toast" role="status">
          <span>{toast}</span>
        </div>
      )}

      {/* Profile Header Summary */}
      <section className="mc-card mc-card--padded" aria-label="Mechanic profile summary">
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            {profileAvatarUrl ? (
              <img
                src={profileAvatarUrl}
                alt="Mechanic profile preview"
                className="mc-profile-avatar-img"
              />
            ) : (
              <div className="mc-profile-avatar-fallback" aria-hidden="true">
                {getInitials(displayName)}
              </div>
            )}
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', color: '#0f172a' }}>{displayName}</h2>
              <div className="mc-list-sub" style={{ marginTop: '3px' }}>
                {professionalProfile?.professional_title
                  ? `${professionalProfile.professional_title}${isDemonstrationMode ? ' (Demo)' : ''}`
                  : 'Mechanic Portal Account'}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                <span className="mc-badge mc-badge--blue">Role: {accountRole}</span>
                <span className={`mc-badge ${emailVerified ? 'mc-badge--green' : 'mc-badge--amber'}`}>
                  {emailVerified ? 'Email Verified' : 'Email Unverified'}
                </span>
                <span className="mc-badge mc-badge--green">
                  Approval: {approvalStatus}
                </span>
                <span className="mc-badge mc-badge--slate">
                  Status: {availabilityLabel}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Internal Section Tabs */}
      <div className="mc-tabs" role="tablist" aria-label="Profile and Settings Sections">
        {[
          ['personal', 'Personal Details'],
          ['professional', 'Professional Details'],
          ['skills', 'Skills & Vehicles'],
          ['availability', 'Availability'],
          ['security', 'Security'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className={`mc-tab-btn ${activeTab === key ? 'mc-tab-btn--active' : ''}`}
            onClick={() => switchTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. Personal Details */}
      {activeTab === 'personal' && (
        <div className="mc-tab-stack">
          <section className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '10px' }}>
              Profile Picture {isDemonstrationMode ? '(Demonstration Preview)' : ''}
            </h3>
            <p className="mc-list-sub" style={{ marginBottom: '12px' }}>
              JPEG, PNG, or WebP up to 2 MB.{' '}
              {isDemonstrationMode
                ? 'Stored in temporary browser memory only (not uploaded to Firestore or localStorage).'
                : 'Stored securely in private backend storage.'}
            </p>
            {avatarError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '10px' }} role="alert">
                {avatarError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarSelect}
                disabled={avatarLoading}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="mc-btn mc-btn--secondary mc-btn--sm"
                disabled={avatarLoading}
                onClick={() => avatarInputRef.current?.click()}
              >
                {avatarLoading
                  ? 'Uploading...'
                  : profileAvatarUrl
                    ? 'Replace Photo'
                    : 'Select Photo'}
              </button>
              {profileAvatarUrl && (
                <button
                  type="button"
                  className="mc-btn mc-btn--danger mc-btn--sm"
                  disabled={avatarLoading}
                  onClick={handleAvatarRemove}
                >
                  Remove Photo
                </button>
              )}
            </div>
          </section>

          <form onSubmit={handlePersonalSave} noValidate className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '14px' }}>
              Personal Details
            </h3>
            {profileLoading && (
              <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
                Loading personal profile...
              </div>
            )}
            {profileError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {profileError}
              </div>
            )}
            {personalSubmitError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {personalSubmitError}
              </div>
            )}

            <div className="mc-filter-grid">
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-pers-email">
                  Verified Account Email (Read-Only)
                </label>
                <input
                  id="mc-pers-email"
                  type="email"
                  className="mc-input"
                  value={verifiedEmail}
                  readOnly
                  disabled
                />
                <span className="mc-list-sub">
                  Email changes require a verified Firebase security workflow.
                </span>
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-pers-name">
                  Full Name *
                </label>
                <input
                  id="mc-pers-name"
                  type="text"
                  className="mc-input"
                  disabled={profileLoading || personalSaving}
                  value={personalDraft.full_name}
                  onChange={(e) => {
                    setPersonalDraft((p) => ({ ...p, full_name: e.target.value }));
                    setPersonalDirty(true);
                  }}
                />
                {personalErrors.full_name && (
                  <span className="mc-error-text">{personalErrors.full_name}</span>
                )}
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-pers-phone">
                  Phone Number *
                </label>
                <input
                  id="mc-pers-phone"
                  type="tel"
                  className="mc-input"
                  disabled={profileLoading || personalSaving}
                  value={personalDraft.phone}
                  onChange={(e) => {
                    setPersonalDraft((p) => ({ ...p, phone: e.target.value }));
                    setPersonalDirty(true);
                  }}
                  placeholder="0771234567 or +94771234567"
                />
                {personalErrors.phone && (
                  <span className="mc-error-text">{personalErrors.phone}</span>
                )}
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-pers-district">
                  District
                </label>
                <select
                  id="mc-pers-district"
                  className="mc-select"
                  disabled={profileLoading || personalSaving}
                  value={personalDraft.district}
                  onChange={(e) => {
                    setPersonalDraft((p) => ({ ...p, district: e.target.value }));
                    setPersonalDirty(true);
                  }}
                >
                  {SRI_LANKAN_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {personalErrors.district && (
                  <span className="mc-error-text">{personalErrors.district}</span>
                )}
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-pers-city">
                  City
                </label>
                <input
                  id="mc-pers-city"
                  type="text"
                  className="mc-input"
                  disabled={profileLoading || personalSaving}
                  value={personalDraft.city}
                  onChange={(e) => {
                    setPersonalDraft((p) => ({ ...p, city: e.target.value }));
                    setPersonalDirty(true);
                  }}
                />
                {personalErrors.city && (
                  <span className="mc-error-text">{personalErrors.city}</span>
                )}
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-pers-postal">
                  Postal Code (5 digits)
                </label>
                <input
                  id="mc-pers-postal"
                  type="text"
                  maxLength={5}
                  className="mc-input"
                  disabled={profileLoading || personalSaving}
                  value={personalDraft.postal_code}
                  onChange={(e) => {
                    setPersonalDraft((p) => ({ ...p, postal_code: e.target.value }));
                    setPersonalDirty(true);
                  }}
                  placeholder="e.g. 10250"
                />
                {personalErrors.postal_code && (
                  <span className="mc-error-text">{personalErrors.postal_code}</span>
                )}
              </div>
            </div>

            <div className="mc-field" style={{ marginTop: '12px' }}>
              <label className="mc-label" htmlFor="mc-pers-address">
                Address
              </label>
              <input
                id="mc-pers-address"
                type="text"
                maxLength={250}
                className="mc-input"
                disabled={profileLoading || personalSaving}
                value={personalDraft.address}
                onChange={(e) => {
                  setPersonalDraft((p) => ({ ...p, address: e.target.value }));
                  setPersonalDirty(true);
                }}
              />
              {personalErrors.address && (
                <span className="mc-error-text">{personalErrors.address}</span>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '16px', flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="mc-btn mc-btn--primary"
                disabled={profileLoading || personalSaving || !personalDirty}
              >
                {personalSaving
                  ? 'Saving...'
                  : isDemonstrationMode
                    ? 'Save Changes (Demo)'
                    : 'Save Changes'}
              </button>
              <button
                type="button"
                className="mc-btn mc-btn--secondary"
                disabled={profileLoading || personalSaving || !personalDirty}
                onClick={handlePersonalCancel}
              >
                Cancel Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 2. Professional Details */}
      {activeTab === 'professional' && (
        <div className="mc-tab-stack">
          <form onSubmit={handleProfessionalSave} noValidate className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '12px' }}>
              Self-Declared Professional Details {isDemonstrationMode ? '(Demo)' : ''}
            </h3>
            {professionalLoading && (
              <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
                Loading professional details...
              </div>
            )}
            {professionalError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {professionalError}
              </div>
            )}
            {profSubmitError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {profSubmitError}
              </div>
            )}

            <div className="mc-filter-grid">
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-prof-title">
                  Professional Title *
                </label>
                <input
                  id="mc-prof-title"
                  type="text"
                  className="mc-input"
                  disabled={professionalLoading || profSaving}
                  value={profDraft.professional_title}
                  onChange={(e) => {
                    setProfDraft((p) => ({ ...p, professional_title: e.target.value }));
                    setProfDirty(true);
                  }}
                />
                {profErrors.professional_title && (
                  <span className="mc-error-text">{profErrors.professional_title}</span>
                )}
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-prof-exp">
                  Years of Experience *
                </label>
                <input
                  id="mc-prof-exp"
                  type="number"
                  min="0"
                  max="70"
                  step="1"
                  className="mc-input"
                  disabled={professionalLoading || profSaving}
                  value={profDraft.experience_years}
                  onChange={(e) => {
                    setProfDraft((p) => ({ ...p, experience_years: e.target.value }));
                    setProfDirty(true);
                  }}
                />
                {profErrors.experience_years && (
                  <span className="mc-error-text">{profErrors.experience_years}</span>
                )}
              </div>
            </div>

            <div className="mc-field" style={{ marginTop: '12px' }}>
              <label className="mc-label" htmlFor="mc-prof-qual">
                Qualifications &amp; Certifications (Self-Declared)
              </label>
              <input
                id="mc-prof-qual"
                type="text"
                maxLength={500}
                className="mc-input"
                disabled={professionalLoading || profSaving}
                value={profDraft.qualifications}
                onChange={(e) => {
                  setProfDraft((p) => ({ ...p, qualifications: e.target.value }));
                  setProfDirty(true);
                }}
              />
              {profErrors.qualifications && (
                <span className="mc-error-text">{profErrors.qualifications}</span>
              )}
            </div>

            <div className="mc-field" style={{ marginTop: '12px' }}>
              <label className="mc-label" htmlFor="mc-prof-bio">
                Professional Description
              </label>
              <textarea
                id="mc-prof-bio"
                rows={4}
                maxLength={1000}
                className="mc-textarea"
                disabled={professionalLoading || profSaving}
                value={profDraft.bio}
                onChange={(e) => {
                  setProfDraft((p) => ({ ...p, bio: e.target.value }));
                  setProfDirty(true);
                }}
              />
              {profErrors.bio && <span className="mc-error-text">{profErrors.bio}</span>}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '16px', flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="mc-btn mc-btn--primary"
                disabled={professionalLoading || profSaving || !profDirty}
              >
                {profSaving
                  ? 'Saving...'
                  : isDemonstrationMode
                    ? 'Save Changes (Demo)'
                    : 'Save Changes'}
              </button>
              <button
                type="button"
                className="mc-btn mc-btn--secondary"
                disabled={professionalLoading || profSaving || !profDirty}
                onClick={handleProfessionalCancel}
              >
                Cancel Changes
              </button>
            </div>
          </form>

          <section className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '10px' }}>
              Verified Onboarding Documents &amp; Approval
            </h3>
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Application Approval Status</span>
                <span className="mc-spec-value">{approvalStatus}</span>
              </div>
              <div>
                <span className="mc-spec-label">Verification Document Status</span>
                <span className="mc-spec-value">
                  {user?.approval_status === 'approved' || user?.status === 'approved'
                    ? 'Reviewed during onboarding'
                    : 'Pending / Unavailable'}
                </span>
              </div>
            </div>
            <div className="mc-alert mc-alert--warn" style={{ marginTop: '12px' }}>
              Private identity documents and Administrator verification notes are not exposed here.
              Document replacement requires the Administrator review workflow (Phase 08).
            </div>
          </section>
        </div>
      )}

      {/* 3. Skills & Vehicles */}
      {activeTab === 'skills' && (
        <form onSubmit={handleSkillsSave} noValidate className="mc-card mc-card--padded">
          <h3 className="mc-card-title" style={{ marginBottom: '8px' }}>
            Mechanical Skills &amp; Supported Vehicles {isDemonstrationMode ? '(Demo)' : ''}
          </h3>
          <p className="mc-list-sub" style={{ marginBottom: '14px' }}>
            Select at least one mechanical skill and one supported vehicle type. These are
            self-declared preferences and do not represent Administrator-verified certifications.
          </p>

          {preferencesLoading && (
            <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
              Loading skills and supported vehicle preferences...
            </div>
          )}
          {preferencesError && (
            <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
              {preferencesError}
            </div>
          )}
          {!isDemonstrationMode && !preferencesLoading && !preferencesConfigured && (
            <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
              Skills and supported vehicle types have not been configured yet. Select and save your
              capabilities below.
            </div>
          )}
          {skillsError && (
            <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
              {skillsError}
            </div>
          )}

          <div style={{ marginBottom: '16px' }}>
            <span className="mc-spec-label" style={{ marginBottom: '8px' }}>
              Mechanical Skills *
            </span>
            <div className="mc-check-grid">
              {MECHANIC_SKILL_CATEGORIES.map((skill) => (
                <label key={skill} className="mc-check-item">
                  <input
                    type="checkbox"
                    disabled={preferencesLoading || skillsSaving}
                    checked={skillsDraft.includes(skill)}
                    onChange={() => toggleItem(skillsDraft, setSkillsDraft, skill, setSkillsDirty)}
                  />
                  <span>{skill}</span>
                </label>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <span className="mc-spec-label" style={{ marginBottom: '8px' }}>
              Supported Vehicle Types *
            </span>
            <div className="mc-check-grid">
              {MECHANIC_VEHICLE_TYPE_OPTIONS.map((vt) => (
                <label key={vt} className="mc-check-item">
                  <input
                    type="checkbox"
                    disabled={preferencesLoading || skillsSaving}
                    checked={vehiclesDraft.includes(vt)}
                    onChange={() =>
                      toggleItem(vehiclesDraft, setVehiclesDraft, vt, setSkillsDirty)
                    }
                  />
                  <span>{vt}</span>
                </label>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <span className="mc-spec-label" style={{ marginBottom: '8px' }}>
              Supported Breakdown Categories
            </span>
            <div className="mc-check-grid">
              {MECHANIC_BREAKDOWN_CATEGORY_OPTIONS.map((cat) => (
                <label key={cat} className="mc-check-item">
                  <input
                    type="checkbox"
                    disabled={preferencesLoading || skillsSaving}
                    checked={categoriesDraft.includes(cat)}
                    onChange={() =>
                      toggleItem(categoriesDraft, setCategoriesDraft, cat, setSkillsDirty)
                    }
                  />
                  <span>{cat}</span>
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="submit"
              className="mc-btn mc-btn--primary"
              disabled={preferencesLoading || skillsSaving || !skillsDirty}
            >
              {skillsSaving
                ? 'Saving...'
                : isDemonstrationMode
                  ? 'Save Changes (Demo)'
                  : 'Save Changes'}
            </button>
            <button
              type="button"
              className="mc-btn mc-btn--secondary"
              disabled={preferencesLoading || skillsSaving || !skillsDirty}
              onClick={() => {
                setSkillsDraft(supportedSkills || []);
                setVehiclesDraft(supportedVehicleTypes || []);
                setCategoriesDraft(supportedBreakdownCategories || []);
                setSkillsError('');
                setSkillsDirty(false);
              }}
            >
              Cancel Changes
            </button>
          </div>
        </form>
      )}

      {/* 4. Availability, Working Hours & Service Areas */}
      {activeTab === 'availability' && (
        <div className="mc-tab-stack">
          <section className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '8px' }}>
              Operational Availability (Shared State)
            </h3>
            <p className="mc-list-sub" style={{ marginBottom: '12px' }}>
              Synchronised with the header and Dashboard. Availability cannot be set to Available
              while an active job is in progress.
            </p>
            {!isDemonstrationMode && !availabilityMeta.is_configured && (
              <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
                Availability has not been configured yet (defaults to unavailable for dispatch until
                set).
              </div>
            )}
            {availabilityMeta.restriction_reason && (
              <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
                {availabilityMeta.restriction_reason}
              </div>
            )}
            {availabilityError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {availabilityError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {MECHANIC_AVAILABILITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={availabilityUpdating}
                  onClick={async () => {
                    const res = await updateAvailabilityStatus(opt.value);
                    if (res?.error) setAvailabilityError(res.error);
                    else {
                      setAvailabilityError('');
                      showToast(
                        isDemonstrationMode
                          ? `Demonstration availability updated to ${opt.label}.`
                          : `Availability updated to ${opt.label}.`
                      );
                    }
                  }}
                  className={`mc-btn mc-btn--sm ${
                    availability === opt.value ? 'mc-btn--primary' : 'mc-btn--secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          <form onSubmit={handleHoursSave} noValidate className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '8px' }}>
              Weekly Working Hours (Asia/Colombo)
            </h3>
            <p className="mc-list-sub" style={{ marginBottom: '12px' }}>
              Overnight schedules (closing time earlier than or equal to opening time) are not
              supported.
            </p>
            {!isDemonstrationMode && !workingHoursConfigured && (
              <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
                No working hours saved yet. Configure your schedule below and click Save Working
                Hours.
              </div>
            )}
            {hoursError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {hoursError}
              </div>
            )}
            <div className="mc-list">
              {hoursDraft.map((row, idx) => (
                <div key={row.day} className="mc-list-item">
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '130px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      disabled={hoursSaving}
                      checked={Boolean(row.enabled)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setHoursDraft((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  enabled: checked,
                                  open_time: checked ? item.open_time || '08:00' : '',
                                  close_time: checked ? item.close_time || '18:00' : '',
                                }
                              : item
                          )
                        );
                        setHoursDirty(true);
                        setHoursError('');
                      }}
                    />
                    <span>{row.day}</span>
                  </label>
                  {row.enabled ? (
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="time"
                        aria-label={`${row.day} opening time`}
                        className="mc-input"
                        style={{ width: '130px' }}
                        disabled={hoursSaving}
                        value={row.open_time}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHoursDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, open_time: val } : item))
                          );
                          setHoursDirty(true);
                          setHoursError('');
                        }}
                      />
                      <span>to</span>
                      <input
                        type="time"
                        aria-label={`${row.day} closing time`}
                        className="mc-input"
                        style={{ width: '130px' }}
                        disabled={hoursSaving}
                        value={row.close_time}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHoursDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, close_time: val } : item))
                          );
                          setHoursDirty(true);
                          setHoursError('');
                        }}
                      />
                    </div>
                  ) : (
                    <span className="mc-badge mc-badge--slate">Closed</span>
                  )}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="mc-btn mc-btn--primary"
                disabled={hoursSaving || !hoursDirty}
              >
                {hoursSaving
                  ? 'Saving...'
                  : isDemonstrationMode
                    ? 'Save Working Hours (Demo)'
                    : 'Save Working Hours'}
              </button>
              <button
                type="button"
                className="mc-btn mc-btn--secondary"
                disabled={hoursSaving || !hoursDirty}
                onClick={() => {
                  setHoursDraft(
                    Array.isArray(workingHours) && workingHours.length === 7
                      ? workingHours
                      : DAYS_OF_WEEK.map((day) => ({ day, enabled: false, open_time: '', close_time: '' }))
                  );
                  setHoursError('');
                  setHoursDirty(false);
                }}
              >
                Cancel Changes
              </button>
            </div>
          </form>

          <form onSubmit={handleAreaSave} noValidate className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '8px' }}>
              Service Areas {isDemonstrationMode ? '(Demo)' : ''}
            </h3>
            <p className="mc-list-sub" style={{ marginBottom: '12px' }}>
              Configure your primary district, city, and radius (1–200 km). Map-based coverage and
              live dispatch matching remain assigned to Phases 16 and 17.
            </p>
            {!isDemonstrationMode && !serviceAreaConfigured && (
              <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }}>
                Service area preferences have not been saved yet.
              </div>
            )}
            {areaError && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {areaError}
              </div>
            )}
            <div className="mc-filter-grid">
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-area-district">
                  Primary District *
                </label>
                <select
                  id="mc-area-district"
                  className="mc-select"
                  disabled={areaSaving}
                  value={areaDraft.primary_district}
                  onChange={(e) => {
                    setAreaDraft((p) => ({ ...p, primary_district: e.target.value }));
                    setAreaDirty(true);
                  }}
                >
                  {SRI_LANKAN_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-area-city">
                  Primary City *
                </label>
                <input
                  id="mc-area-city"
                  type="text"
                  className="mc-input"
                  disabled={areaSaving}
                  value={areaDraft.primary_city}
                  onChange={(e) => {
                    setAreaDraft((p) => ({ ...p, primary_city: e.target.value }));
                    setAreaDirty(true);
                  }}
                />
              </div>
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-area-radius">
                  Service Radius (km, 1–200)
                </label>
                <input
                  id="mc-area-radius"
                  type="number"
                  min="1"
                  max="200"
                  className="mc-input"
                  disabled={areaSaving}
                  value={areaDraft.service_radius_km}
                  onChange={(e) => {
                    setAreaDraft((p) => ({ ...p, service_radius_km: e.target.value }));
                    setAreaDirty(true);
                  }}
                />
              </div>
            </div>

            <div className="mc-field" style={{ marginTop: '12px' }}>
              <label className="mc-label" htmlFor="mc-area-add">
                Additional Service Areas
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  id="mc-area-add"
                  type="text"
                  className="mc-input"
                  style={{ flex: '1 1 200px' }}
                  disabled={areaSaving}
                  value={newAreaInput}
                  onChange={(e) => setNewAreaInput(e.target.value)}
                  placeholder="e.g. Maharagama"
                />
                <button
                  type="button"
                  className="mc-btn mc-btn--secondary mc-btn--sm"
                  disabled={areaSaving}
                  onClick={handleAddServiceArea}
                >
                  Add Area
                </button>
              </div>
              {areaDraft.additional_areas.length > 0 && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                  {areaDraft.additional_areas.map((area) => (
                    <span key={area} className="mc-badge mc-badge--blue" style={{ gap: '6px' }}>
                      {area}
                      <button
                        type="button"
                        aria-label={`Remove ${area}`}
                        disabled={areaSaving}
                        onClick={() => {
                          setAreaDraft((p) => ({
                            ...p,
                            additional_areas: p.additional_areas.filter((a) => a !== area),
                          }));
                          setAreaDirty(true);
                        }}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700, color: 'inherit', padding: 0 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="mc-btn mc-btn--primary"
                disabled={areaSaving || !areaDirty}
              >
                {areaSaving
                  ? 'Saving...'
                  : isDemonstrationMode
                    ? 'Save Service Areas (Demo)'
                    : 'Save Service Areas'}
              </button>
              <button
                type="button"
                className="mc-btn mc-btn--secondary"
                disabled={areaSaving || !areaDirty}
                onClick={() => {
                  setAreaDraft(
                    serviceArea || {
                      primary_district: 'Colombo',
                      primary_city: '',
                      additional_areas: [],
                      service_radius_km: 15,
                    }
                  );
                  setAreaError('');
                  setAreaDirty(false);
                }}
              >
                Cancel Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 5. Account Security (Genuine Firebase Password Workflow) */}
      {activeTab === 'security' && (
        <div className="mc-tab-stack">
          <section className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '10px' }}>
              Verified Account Security Summary
            </h3>
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Verified Email</span>
                <span className="mc-spec-value">{verifiedEmail}</span>
              </div>
              <div>
                <span className="mc-spec-label">Email Verification</span>
                <span className="mc-spec-value">
                  {emailVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>
              <div>
                <span className="mc-spec-label">Account Role</span>
                <span className="mc-spec-value">{accountRole}</span>
              </div>
              <div>
                <span className="mc-spec-label">Provider Approval Status</span>
                <span className="mc-spec-value">{approvalStatus}</span>
              </div>
            </div>
          </section>

          <form onSubmit={handlePasswordSubmit} noValidate className="mc-card mc-card--padded">
            <h3 className="mc-card-title" style={{ marginBottom: '6px' }}>
              Change Password (Firebase Authentication)
            </h3>
            <p className="mc-list-sub" style={{ marginBottom: '12px' }}>
              Password policy: minimum 8 characters, at least one letter, and at least one number.
              This uses your live Firebase Authentication session.
            </p>

            {pwStatus.state === 'success' && (
              <div className="mc-alert mc-alert--warn" style={{ marginBottom: '12px' }} role="status">
                {pwStatus.message}
              </div>
            )}
            {pwStatus.state === 'error' && (
              <div className="mc-alert mc-alert--error" style={{ marginBottom: '12px' }} role="alert">
                {pwStatus.message}
              </div>
            )}

            <div className="mc-tab-stack" style={{ maxWidth: '460px' }}>
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-sec-current-pw">
                  Current Password *
                </label>
                <PasswordInput
                  id="mc-sec-current-pw"
                  name="currentPassword"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required={false}
                  autoComplete="current-password"
                />
                {pwErrors.currentPassword && (
                  <span className="mc-error-text">{pwErrors.currentPassword}</span>
                )}
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-sec-new-pw">
                  New Password *
                </label>
                <PasswordInput
                  id="mc-sec-new-pw"
                  name="newPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required={false}
                  autoComplete="new-password"
                />
                {pwErrors.newPassword && (
                  <span className="mc-error-text">{pwErrors.newPassword}</span>
                )}
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-sec-confirm-pw">
                  Confirm New Password *
                </label>
                <PasswordInput
                  id="mc-sec-confirm-pw"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required={false}
                  autoComplete="new-password"
                />
                {pwErrors.confirmPassword && (
                  <span className="mc-error-text">{pwErrors.confirmPassword}</span>
                )}
              </div>

              <Link to="/provider/forgot-password" className="mc-link">
                Forgot Password? Request Firebase Reset Email &rarr;
              </Link>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="submit"
                  className="mc-btn mc-btn--primary"
                  disabled={pwStatus.state === 'loading'}
                >
                  {pwStatus.state === 'loading' ? 'Updating Password...' : 'Update Password'}
                </button>
                <button
                  type="button"
                  className="mc-btn mc-btn--secondary"
                  disabled={pwStatus.state === 'loading'}
                  onClick={() => {
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmPassword('');
                    setPwErrors({});
                    setPwStatus({ state: 'idle', message: '' });
                  }}
                >
                  Clear Fields
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
