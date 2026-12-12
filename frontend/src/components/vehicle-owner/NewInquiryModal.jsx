import React, { useEffect, useMemo, useState } from 'react';
import { vehicleOwnerApi } from '../../api/services';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import {
  DEMO_MECHANICS,
  DEMO_SERVICE_CENTRES,
  DEMO_SHOPS,
} from '../../services/vehicleOwnerDemoData';
import VehicleSelector from './VehicleSelector';

const ALLOWED_ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB

const PROVIDER_CATEGORIES = [
  { value: 'shop', label: 'Spare Part Shop Owner' },
  { value: 'garage', label: 'Service Centre / Garage Owner' },
  { value: 'mechanic', label: 'Mechanic' },
];

export default function NewInquiryModal({
  isOpen,
  initialContext,
  vehicles = [],
  onClose,
  onSubmit,
}) {
  const { isDemonstrationMode } = useVehicleOwner();
  const [providerType, setProviderType] = useState('shop');
  const [providerId, setProviderId] = useState('');
  const [liveProviders, setLiveProviders] = useState([]);
  const [liveProvidersLoading, setLiveProvidersLoading] = useState(false);
  const [subject, setSubject] = useState('');
  const [relatedLabel, setRelatedLabel] = useState('');
  const [message, setMessage] = useState('');

  const [vehicleMode, setVehicleMode] = useState('none');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [manualVehicle, setManualVehicle] = useState({
    vehicle_type: 'Car',
    brand: 'Toyota',
    model: 'Corolla Axio',
    year: String(new Date().getFullYear()),
    fuel_type: 'Petrol',
    transmission: 'Automatic',
  });

  const [attachment, setAttachment] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const providersForType = useMemo(() => {
    if (!isDemonstrationMode) return liveProviders;
    if (providerType === 'shop') return DEMO_SHOPS;
    if (providerType === 'garage') return DEMO_SERVICE_CENTRES;
    return DEMO_MECHANICS;
  }, [isDemonstrationMode, liveProviders, providerType]);

  useEffect(() => {
    if (!isOpen || isDemonstrationMode) return;
    const controller = new AbortController();
    setLiveProvidersLoading(true);
    vehicleOwnerApi
      .getProviders({ type: providerType, limit: 20 }, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const payload = res.data?.data || res.data || {};
        const items = Array.isArray(payload.items) ? payload.items : [];
        setLiveProviders(items);
        if (initialContext?.providerId && items.some((p) => p.id === initialContext.providerId)) {
          setProviderId(initialContext.providerId);
        } else if (!providerId || !items.some((p) => p.id === providerId)) {
          setProviderId(items[0]?.id || '');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLiveProviders([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLiveProvidersLoading(false);
      });
    return () => controller.abort();
  }, [isOpen, isDemonstrationMode, providerType, initialContext]);

  useEffect(() => {
    if (!isOpen) return;
    const type = initialContext?.providerType || 'shop';
    setProviderType(type);

    if (isDemonstrationMode) {
      const list =
        type === 'shop' ? DEMO_SHOPS : type === 'garage' ? DEMO_SERVICE_CENTRES : DEMO_MECHANICS;
      const matched = list.find((p) => p.id === initialContext?.providerId);
      setProviderId(matched ? matched.id : list[0]?.id || '');
    } else {
      setProviderId(initialContext?.providerId || '');
    }

    setSubject(initialContext?.subject || '');
    setRelatedLabel(initialContext?.related_label || '');
    setMessage(initialContext?.message || '');

    if (initialContext?.vehicle_id && vehicles.some((v) => v.id === initialContext.vehicle_id)) {
      setVehicleMode('registered');
      setSelectedVehicleId(initialContext.vehicle_id);
    } else {
      setVehicleMode('none');
      setSelectedVehicleId(vehicles[0]?.id || '');
    }

    setAttachment(null);
    setErrors({});
    setSubmitting(false);
  }, [isOpen, initialContext, vehicles]);

  if (!isOpen) return null;

  const selectedProvider = providersForType.find((p) => p.id === providerId) || null;
  const providerDisplayName =
    selectedProvider?.business_name || selectedProvider?.name || 'Selected Provider';

  const handleTypeChange = (nextType) => {
    setProviderType(nextType);
    if (isDemonstrationMode) {
      const list =
        nextType === 'shop' ? DEMO_SHOPS : nextType === 'garage' ? DEMO_SERVICE_CENTRES : DEMO_MECHANICS;
      setProviderId(list[0]?.id || '');
    } else {
      setProviderId('');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_ATTACHMENT_TYPES.includes(file.type)) {
      setErrors((prev) => ({
        ...prev,
        attachment: 'Unsupported file type. Only JPG, PNG, WEBP, or PDF files are allowed.',
      }));
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setErrors((prev) => ({
        ...prev,
        attachment: 'Attachment must be 2 MB or smaller.',
      }));
      return;
    }
    setErrors((prev) => ({ ...prev, attachment: '' }));
    setAttachment({
      name: file.name,
      size_label: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      type: file.type,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = {};
    if (!providerId || !selectedProvider) {
      nextErrors.providerId = 'Please select a valid demonstration provider.';
    }
    if (!subject.trim() || subject.trim().length < 4) {
      nextErrors.subject = 'Please enter a meaningful subject (at least 4 characters).';
    }
    if (!message.trim() || message.trim().length < 10) {
      nextErrors.message = 'Please enter a message of at least 10 characters.';
    } else if (message.trim().length > 1000) {
      nextErrors.message = 'Message cannot exceed 1000 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    let vehicleLabel = '';
    let resolvedVehicleId = null;
    if (vehicleMode === 'registered') {
      const v = vehicles.find((item) => item.id === selectedVehicleId);
      if (v) {
        resolvedVehicleId = v.id;
        vehicleLabel = `${v.brand} ${v.model} (${v.year})`;
      }
    } else if (vehicleMode === 'manual') {
      vehicleLabel = `${manualVehicle.brand} ${manualVehicle.model} (${manualVehicle.year})`;
    }

    setSubmitting(true);
    const result = onSubmit({
      provider_id: selectedProvider.id,
      provider_name: providerDisplayName,
      provider_type: providerType,
      subject,
      related_type: initialContext?.related_type || null,
      related_id: initialContext?.related_id || null,
      related_label: relatedLabel,
      vehicle_id: resolvedVehicleId,
      vehicle_label: vehicleLabel,
      message,
      attachment,
    });
    setSubmitting(false);

    if (result?.error) {
      setErrors({ form: result.error });
    }
  };

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-inq-title">
      <div className="vo-modal" style={{ maxWidth: '660px' }}>
        <div className="vo-modal-head">
          <div>
            <h2 id="new-inq-title" className="vo-modal-title">New Provider Inquiry</h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Demonstration Mode — Messages are stored locally in this session and not sent to live providers.
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {errors.form && <div className="vo-error-text">{errors.form}</div>}

          <div className="vo-form-grid" style={{ gap: '10px' }}>
            <div className="vo-field">
              <label className="vo-label" htmlFor="inq-type">Provider Category *</label>
              <select
                id="inq-type"
                className="vo-select"
                value={providerType}
                onChange={(e) => handleTypeChange(e.target.value)}
              >
                {PROVIDER_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>

            <div className="vo-field">
              <label className="vo-label" htmlFor="inq-provider">Select Provider *</label>
              <select
                id="inq-provider"
                className="vo-select"
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
              >
                {providersForType.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.business_name || p.name} ({p.city})
                  </option>
                ))}
              </select>
              {errors.providerId && <span className="vo-error-text">{errors.providerId}</span>}
            </div>
          </div>

          <div className="vo-field">
            <label className="vo-label" htmlFor="inq-subject">Inquiry Subject *</label>
            <input
              id="inq-subject"
              className="vo-input"
              placeholder="e.g. Stock availability for front brake pads"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={120}
            />
            {errors.subject && <span className="vo-error-text">{errors.subject}</span>}
          </div>

          <div className="vo-field">
            <label className="vo-label" htmlFor="inq-related">Related Spare Part / Service / Booking (Optional)</label>
            <input
              id="inq-related"
              className="vo-input"
              placeholder="e.g. Denso Ceramic Front Brake Pad Set or Booking #BK-DEMO-1001"
              value={relatedLabel}
              onChange={(e) => setRelatedLabel(e.target.value)}
              maxLength={120}
            />
          </div>

          <div>
            <span className="vo-label" style={{ display: 'block', marginBottom: '6px' }}>
              Related Vehicle (Optional)
            </span>
            <VehicleSelector
              vehicles={vehicles}
              mode={vehicleMode}
              onModeChange={setVehicleMode}
              selectedVehicleId={selectedVehicleId}
              onSelectVehicleId={setSelectedVehicleId}
              manualVehicle={manualVehicle}
              onManualChange={setManualVehicle}
              allowNone={true}
            />
          </div>

          <div className="vo-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="vo-label" htmlFor="inq-message">Inquiry Message *</label>
              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                {message.length} / 1000 characters
              </span>
            </div>
            <textarea
              id="inq-message"
              className="vo-textarea"
              rows={4}
              placeholder="Describe your question clearly..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={1000}
            />
            {errors.message && <span className="vo-error-text">{errors.message}</span>}
          </div>

          <div className="vo-field">
            <label className="vo-label" htmlFor="inq-attach">Attachment Preview (Optional — JPG, PNG, WEBP, PDF ≤ 2 MB)</label>
            <input
              id="inq-attach"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              onChange={handleFileChange}
            />
            {errors.attachment && <span className="vo-error-text">{errors.attachment}</span>}
            {attachment && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', fontSize: '0.82rem', color: '#334155' }}>
                <span>Attached (Demo): <strong>{attachment.name}</strong> ({attachment.size_label})</span>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary vo-btn--sm"
                  onClick={() => setAttachment(null)}
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <div className="vo-modal-foot" style={{ padding: 0, borderTop: 'none' }}>
            <button type="button" className="vo-btn vo-btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="vo-btn vo-btn--primary" disabled={submitting}>
              {submitting ? 'Sending...' : 'Send Inquiry (Demo)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
