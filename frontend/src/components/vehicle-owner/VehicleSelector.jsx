import React from 'react';
import {
  VEHICLE_TYPES,
  FUEL_TYPES,
  TRANSMISSION_TYPES,
  VEHICLE_BRANDS_BY_TYPE,
  VEHICLE_MODELS_BY_BRAND,
} from '../../services/vehicleOwnerDemoData';

const MAX_YEAR = new Date().getFullYear() + 1;

export default function VehicleSelector({
  vehicles = [],
  mode, // 'registered' | 'manual' | 'none'
  onModeChange,
  selectedVehicleId,
  onSelectVehicleId,
  manualVehicle,
  onManualChange,
  allowNone = false,
  errors = {},
}) {
  const availableBrands = VEHICLE_BRANDS_BY_TYPE[manualVehicle.vehicle_type] || ['Other'];
  const availableModels = VEHICLE_MODELS_BY_BRAND[manualVehicle.brand] || ['Other'];

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) || null;

  const handleManualType = (nextType) => {
    const brands = VEHICLE_BRANDS_BY_TYPE[nextType] || ['Other'];
    const nextBrand = brands[0];
    const models = VEHICLE_MODELS_BY_BRAND[nextBrand] || ['Other'];
    onManualChange({
      ...manualVehicle,
      vehicle_type: nextType,
      brand: nextBrand,
      model: models[0],
    });
  };

  const handleManualBrand = (nextBrand) => {
    const models = VEHICLE_MODELS_BY_BRAND[nextBrand] || ['Other'];
    onManualChange({
      ...manualVehicle,
      brand: nextBrand,
      model: models[0],
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button
          type="button"
          className={`vo-btn vo-btn--sm ${mode === 'registered' ? 'vo-btn--primary' : 'vo-btn--secondary'}`}
          onClick={() => onModeChange('registered')}
          disabled={vehicles.length === 0}
        >
          Registered Vehicle ({vehicles.length})
        </button>
        <button
          type="button"
          className={`vo-btn vo-btn--sm ${mode === 'manual' ? 'vo-btn--primary' : 'vo-btn--secondary'}`}
          onClick={() => onModeChange('manual')}
        >
          Enter Vehicle Manually
        </button>
        {allowNone && (
          <button
            type="button"
            className={`vo-btn vo-btn--sm ${mode === 'none' ? 'vo-btn--primary' : 'vo-btn--secondary'}`}
            onClick={() => onModeChange('none')}
          >
            Search Without Vehicle
          </button>
        )}
      </div>

      {mode === 'registered' && (
        <div>
          {vehicles.length === 0 ? (
            <div className="vo-empty-state" style={{ padding: '18px' }}>
              No registered vehicles available. Switch to <strong>Enter Vehicle Manually</strong>.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="vo-form-field">
                <label htmlFor="vs-registered">Select Registered Vehicle</label>
                <select
                  id="vs-registered"
                  value={selectedVehicleId}
                  onChange={(e) => onSelectVehicleId(e.target.value)}
                >
                  {[...vehicles]
                    .sort((a, b) => Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)))
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nickname ? `${v.nickname} — ` : ''}
                        {v.brand} {v.model} ({v.year})
                        {v.is_default ? ' [Default]' : ''}
                      </option>
                    ))}
                </select>
              </div>

              {selectedVehicle && (
                <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
                  <div>
                    <span className="vo-spec-label">Type</span>
                    <span className="vo-spec-value">{selectedVehicle.vehicle_type}</span>
                  </div>
                  <div>
                    <span className="vo-spec-label">Brand &amp; Model</span>
                    <span className="vo-spec-value">{selectedVehicle.brand} {selectedVehicle.model}</span>
                  </div>
                  <div>
                    <span className="vo-spec-label">Year / Fuel</span>
                    <span className="vo-spec-value">{selectedVehicle.year} &bull; {selectedVehicle.fuel_type}</span>
                  </div>
                  <div>
                    <span className="vo-spec-label">Transmission</span>
                    <span className="vo-spec-value">{selectedVehicle.transmission_type}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'manual' && (
        <div>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: '#64748b' }}>
            Manual vehicle details are used for this session only and are not saved to My Vehicles.
          </p>
          <div className="vo-form-grid">
            <div className="vo-form-field">
              <label htmlFor="mv-type">Vehicle Type *</label>
              <select
                id="mv-type"
                value={manualVehicle.vehicle_type}
                onChange={(e) => handleManualType(e.target.value)}
              >
                {VEHICLE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="vo-form-field">
              <label htmlFor="mv-brand">Brand *</label>
              <select
                id="mv-brand"
                value={manualVehicle.brand}
                onChange={(e) => handleManualBrand(e.target.value)}
              >
                {availableBrands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div className="vo-form-field">
              <label htmlFor="mv-model">Model *</label>
              <select
                id="mv-model"
                value={manualVehicle.model}
                onChange={(e) => onManualChange({ ...manualVehicle, model: e.target.value })}
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div className="vo-form-field">
              <label htmlFor="mv-year">Manufacturing Year *</label>
              <input
                id="mv-year"
                type="number"
                min={1950}
                max={MAX_YEAR}
                value={manualVehicle.year}
                onChange={(e) => onManualChange({ ...manualVehicle, year: e.target.value })}
              />
              {errors.year && <span className="vo-field-err">{errors.year}</span>}
            </div>

            <div className="vo-form-field">
              <label htmlFor="mv-fuel">Fuel Type *</label>
              <select
                id="mv-fuel"
                value={manualVehicle.fuel_type}
                onChange={(e) => onManualChange({ ...manualVehicle, fuel_type: e.target.value })}
              >
                {FUEL_TYPES.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>

            <div className="vo-form-field">
              <label htmlFor="mv-trans">Transmission Type *</label>
              <select
                id="mv-trans"
                value={manualVehicle.transmission_type}
                onChange={(e) => onManualChange({ ...manualVehicle, transmission_type: e.target.value })}
              >
                {TRANSMISSION_TYPES.map((tr) => (
                  <option key={tr} value={tr}>{tr}</option>
                ))}
              </select>
            </div>

            <div className="vo-form-field">
              <label htmlFor="mv-mileage">Mileage (km, Optional)</label>
              <input
                id="mv-mileage"
                type="number"
                min={0}
                value={manualVehicle.mileage}
                onChange={(e) => onManualChange({ ...manualVehicle, mileage: e.target.value })}
                placeholder="e.g. 65000"
              />
              {errors.mileage && <span className="vo-field-err">{errors.mileage}</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
