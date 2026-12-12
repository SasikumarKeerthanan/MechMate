import React, { useState, useEffect, useRef } from 'react';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import {
  VEHICLE_TYPES,
  FUEL_TYPES,
  TRANSMISSION_TYPES,
  VEHICLE_BRANDS_BY_TYPE,
  VEHICLE_MODELS_BY_BRAND,
} from '../../services/vehicleOwnerDemoData';

const MAX_YEAR = new Date().getFullYear() + 1;
// Permits Sri Lankan plates (e.g., WP-CAB-4819, CAB-4819, 64-1234, 19-1234, WP CAA 1234)
const SL_PLATE_REGEX = /^[A-Za-z0-9][A-Za-z0-9\s\-]{2,14}$/;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export default function VehicleFormModal({
  isOpen,
  mode = 'add',
  initialVehicle = null,
  existingVehicles = [],
  onSave,
  onClose,
}) {
  const { isDemonstrationMode, vehicleReferenceData } = useVehicleOwner();
  const refTypes = vehicleReferenceData?.vehicle_types?.length ? vehicleReferenceData.vehicle_types : VEHICLE_TYPES;
  const refBrandsByType = Object.keys(vehicleReferenceData?.brands_by_type || {}).length
    ? vehicleReferenceData.brands_by_type
    : VEHICLE_BRANDS_BY_TYPE;
  const refModelsByBrand = Object.keys(vehicleReferenceData?.models_by_brand || {}).length
    ? vehicleReferenceData.models_by_brand
    : VEHICLE_MODELS_BY_BRAND;
  const refFuelTypes = vehicleReferenceData?.fuel_types?.length ? vehicleReferenceData.fuel_types : FUEL_TYPES;
  const refTransmissionTypes = vehicleReferenceData?.transmission_types?.length
    ? vehicleReferenceData.transmission_types
    : TRANSMISSION_TYPES;

  const [form, setForm] = useState({
    vehicle_type: 'Car',
    brand: 'Toyota',
    model: 'Corolla Axio',
    year: String(new Date().getFullYear()),
    fuel_type: 'Petrol',
    transmission_type: 'Automatic',
    nickname: '',
    registration_number: '',
    mileage: '',
    color: '',
    image_url: null,
    notes: '',
    is_default: false,
  });
  const [errors, setErrors] = useState({});
  const [imageError, setImageError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const [removeImageFlag, setRemoveImageFlag] = useState(false);
  const pendingBlobUrlRef = useRef(null);
  const pendingFileRef = useRef(null);
  const firstInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    if (mode === 'edit' && initialVehicle) {
      setForm({
        vehicle_type: initialVehicle.vehicle_type || 'Car',
        brand: initialVehicle.brand || 'Toyota',
        model: initialVehicle.model || 'Other',
        year: String(initialVehicle.year || new Date().getFullYear()),
        fuel_type: initialVehicle.fuel_type || 'Petrol',
        transmission_type: initialVehicle.transmission_type || 'Automatic',
        nickname: initialVehicle.nickname || '',
        registration_number: initialVehicle.registration_number || '',
        mileage: initialVehicle.mileage !== null && initialVehicle.mileage !== undefined
          ? String(initialVehicle.mileage)
          : '',
        color: initialVehicle.color || '',
        image_url: initialVehicle.image_url || null,
        notes: initialVehicle.notes || '',
        is_default: Boolean(initialVehicle.is_default),
      });
    } else {
      const defaultBrands = VEHICLE_BRANDS_BY_TYPE.Car || ['Toyota'];
      const defaultBrand = defaultBrands[0];
      const defaultModels = VEHICLE_MODELS_BY_BRAND[defaultBrand] || ['Other'];
      setForm({
        vehicle_type: 'Car',
        brand: defaultBrand,
        model: defaultModels[0],
        year: String(new Date().getFullYear()),
        fuel_type: 'Petrol',
        transmission_type: 'Automatic',
        nickname: '',
        registration_number: '',
        mileage: '',
        color: '',
        image_url: null,
        notes: '',
        is_default: existingVehicles.length === 0,
      });
    }
    setErrors({});
    setImageError('');
    setSubmitError('');
    setSaving(false);
    setRemoveImageFlag(false);
    pendingBlobUrlRef.current = null;
    pendingFileRef.current = null;

    setTimeout(() => {
      firstInputRef.current?.focus();
    }, 30);
  }, [isOpen, mode, initialVehicle, existingVehicles.length]);

  if (!isOpen) return null;

  const availableBrands = refBrandsByType[form.vehicle_type] || ['Other'];
  const availableModels = refModelsByBrand[form.brand] || ['Other'];

  const handleTypeChange = (nextType) => {
    const brands = refBrandsByType[nextType] || ['Other'];
    const nextBrand = brands[0];
    const models = refModelsByBrand[nextBrand] || ['Other'];
    setForm((prev) => ({
      ...prev,
      vehicle_type: nextType,
      brand: nextBrand,
      model: models[0],
    }));
    setErrors((prev) => ({ ...prev, vehicle_type: undefined, brand: undefined, model: undefined }));
  };

  const handleBrandChange = (nextBrand) => {
    const models = refModelsByBrand[nextBrand] || ['Other'];
    setForm((prev) => ({
      ...prev,
      brand: nextBrand,
      model: models[0],
    }));
    setErrors((prev) => ({ ...prev, brand: undefined, model: undefined }));
  };

  const handleImageSelect = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageError('Only JPG, PNG, and WEBP images are supported.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('Image file size must not exceed 5 MB.');
      return;
    }

    if (pendingBlobUrlRef.current) {
      URL.revokeObjectURL(pendingBlobUrlRef.current);
    }

    const previewUrl = URL.createObjectURL(file);
    pendingBlobUrlRef.current = previewUrl;
    pendingFileRef.current = file;
    setRemoveImageFlag(false);
    setImageError('');
    setForm((prev) => ({ ...prev, image_url: previewUrl }));
  };

  const handleRemoveImage = () => {
    if (pendingBlobUrlRef.current) {
      URL.revokeObjectURL(pendingBlobUrlRef.current);
      pendingBlobUrlRef.current = null;
    }
    pendingFileRef.current = null;
    setRemoveImageFlag(true);
    setImageError('');
    setForm((prev) => ({ ...prev, image_url: null }));
  };

  const handleCancel = () => {
    if (pendingBlobUrlRef.current) {
      URL.revokeObjectURL(pendingBlobUrlRef.current);
      pendingBlobUrlRef.current = null;
    }
    pendingFileRef.current = null;
    onClose();
  };

  const normalizedReg = form.registration_number.trim().toUpperCase();
  const hasDuplicateReg =
    normalizedReg !== '' &&
    existingVehicles.some(
      (v) =>
        v.id !== initialVehicle?.id &&
        String(v.registration_number || '').trim().toUpperCase() === normalizedReg
    );

  const validate = () => {
    const next = {};
    if (!form.vehicle_type) next.vehicle_type = 'Vehicle type is required.';
    if (!form.brand) next.brand = 'Brand is required.';
    if (!form.model) next.model = 'Model is required.';

    const yr = Number(form.year);
    if (!form.year || !Number.isInteger(yr) || yr < 1950 || yr > MAX_YEAR) {
      next.year = `Enter a valid year between 1950 and ${MAX_YEAR}.`;
    }

    if (!form.fuel_type) next.fuel_type = 'Fuel type is required.';
    if (!form.transmission_type) next.transmission_type = 'Transmission type is required.';

    if (form.registration_number.trim() !== '' && !SL_PLATE_REGEX.test(form.registration_number.trim())) {
      next.registration_number = 'Enter a valid registration number (e.g. WP-CAB-4819 or 64-1234).';
    }

    if (form.mileage.trim() !== '') {
      const m = Number(form.mileage);
      if (Number.isNaN(m) || m < 0) {
        next.mileage = 'Mileage must be 0 or greater.';
      }
    }

    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setSubmitError('');
    const selectedFile = pendingFileRef.current;
    try {
      await onSave({
        vehicle_type: form.vehicle_type,
        brand: form.brand,
        model: form.model,
        year: Number(form.year),
        fuel_type: form.fuel_type,
        transmission_type: form.transmission_type,
        nickname: form.nickname.trim(),
        registration_number: normalizedReg,
        mileage: form.mileage.trim() !== '' ? Number(form.mileage) : null,
        color: form.color.trim(),
        image_url: form.image_url,
        imageFile: selectedFile,
        removeImage: removeImageFlag && !selectedFile,
        notes: form.notes.trim(),
        is_default: form.is_default,
      });
      pendingBlobUrlRef.current = null;
      pendingFileRef.current = null;
      onClose();
    } catch (err) {
      setSubmitError(err?.response?.data?.message || err?.message || 'Unable to save vehicle.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vehicle-modal-title">
      <div className="vo-modal">
        <div className="vo-modal-head">
          <h2 id="vehicle-modal-title" className="vo-modal-title">
            {mode === 'edit' ? 'Edit Vehicle' : 'Add Vehicle'}
            {isDemonstrationMode ? ' (Demonstration)' : ''}
          </h2>
          <button type="button" className="vo-modal-close" onClick={handleCancel} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="vo-modal-body">
            <div className="vo-form-grid">
              <div className="vo-form-field">
                <label htmlFor="vf-type">Vehicle Type *</label>
                <select
                  ref={firstInputRef}
                  id="vf-type"
                  value={form.vehicle_type}
                  onChange={(e) => handleTypeChange(e.target.value)}
                >
                  {refTypes.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                {errors.vehicle_type && <span className="vo-field-err">{errors.vehicle_type}</span>}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-brand">Brand *</label>
                <select
                  id="vf-brand"
                  value={form.brand}
                  onChange={(e) => handleBrandChange(e.target.value)}
                >
                  {availableBrands.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
                {errors.brand && <span className="vo-field-err">{errors.brand}</span>}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-model">Model *</label>
                <select
                  id="vf-model"
                  value={form.model}
                  onChange={(e) => setForm((p) => ({ ...p, model: e.target.value }))}
                >
                  {availableModels.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                {errors.model && <span className="vo-field-err">{errors.model}</span>}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-year">Manufacturing Year *</label>
                <input
                  id="vf-year"
                  type="number"
                  min={1950}
                  max={MAX_YEAR}
                  value={form.year}
                  onChange={(e) => setForm((p) => ({ ...p, year: e.target.value }))}
                />
                {errors.year && <span className="vo-field-err">{errors.year}</span>}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-fuel">Fuel Type *</label>
                <select
                  id="vf-fuel"
                  value={form.fuel_type}
                  onChange={(e) => setForm((p) => ({ ...p, fuel_type: e.target.value }))}
                >
                  {refFuelTypes.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                {errors.fuel_type && <span className="vo-field-err">{errors.fuel_type}</span>}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-trans">Transmission Type *</label>
                <select
                  id="vf-trans"
                  value={form.transmission_type}
                  onChange={(e) => setForm((p) => ({ ...p, transmission_type: e.target.value }))}
                >
                  {refTransmissionTypes.map((tr) => (
                    <option key={tr} value={tr}>{tr}</option>
                  ))}
                </select>
                {errors.transmission_type && <span className="vo-field-err">{errors.transmission_type}</span>}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-nickname">Vehicle Nickname (Optional)</label>
                <input
                  id="vf-nickname"
                  type="text"
                  value={form.nickname}
                  onChange={(e) => setForm((p) => ({ ...p, nickname: e.target.value }))}
                  placeholder="e.g. Daily Commuter"
                />
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-reg">Registration Number (Optional)</label>
                <input
                  id="vf-reg"
                  type="text"
                  value={form.registration_number}
                  onChange={(e) => setForm((p) => ({ ...p, registration_number: e.target.value }))}
                  placeholder="e.g. WP-CAB-4819"
                />
                {errors.registration_number && (
                  <span className="vo-field-err">{errors.registration_number}</span>
                )}
                {!errors.registration_number && hasDuplicateReg && (
                  <span className="vo-field-warn">
                    Warning: Another vehicle in your list already uses this registration number.
                  </span>
                )}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-mileage">Current Mileage (km, Optional)</label>
                <input
                  id="vf-mileage"
                  type="number"
                  min={0}
                  value={form.mileage}
                  onChange={(e) => setForm((p) => ({ ...p, mileage: e.target.value }))}
                  placeholder="e.g. 64200"
                />
                {errors.mileage && <span className="vo-field-err">{errors.mileage}</span>}
              </div>

              <div className="vo-form-field">
                <label htmlFor="vf-color">Vehicle Colour (Optional)</label>
                <input
                  id="vf-color"
                  type="text"
                  value={form.color}
                  onChange={(e) => setForm((p) => ({ ...p, color: e.target.value }))}
                  placeholder="e.g. Pearl White"
                />
              </div>

              <div className="vo-form-field vo-form-field--full">
                <label>Vehicle Image (Local Preview Only)</label>
                <div className="vo-image-preview-box">
                  {form.image_url ? (
                    <img
                      src={form.image_url}
                      alt={form.nickname || `${form.brand} ${form.model}`}
                      className="vo-image-thumb"
                    />
                  ) : (
                    <div
                      style={{
                        width: '96px',
                        height: '68px',
                        borderRadius: '8px',
                        background: '#e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.75rem',
                        color: '#64748b',
                        fontWeight: 600,
                      }}
                    >
                      No Image
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <label className="vo-btn vo-btn--secondary vo-btn--sm" style={{ cursor: 'pointer' }}>
                        {form.image_url ? 'Replace Image' : 'Select Image'}
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp"
                          style={{ display: 'none' }}
                          onChange={handleImageSelect}
                        />
                      </label>
                      {form.image_url && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--danger vo-btn--sm"
                          onClick={handleRemoveImage}
                        >
                          Remove Image
                        </button>
                      )}
                    </div>
                    <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      JPG, PNG, or WEBP up to 5 MB. Previewed locally in browser only.
                    </span>
                    {imageError && <span className="vo-field-err">{imageError}</span>}
                  </div>
                </div>
              </div>

              <div className="vo-form-field vo-form-field--full">
                <label htmlFor="vf-notes">Additional Notes (Optional)</label>
                <textarea
                  id="vf-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Service reminders, modifications, or notes..."
                />
              </div>

              <div className="vo-form-field vo-form-field--full">
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    textTransform: 'none',
                    fontSize: '0.86rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.is_default}
                    onChange={(e) => setForm((p) => ({ ...p, is_default: e.target.checked }))}
                    style={{ width: '16px', height: '16px' }}
                  />
                  Set as default vehicle
                </label>
              </div>
            </div>
          </div>

          <div className="vo-modal-foot">
            {submitError && (
              <span className="vo-field-err" style={{ marginRight: 'auto' }}>
                {submitError}
              </span>
            )}
            <button type="button" className="vo-btn vo-btn--secondary" onClick={handleCancel} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="vo-btn vo-btn--primary" disabled={saving}>
              {saving ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Save Vehicle'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
