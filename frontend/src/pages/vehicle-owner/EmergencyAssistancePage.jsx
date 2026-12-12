import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import { vehicleOwnerApi } from '../../api/services';
import {
  BREAKDOWN_CATEGORIES,
  DEMO_MECHANICS,
} from '../../services/vehicleOwnerDemoData';
import VehicleSelector from '../../components/vehicle-owner/VehicleSelector';
import ProviderDetailsModal from '../../components/vehicle-owner/ProviderDetailsModal';
import {
  SL_PHONE_REGEX,
  isEmergencyRequestCancellable,
} from '../../utils/vehicleOwnerValidation';
import './VehicleOwnerPages.css';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const REQUEST_STATES = [
  'Pending',
  'Accepted',
  'Mechanic En Route',
  'Arrived',
  'In Progress',
  'Completed',
  'Cancelled',
  'Rejected',
];

export default function EmergencyAssistancePage() {
  const { user } = useAuth();
  const {
    isDemonstrationMode,
    vehicles,
    defaultVehicle,
    activeRequests,
    createEmergencyRequest,
    cancelEmergencyRequest,
    previewEmergencyStatus,
  } = useVehicleOwner();

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialMechanicId = searchParams.get('mechanicId') || '';
  const initialVehicleId = searchParams.get('vehicleId') || '';
  const initialTabParam = searchParams.get('tab');
  const initialRequestId = searchParams.get('requestId') || '';

  const [activeTab, setActiveTab] = useState(
    ['new', 'active', 'tracking'].includes(initialTabParam) ? initialTabParam : 'new'
  );
  const [toast, setToast] = useState('');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['new', 'active', 'tracking'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  // 11.1 Vehicle Selection
  const [vehicleMode, setVehicleMode] = useState(
    initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)
      ? 'registered'
      : vehicles.length > 0
        ? 'registered'
        : 'manual'
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState(
    initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)
      ? initialVehicleId
      : defaultVehicle?.id || vehicles[0]?.id || ''
  );
  const [manualVehicle, setManualVehicle] = useState({
    vehicle_type: 'Car',
    brand: 'Toyota',
    model: 'Corolla Axio',
    year: String(new Date().getFullYear()),
    fuel_type: 'Petrol',
    transmission_type: 'Automatic',
    mileage: '',
  });

  // 11.2 Breakdown Details
  const [breakdownCategory, setBreakdownCategory] = useState(BREAKDOWN_CATEGORIES[0]);
  const [problemDescription, setProblemDescription] = useState('');
  const [occurredWhen, setOccurredWhen] = useState('');
  const [vehicleCondition, setVehicleCondition] = useState('Cannot drive safely');
  const [urgency, setUrgency] = useState('High');
  const [notes, setNotes] = useState('');
  const [breakdownImage, setBreakdownImage] = useState(null);
  const [imageError, setImageError] = useState('');
  const imageBlobRef = useRef(null);

  // 11.3 Breakdown Location
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('');
  const [landmark, setLandmark] = useState('');
  const [geoState, setGeoState] = useState({ status: 'idle', coords: null, message: '' });

  // 11.4 Contact Information
  const [contactName, setContactName] = useState(user?.name || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [contactNotes, setContactNotes] = useState('');

  // 11.5 Mechanic Selection
  const [selectedMechanicId, setSelectedMechanicId] = useState(initialMechanicId);
  const [detailsMechanic, setDetailsMechanic] = useState(null);

  // Review / Validation / Modals
  const [errors, setErrors] = useState({});
  const [showReview, setShowReview] = useState(false);
  const [cancelModal, setCancelModal] = useState({ isOpen: false, reason: '' });

  // Live API state (!isDemonstrationMode)
  const [liveMechanics, setLiveMechanics] = useState([]);
  const [liveActiveRequests, setLiveActiveRequests] = useState([]);
  const [liveLoadingRequests, setLiveLoadingRequests] = useState(false);
  const [liveRequestError, setLiveRequestError] = useState('');

  useEffect(() => {
    if (isDemonstrationMode) return;
    const controller = new AbortController();

    vehicleOwnerApi
      .getProviders({ type: 'mechanic', limit: 20 }, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const payload = res.data?.data || res.data || {};
        const list = Array.isArray(payload.items) ? payload.items : [];
        setLiveMechanics(list);
        if (initialMechanicId && !list.some((m) => m.id === initialMechanicId)) {
          setSelectedMechanicId('');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLiveMechanics([]);
      });

    setLiveLoadingRequests(true);
    setLiveRequestError('');
    vehicleOwnerApi
      .getMechanicRequests({ group: 'active', limit: 20 }, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const payload = res.data?.data || res.data || {};
        const items = Array.isArray(payload.items) ? payload.items : [];
        setLiveActiveRequests(items.map((r) => ({
          ...r,
          status: r.status_label || r.status || 'Unknown',
          vehicle_name: r.vehicle_snapshot
            ? [r.vehicle_snapshot.brand, r.vehicle_snapshot.model, r.vehicle_snapshot.year].filter(Boolean).join(' ') || r.vehicle_snapshot.vehicle_type
            : 'Historical Vehicle',
          mechanic: r.mechanic_snapshot || null,
        })));
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setLiveActiveRequests([]);
        setLiveRequestError(err?.response?.data?.message || 'Unable to load active mechanic requests.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLiveLoadingRequests(false);
      });

    return () => controller.abort();
  }, [isDemonstrationMode, initialMechanicId]);

  useEffect(() => {
    if (isDemonstrationMode && initialMechanicId && DEMO_MECHANICS.some((m) => m.id === initialMechanicId)) {
      setSelectedMechanicId(initialMechanicId);
    }
  }, [isDemonstrationMode, initialMechanicId]);

  useEffect(() => {
    return () => {
      if (imageBlobRef.current) URL.revokeObjectURL(imageBlobRef.current);
    };
  }, []);

  const effectiveActiveRequests = isDemonstrationMode ? activeRequests : liveActiveRequests;
  const currentActiveRequest =
    (initialRequestId ? effectiveActiveRequests.find((r) => r.id === initialRequestId) : null) ||
    effectiveActiveRequests[0] ||
    null;
  const availableMechanics = isDemonstrationMode ? DEMO_MECHANICS : liveMechanics;
  const selectedMechanic = availableMechanics.find((m) => m.id === selectedMechanicId) || null;

  const activeVehicle = useMemo(() => {
    if (vehicleMode === 'manual') return manualVehicle;
    return vehicles.find((v) => v.id === selectedVehicleId) || null;
  }, [vehicleMode, manualVehicle, vehicles, selectedVehicleId]);

  const suitableMechanics = useMemo(() => {
    return availableMechanics.filter((m) => {
      if (activeVehicle && (m.supported_vehicle_types || []).length > 0 && !(m.supported_vehicle_types || []).includes(activeVehicle.vehicle_type)) {
        return false;
      }
      return true;
    });
  }, [availableMechanics, activeVehicle]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3600);
  };

  const handleImageSelect = (file) => {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageError('Only JPG, PNG, and WEBP images are permitted.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('Image file size must not exceed 5 MB.');
      return;
    }
    if (imageBlobRef.current) URL.revokeObjectURL(imageBlobRef.current);
    const url = URL.createObjectURL(file);
    imageBlobRef.current = url;
    setImageError('');
    setBreakdownImage({ url, name: file.name });
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState({
        status: 'error',
        coords: null,
        message: 'Browser geolocation is not supported. Please enter your address manually.',
      });
      return;
    }
    setGeoState({ status: 'loading', coords: null, message: 'Requesting device coordinates…' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoState({
          status: 'granted',
          coords: {
            lat: pos.coords.latitude.toFixed(5),
            lng: pos.coords.longitude.toFixed(5),
          },
          message:
            'Coordinates captured locally. Address geocoding requires Phase 16 Google Maps integration; please also fill in city/address.',
        });
      },
      () => {
        setGeoState({
          status: 'error',
          coords: null,
          message: 'Location permission denied or unavailable. Please enter your location manually.',
        });
      },
      { timeout: 8000 }
    );
  };

  const validateRequest = () => {
    const next = {};
    if (!problemDescription.trim() || problemDescription.trim().length < 10) {
      next.problemDescription = 'Please describe the breakdown (at least 10 characters).';
    }
    if (!address.trim() && !geoState.coords) {
      next.address = 'Please provide a breakdown address or capture current coordinates.';
    }
    if (!city.trim()) {
      next.city = 'City or area is required.';
    }
    if (!contactName.trim()) {
      next.contactName = 'Contact name is required.';
    }
    const cleanPhone = contactPhone.replace(/[\s\-()]+/g, '');
    if (!cleanPhone || !SL_PHONE_REGEX.test(cleanPhone)) {
      next.contactPhone = 'Enter a valid Sri Lankan phone number (e.g. 0771234567).';
    }
    return next;
  };

  const handleReviewSubmit = (e) => {
    e.preventDefault();
    const nextErrors = validateRequest();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setShowReview(true);
  };

  const handleConfirmDemoRequest = () => {
    if (!isDemonstrationMode) {
      setShowReview(false);
      showToast('Live emergency mechanic request submission and dispatch will be integrated in Phase 17.');
      return;
    }
    const vehicleLabel = activeVehicle
      ? `${activeVehicle.nickname ? `${activeVehicle.nickname} (` : ''}${activeVehicle.brand} ${activeVehicle.model} ${activeVehicle.year}${activeVehicle.nickname ? ')' : ''}`
      : 'Manual Vehicle';

    const result = createEmergencyRequest({
      vehicle_id: vehicleMode === 'registered' ? selectedVehicleId : null,
      vehicle_name: vehicleLabel,
      breakdown_category: breakdownCategory,
      problem_description: problemDescription.trim(),
      occurred_when: occurredWhen.trim() || 'Just now',
      vehicle_condition: vehicleCondition,
      urgency,
      notes: notes.trim(),
      location: {
        address: address.trim(),
        city: city.trim(),
        district,
        landmark: landmark.trim(),
        coords: geoState.coords,
      },
      contact: {
        name: contactName.trim(),
        phone: contactPhone.replace(/[\s\-()]+/g, ''),
        notes: contactNotes.trim(),
      },
      mechanic: selectedMechanic
        ? {
            id: selectedMechanic.id,
            name: selectedMechanic.name,
            phone: selectedMechanic.phone,
            callout_fee: selectedMechanic.callout_fee,
          }
        : null,
    });

    if (result?.error) {
      showToast(result.error);
      setShowReview(false);
      return;
    }

    setShowReview(false);
    setActiveTab('active');
    showToast(`Demonstration request ${result.request.reference_no} created (Phase 05.3 preview).`);
  };

  const handleConfirmCancel = () => {
    if (!isDemonstrationMode) {
      setCancelModal({ isOpen: false, reason: '' });
      showToast('Live emergency request cancellation will be integrated in Phase 17.');
      return;
    }
    if (!currentActiveRequest) return;
    cancelEmergencyRequest(currentActiveRequest.id, cancelModal.reason.trim());
    setCancelModal({ isOpen: false, reason: '' });
    showToast('Demonstration emergency request cancelled.');
  };

  return (
    <div className="vo-page">
      {/* Safety Warning Banner */}
      <div
        style={{
          background: '#fef2f2',
          border: '1px solid #fecaca',
          color: '#991b1b',
          borderRadius: '12px',
          padding: '14px 16px',
          fontSize: '0.86rem',
          lineHeight: 1.55,
        }}
        role="alert"
      >
        <strong>Roadside Safety &amp; Phase Notice:</strong> Emergency mechanic dispatch is{' '}
        <strong>not yet operational</strong> in Phase 05.3 (live dispatch &amp; tracking will be
        implemented in Phase 17). If there is fire, smoke, fuel leakage, traffic danger, or injury,
        move to safety and contact emergency services immediately. Do not drive an unsafe vehicle.
      </div>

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

      <div className="vo-page-header">
        <div>
          <h2 className="vo-page-heading">Emergency Assistance</h2>
          <p className="vo-page-desc">
            Prepare an on-spot breakdown assistance request, monitor active status, and preview live tracking layout.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="vo-tabs" role="tablist" aria-label="Emergency Assistance Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'new'}
          className={`vo-tab-btn ${activeTab === 'new' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('new')}
        >
          New Request
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'active'}
          className={`vo-tab-btn ${activeTab === 'active' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('active')}
        >
          Active Request ({activeRequests.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tracking'}
          className={`vo-tab-btn ${activeTab === 'tracking' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('tracking')}
        >
          Live Tracking
        </button>
      </div>

      {/* ── TAB 1: NEW ASSISTANCE REQUEST ──────────────────────────────── */}
      {activeTab === 'new' && (
        currentActiveRequest ? (
          <div className="vo-empty-state">
            <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>
              Active Demonstration Request Already Open ({currentActiveRequest.reference_no})
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.88rem' }}>
              To prevent duplicate requests, only one active demonstration request is permitted at a time.
            </p>
            <button type="button" className="vo-btn vo-btn--primary" onClick={() => setActiveTab('active')}>
              View Active Request
            </button>
          </div>
        ) : !showReview ? (
          <form onSubmit={handleReviewSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }} noValidate>
            {/* 1. Vehicle */}
            <section className="vo-card">
              <div className="vo-card-head">
                <h3 className="vo-card-title">1. Vehicle Information</h3>
              </div>
              <div className="vo-card-body">
                <VehicleSelector
                  vehicles={vehicles}
                  mode={vehicleMode}
                  onModeChange={setVehicleMode}
                  selectedVehicleId={selectedVehicleId}
                  onSelectVehicleId={setSelectedVehicleId}
                  manualVehicle={manualVehicle}
                  onManualChange={setManualVehicle}
                />
              </div>
            </section>

            {/* 2. Breakdown Details */}
            <section className="vo-card">
              <div className="vo-card-head">
                <h3 className="vo-card-title">2. Breakdown Details</h3>
              </div>
              <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="vo-form-grid">
                  <div className="vo-form-field">
                    <label htmlFor="emg-cat">Breakdown Category *</label>
                    <select id="emg-cat" value={breakdownCategory} onChange={(e) => setBreakdownCategory(e.target.value)}>
                      {BREAKDOWN_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>

                  <div className="vo-form-field">
                    <label htmlFor="emg-urgency">Urgency Level</label>
                    <select id="emg-urgency" value={urgency} onChange={(e) => setUrgency(e.target.value)}>
                      <option value="High">High — Immobilised / Urgent</option>
                      <option value="Medium">Medium — Needs Prompt Check</option>
                      <option value="Low">Low — Non-Critical</option>
                    </select>
                  </div>

                  <div className="vo-form-field vo-form-field--full">
                    <label htmlFor="emg-desc">Problem Description *</label>
                    <textarea
                      id="emg-desc"
                      rows={3}
                      value={problemDescription}
                      onChange={(e) => setProblemDescription(e.target.value)}
                      placeholder="Describe what happened (e.g. car stalled at traffic lights and will not crank)..."
                    />
                    {errors.problemDescription && <span className="vo-field-err">{errors.problemDescription}</span>}
                  </div>

                  <div className="vo-form-field">
                    <label htmlFor="emg-when">When did it occur?</label>
                    <input
                      id="emg-when"
                      type="text"
                      value={occurredWhen}
                      onChange={(e) => setOccurredWhen(e.target.value)}
                      placeholder="e.g. 15 minutes ago"
                    />
                  </div>

                  <div className="vo-form-field">
                    <label htmlFor="emg-cond">Vehicle Condition</label>
                    <select id="emg-cond" value={vehicleCondition} onChange={(e) => setVehicleCondition(e.target.value)}>
                      <option value="Cannot drive safely">Cannot drive safely</option>
                      <option value="Engine will not start">Engine will not start</option>
                      <option value="Drivable at low speed">Drivable at low speed</option>
                    </select>
                  </div>

                  <div className="vo-form-field vo-form-field--full">
                    <label>Breakdown Photo (Optional Local Preview)</label>
                    <div className="vo-image-preview-box">
                      {breakdownImage && (
                        <img src={breakdownImage.url} alt={breakdownImage.name} className="vo-image-thumb" />
                      )}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <label className="vo-btn vo-btn--secondary vo-btn--sm" style={{ cursor: 'pointer' }}>
                            {breakdownImage ? 'Replace Photo' : 'Attach Photo'}
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                if (e.target.files?.[0]) handleImageSelect(e.target.files[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {breakdownImage && (
                            <button
                              type="button"
                              className="vo-btn vo-btn--danger vo-btn--sm"
                              onClick={() => {
                                if (imageBlobRef.current) URL.revokeObjectURL(imageBlobRef.current);
                                imageBlobRef.current = null;
                                setBreakdownImage(null);
                              }}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        {imageError && <span className="vo-field-err">{imageError}</span>}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 3. Breakdown Location */}
            <section className="vo-card">
              <div className="vo-card-head">
                <h3 className="vo-card-title">3. Breakdown Location</h3>
                <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={handleUseCurrentLocation}>
                  Use Current Location
                </button>
              </div>
              <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {geoState.message && (
                  <div className={geoState.status === 'error' ? 'vo-field-err' : 'vo-demo-banner'}>
                    <span>
                      {geoState.message}
                      {geoState.coords && ` (Lat: ${geoState.coords.lat}, Lng: ${geoState.coords.lng})`}
                    </span>
                  </div>
                )}

                <div className="vo-form-grid">
                  <div className="vo-form-field vo-form-field--full">
                    <label htmlFor="emg-addr">Street / Road Address *</label>
                    <input
                      id="emg-addr"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g. Near Borella Junction, Baseline Road"
                    />
                    {errors.address && <span className="vo-field-err">{errors.address}</span>}
                  </div>

                  <div className="vo-form-field">
                    <label htmlFor="emg-city">City / Area *</label>
                    <input
                      id="emg-city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Colombo 08"
                    />
                    {errors.city && <span className="vo-field-err">{errors.city}</span>}
                  </div>

                  <div className="vo-form-field">
                    <label htmlFor="emg-district">District</label>
                    <select id="emg-district" value={district} onChange={(e) => setDistrict(e.target.value)}>
                      <option value="Colombo">Colombo</option>
                      <option value="Gampaha">Gampaha</option>
                      <option value="Kandy">Kandy</option>
                      <option value="Galle">Galle</option>
                      <option value="Kurunegala">Kurunegala</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div className="vo-form-field vo-form-field--full">
                    <label htmlFor="emg-landmark">Nearby Landmark (Optional)</label>
                    <input
                      id="emg-landmark"
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="e.g. Opposite petrol station"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 4. Contact Information */}
            <section className="vo-card">
              <div className="vo-card-head">
                <h3 className="vo-card-title">4. Contact Information</h3>
              </div>
              <div className="vo-card-body">
                <div className="vo-form-grid">
                  <div className="vo-form-field">
                    <label htmlFor="emg-cname">Contact Name *</label>
                    <input
                      id="emg-cname"
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                    />
                    {errors.contactName && <span className="vo-field-err">{errors.contactName}</span>}
                  </div>
                  <div className="vo-form-field">
                    <label htmlFor="emg-cphone">Sri Lankan Phone Number *</label>
                    <input
                      id="emg-cphone"
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="0771234567"
                    />
                    {errors.contactPhone && <span className="vo-field-err">{errors.contactPhone}</span>}
                  </div>
                  <div className="vo-form-field vo-form-field--full">
                    <label htmlFor="emg-cnotes">Additional Contact Instructions (Optional)</label>
                    <input
                      id="emg-cnotes"
                      type="text"
                      value={contactNotes}
                      onChange={(e) => setContactNotes(e.target.value)}
                      placeholder="e.g. Call on arrival"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 5. Mechanic Selection */}
            <section className="vo-card">
              <div className="vo-card-head">
                <h3 className="vo-card-title">5. Mechanic Selection (Demonstration Profiles)</h3>
                {selectedMechanic && (
                  <button
                    type="button"
                    className="vo-btn vo-btn--danger vo-btn--sm"
                    onClick={() => setSelectedMechanicId('')}
                  >
                    Remove Selected Mechanic
                  </button>
                )}
              </div>
              <div className="vo-card-body">
                <div className="vo-list">
                  {suitableMechanics.map((m) => {
                    const isSelected = selectedMechanicId === m.id;
                    return (
                      <div
                        key={m.id}
                        className="vo-list-item"
                        style={{
                          borderColor: isSelected ? '#2563eb' : '#e2e8f0',
                          background: isSelected ? '#eff6ff' : '#f8fafc',
                        }}
                      >
                        <div>
                          <div className="vo-list-title">
                            {m.name} {isSelected && <span className="vo-badge vo-badge--green">Selected</span>}
                          </div>
                          <div className="vo-list-sub">
                            {m.service_area} &bull; {m.experience_years} yrs exp &bull;{' '}
                            {typeof m.callout_fee === 'number'
                              ? `Call-out: LKR ${m.callout_fee.toLocaleString()}`
                              : 'Call-out fee not listed'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="vo-btn vo-btn--secondary vo-btn--sm"
                            onClick={() => setDetailsMechanic(m)}
                          >
                            View Profile
                          </button>
                          <button
                            type="button"
                            className={`vo-btn vo-btn--sm ${isSelected ? 'vo-btn--primary' : 'vo-btn--secondary'}`}
                            onClick={() => setSelectedMechanicId(m.id)}
                          >
                            {isSelected ? 'Selected' : 'Select Mechanic'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            <div>
              <button type="submit" className="vo-btn vo-btn--primary">
                Review Assistance Request
              </button>
            </div>
          </form>
        ) : (
          <section className="vo-card">
            <div className="vo-card-head">
              <h3 className="vo-card-title">Review Demonstration Assistance Request</h3>
              <span className="vo-badge vo-badge--amber">Preview Only — Not Real Dispatch</span>
            </div>
            <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                <div>
                  <span className="vo-spec-label">Vehicle</span>
                  <span className="vo-spec-value">
                    {activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model} (${activeVehicle.year})` : 'Manual'}
                  </span>
                </div>
                <div>
                  <span className="vo-spec-label">Breakdown Category</span>
                  <span className="vo-spec-value">{breakdownCategory} ({urgency})</span>
                </div>
                <div>
                  <span className="vo-spec-label">Location</span>
                  <span className="vo-spec-value">{address || 'Coordinates only'}, {city}, {district}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Contact</span>
                  <span className="vo-spec-value">{contactName} ({contactPhone})</span>
                </div>
                <div>
                  <span className="vo-spec-label">Selected Mechanic</span>
                  <span className="vo-spec-value">
                    {selectedMechanic ? `${selectedMechanic.name} (Not yet accepted)` : 'No preference selected'}
                  </span>
                </div>
                <div>
                  <span className="vo-spec-label">Listed Call-Out Fee</span>
                  <span className="vo-spec-value">
                    {selectedMechanic?.callout_fee
                      ? `LKR ${selectedMechanic.callout_fee.toLocaleString()}`
                      : 'Not specified'}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button type="button" className="vo-btn vo-btn--secondary" onClick={() => setShowReview(false)}>
                  Edit Request
                </button>
                <button type="button" className="vo-btn vo-btn--primary" onClick={handleConfirmDemoRequest}>
                  Create Demonstration Request
                </button>
              </div>
            </div>
          </section>
        )
      )}

      {/* ── TAB 2: ACTIVE REQUEST ──────────────────────────────────────── */}
      {activeTab === 'active' && (
        !isDemonstrationMode && liveLoadingRequests ? (
          <div className="vo-empty-state">Loading active mechanic requests from Firestore...</div>
        ) : !isDemonstrationMode && liveRequestError ? (
          <div className="vo-empty-state" role="alert">
            <p style={{ margin: '0 0 12px', color: '#b91c1c' }}>{liveRequestError}</p>
          </div>
        ) : !currentActiveRequest ? (
          <div className="vo-empty-state">
            <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No Active Emergency Request</h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.88rem' }}>
              {isDemonstrationMode
                ? 'You do not have an active roadside assistance request in this session.'
                : 'You do not have any active emergency mechanic requests in Firestore.'}
            </p>
            <button type="button" className="vo-btn vo-btn--primary" onClick={() => setActiveTab('new')}>
              Start New Request
            </button>
          </div>
        ) : (
          <section className="vo-card">
            {effectiveActiveRequests.length > 1 && (
              <div className="vo-demo-banner" role="note" style={{ margin: '12px 16px 0' }}>
                <span>
                  <strong>Multiple Active Requests ({effectiveActiveRequests.length}):</strong> Displaying{' '}
                  {currentActiveRequest.reference_no || currentActiveRequest.id}. Inspect all active
                  requests in My Activities &rarr; Mechanic Requests.
                </span>
              </div>
            )}
            <div className="vo-card-head">
              <div>
                <h3 className="vo-card-title">
                  Active Request — {currentActiveRequest.reference_no || currentActiveRequest.id}
                </h3>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  Created: {currentActiveRequest.created_at} {isDemonstrationMode ? '(Demonstration Record)' : ''}
                </span>
              </div>
              <span className="vo-badge vo-badge--amber">{currentActiveRequest.status}</span>
            </div>
            <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                <div>
                  <span className="vo-spec-label">Vehicle</span>
                  <span className="vo-spec-value">{currentActiveRequest.vehicle_name}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Breakdown</span>
                  <span className="vo-spec-value">{currentActiveRequest.breakdown_category}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Location</span>
                  <span className="vo-spec-value">
                    {currentActiveRequest.location.address}, {currentActiveRequest.location.city}
                  </span>
                </div>
                <div>
                  <span className="vo-spec-label">Mechanic</span>
                  <span className="vo-spec-value">
                    {currentActiveRequest.mechanic?.name || 'Awaiting assignment'}
                  </span>
                </div>
              </div>

              {/* Progress Timeline */}
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Request Status States
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {REQUEST_STATES.slice(0, 6).map((st) => (
                    <span
                      key={st}
                      className={`vo-badge ${currentActiveRequest.status === st ? 'vo-badge--blue' : 'vo-badge--slate'}`}
                    >
                      {st}
                    </span>
                  ))}
                </div>
              </div>

              {/* Developer-only status preview (excluded from production builds and when demo mode is off) */}
              {import.meta.env.DEV && isDemonstrationMode && (
                <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '10px', padding: '12px' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569', marginBottom: '6px' }}>
                    Development-Only UI Status Preview (In production, only mechanics/backend advance request states)
                  </div>
                  <select
                    className="vo-select"
                    value={currentActiveRequest.status}
                    onChange={(e) => previewEmergencyStatus(currentActiveRequest.id, e.target.value)}
                    aria-label="Developer preview request status"
                  >
                    {REQUEST_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <button type="button" className="vo-btn vo-btn--primary vo-btn--sm" onClick={() => setActiveTab('tracking')}>
                  View Live Tracking
                </button>
                {currentActiveRequest.mechanic && (
                  <button
                    type="button"
                    className="vo-btn vo-btn--secondary vo-btn--sm"
                    onClick={() =>
                      setDetailsMechanic(
                        DEMO_MECHANICS.find((m) => m.id === currentActiveRequest.mechanic.id) || null
                      )
                    }
                  >
                    View Mechanic Details
                  </button>
                )}
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary vo-btn--sm"
                  onClick={() => navigate(`/vehicle-owner/messages-support?requestId=${encodeURIComponent(currentActiveRequest.id)}`)}
                >
                  Contact Mechanic
                </button>
                {isEmergencyRequestCancellable(currentActiveRequest.status) && (
                  <button
                    type="button"
                    className="vo-btn vo-btn--danger vo-btn--sm"
                    onClick={() => setCancelModal({ isOpen: true, reason: '' })}
                  >
                    Cancel Request
                  </button>
                )}
              </div>
            </div>
          </section>
        )
      )}

      {/* ── TAB 3: LIVE TRACKING ───────────────────────────────────────── */}
      {activeTab === 'tracking' && (
        <section className="vo-card">
          <div className="vo-card-head">
            <h3 className="vo-card-title">Live Mechanic Tracking</h3>
            <span className="vo-badge vo-badge--amber">Unavailable — Pending Phases 16 &amp; 17</span>
          </div>
          <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div
              style={{
                minHeight: '240px',
                borderRadius: '12px',
                border: '2px dashed #cbd5e1',
                background: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '24px',
                textAlign: 'center',
                gap: '8px',
              }}
            >
              <div style={{ fontWeight: 800, color: '#0f172a' }}>
                Live GPS Tracking Not Yet Available
              </div>
              <p style={{ margin: 0, maxWidth: '480px', fontSize: '0.86rem', color: '#64748b', lineHeight: 1.55 }}>
                Google Maps rendering (Phase 16) and real-time mechanic GPS location updates (Phase 17)
                are not yet integrated. No simulated GPS coordinates or arrival estimates are displayed.
              </p>
            </div>

            {currentActiveRequest && (
              <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                <div>
                  <span className="vo-spec-label">Request Reference</span>
                  <span className="vo-spec-value">{currentActiveRequest.reference_no}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Status</span>
                  <span className="vo-spec-value">{currentActiveRequest.status}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Estimated Arrival</span>
                  <span className="vo-spec-value">Unavailable (Pending Phase 17)</span>
                </div>
                <div>
                  <span className="vo-spec-label">Distance Remaining</span>
                  <span className="vo-spec-value">Unavailable (Pending Phase 16)</span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Mechanic Details Modal */}
      <ProviderDetailsModal
        provider={detailsMechanic}
        onClose={() => setDetailsMechanic(null)}
      />

      {/* Cancel Request Confirmation Modal */}
      {cancelModal.isOpen && (
        <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cancel-emg-title">
          <div className="vo-modal vo-modal--sm">
            <div className="vo-modal-head">
              <h2 id="cancel-emg-title" className="vo-modal-title">Cancel Assistance Request</h2>
              <button
                type="button"
                className="vo-modal-close"
                onClick={() => setCancelModal({ isOpen: false, reason: '' })}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155', lineHeight: 1.5 }}>
                Confirm cancellation of demonstration request{' '}
                <strong>{currentActiveRequest?.reference_no}</strong>. This updates only your local
                frontend session state.
              </p>
              <div className="vo-form-field">
                <label htmlFor="cancel-reason">Reason (Optional)</label>
                <input
                  id="cancel-reason"
                  type="text"
                  value={cancelModal.reason}
                  onChange={(e) => setCancelModal((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="e.g. Issue resolved / No longer needed"
                />
              </div>
            </div>
            <div className="vo-modal-foot">
              <button
                type="button"
                className="vo-btn vo-btn--secondary"
                onClick={() => setCancelModal({ isOpen: false, reason: '' })}
              >
                Keep Request
              </button>
              <button type="button" className="vo-btn vo-btn--danger-solid" onClick={handleConfirmCancel}>
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
