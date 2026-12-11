import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import './VehicleOwnerPages.css';

export default function VehicleOwnerPlaceholderPage({
  title,
  description,
  targetPhase = 'upcoming Phase 05 stages',
}) {
  const [searchParams] = useSearchParams();
  const vehicleId = searchParams.get('vehicleId');
  const { vehicles, defaultVehicle } = useVehicleOwner();

  const selectedVehicle = vehicleId
    ? vehicles.find((v) => v.id === vehicleId)
    : defaultVehicle;

  return (
    <div className="vo-page">
      <div className="vo-page-header">
        <div>
          <h2 className="vo-page-heading">{title}</h2>
          <p className="vo-page-desc">{description}</p>
        </div>
        <Link to="/vehicle-owner/dashboard" className="vo-btn vo-btn--secondary">
          &larr; Back to Dashboard
        </Link>
      </div>

      <div className="vo-card">
        <div className="vo-card-head">
          <h3 className="vo-card-title">Module Under Development</h3>
          <span className="vo-badge vo-badge--blue">Scheduled: {targetPhase}</span>
        </div>
        <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#475569', lineHeight: 1.6 }}>
            The <strong>{title}</strong> interface is reserved in the Vehicle Owner navigation
            structure and will be implemented in {targetPhase}.
          </p>

          {selectedVehicle && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px', fontSize: '0.85rem', color: '#1e293b' }}>
              <strong>Selected Vehicle Context:</strong>{' '}
              {selectedVehicle.nickname ? `${selectedVehicle.nickname} — ` : ''}
              {selectedVehicle.brand} {selectedVehicle.model} ({selectedVehicle.year})
              {selectedVehicle.registration_number ? ` • ${selectedVehicle.registration_number}` : ''}
            </div>
          )}

          <div>
            <Link to="/vehicle-owner/my-vehicles" className="vo-btn vo-btn--primary vo-btn--sm">
              Go to My Vehicles
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
