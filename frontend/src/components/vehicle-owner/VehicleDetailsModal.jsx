import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function VehicleDetailsModal({ vehicle, onClose, onEdit }) {
  const navigate = useNavigate();

  if (!vehicle) return null;

  const displayName = vehicle.nickname?.trim() || `${vehicle.brand} ${vehicle.model}`;

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vehicle-details-title">
      <div className="vo-modal">
        <div className="vo-modal-head">
          <div>
            <h2 id="vehicle-details-title" className="vo-modal-title">
              {displayName}
            </h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {vehicle.brand} {vehicle.model} &bull; {vehicle.year}
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close details">
            ✕
          </button>
        </div>

        <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {vehicle.image_url && (
            <img
              src={vehicle.image_url}
              alt={displayName}
              style={{ width: '100%', maxHeight: '220px', objectFit: 'cover', borderRadius: '12px' }}
            />
          )}

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="vo-badge vo-badge--blue">{vehicle.vehicle_type}</span>
            {vehicle.is_default && <span className="vo-badge vo-badge--green">Default Vehicle</span>}
            {vehicle.registration_number && (
              <span className="vo-badge vo-badge--slate">{vehicle.registration_number}</span>
            )}
          </div>

          <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <div>
              <span className="vo-spec-label">Brand &amp; Model</span>
              <span className="vo-spec-value">{vehicle.brand} {vehicle.model}</span>
            </div>
            <div>
              <span className="vo-spec-label">Manufacturing Year</span>
              <span className="vo-spec-value">{vehicle.year}</span>
            </div>
            <div>
              <span className="vo-spec-label">Fuel Type</span>
              <span className="vo-spec-value">{vehicle.fuel_type}</span>
            </div>
            <div>
              <span className="vo-spec-label">Transmission</span>
              <span className="vo-spec-value">{vehicle.transmission_type}</span>
            </div>
            <div>
              <span className="vo-spec-label">Current Mileage</span>
              <span className="vo-spec-value">
                {vehicle.mileage !== null && vehicle.mileage !== undefined
                  ? `${Number(vehicle.mileage).toLocaleString()} km`
                  : 'Not specified'}
              </span>
            </div>
            <div>
              <span className="vo-spec-label">Colour</span>
              <span className="vo-spec-value">{vehicle.color || 'Not specified'}</span>
            </div>
          </div>

          {vehicle.notes && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                Notes
              </div>
              <div style={{ fontSize: '0.86rem', color: '#1e293b', lineHeight: 1.5 }}>
                {vehicle.notes}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', paddingTop: '4px' }}>
            <button
              type="button"
              className="vo-btn vo-btn--primary vo-btn--sm"
              onClick={() => {
                onClose();
                navigate(`/vehicle-owner/diagnosis?vehicleId=${encodeURIComponent(vehicle.id)}`);
              }}
            >
              Diagnose This Vehicle
            </button>
            <button
              type="button"
              className="vo-btn vo-btn--secondary vo-btn--sm"
              onClick={() => {
                onClose();
                navigate(`/vehicle-owner/spare-parts?vehicleId=${encodeURIComponent(vehicle.id)}`);
              }}
            >
              Find Compatible Spare Parts
            </button>
          </div>
        </div>

        <div className="vo-modal-foot">
          <button
            type="button"
            className="vo-btn vo-btn--secondary"
            onClick={() => {
              onClose();
              onEdit(vehicle);
            }}
          >
            Edit Vehicle
          </button>
          <button type="button" className="vo-btn vo-btn--primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
