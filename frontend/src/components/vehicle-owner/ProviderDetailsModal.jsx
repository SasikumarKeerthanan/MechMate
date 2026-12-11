import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function ProviderDetailsModal({
  provider,
  onClose,
  onBookService,
  onViewLocation,
}) {
  const navigate = useNavigate();
  if (!provider) return null;

  const isGarage = provider.provider_type === 'garage';
  const isMechanic = provider.provider_type === 'mechanic';
  const isShop = provider.provider_type === 'shop';

  const displayName = provider.business_name || provider.name || 'Provider';
  const hours = provider.working_hours || provider.opening_hours || 'Hours not specified';

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="prov-details-title">
      <div className="vo-modal" style={{ maxWidth: '680px' }}>
        <div className="vo-modal-head">
          <div>
            <h2 id="prov-details-title" className="vo-modal-title">{displayName}</h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {provider.business_category || (isMechanic ? 'Mobile / Workshop Mechanic' : 'Automotive Provider')} &bull; {provider.city}
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close details">
            ✕
          </button>
        </div>

        <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="vo-badge vo-badge--blue">
              {isGarage ? 'Service Centre' : isMechanic ? 'Mechanic' : 'Spare Part Shop'}
            </span>
            <span className={`vo-badge ${provider.availability === 'available' ? 'vo-badge--green' : 'vo-badge--amber'}`}>
              {provider.availability === 'available'
                ? 'Available'
                : provider.availability === 'booking_only'
                  ? 'Booking Only'
                  : 'Busy / Limited'}
            </span>
            <span className="vo-badge vo-badge--slate">Demo Profile</span>
          </div>

          {provider.description && (
            <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155', lineHeight: 1.55 }}>
              {provider.description}
            </p>
          )}

          <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <div>
              <span className="vo-spec-label">Address / Service Area</span>
              <span className="vo-spec-value">
                {provider.address || provider.service_area || `${provider.city}, ${provider.district}`}
              </span>
            </div>
            <div>
              <span className="vo-spec-label">Contact Phone</span>
              <span className="vo-spec-value">{provider.phone || 'Not listed'}</span>
            </div>
            {!isMechanic && (
              <div>
                <span className="vo-spec-label">Opening Hours</span>
                <span className="vo-spec-value">{hours}</span>
              </div>
            )}
            {isMechanic && (
              <div>
                <span className="vo-spec-label">Experience</span>
                <span className="vo-spec-value">
                  {provider.experience_years ? `${provider.experience_years} years` : 'Not specified'}
                </span>
              </div>
            )}
            {isMechanic && (
              <div>
                <span className="vo-spec-label">Listed Call-Out Fee</span>
                <span className="vo-spec-value">
                  {typeof provider.callout_fee === 'number'
                    ? `LKR ${provider.callout_fee.toLocaleString()}`
                    : 'Not specified'}
                </span>
              </div>
            )}
            {isShop && (
              <div>
                <span className="vo-spec-label">Specialty</span>
                <span className="vo-spec-value">{provider.specialty || 'General Spare Parts'}</span>
              </div>
            )}
          </div>

          {(provider.supported_vehicle_types || []).length > 0 && (
            <div>
              <span className="vo-spec-label" style={{ marginBottom: '6px' }}>Supported Vehicle Types</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {provider.supported_vehicle_types.map((t) => (
                  <span key={t} className="vo-badge vo-badge--slate">{t}</span>
                ))}
              </div>
            </div>
          )}

          {isMechanic && (provider.repair_skills || []).length > 0 && (
            <div>
              <span className="vo-spec-label" style={{ marginBottom: '6px' }}>Repair Skills &amp; Specialisations</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {provider.repair_skills.map((skill) => (
                  <span key={skill} className="vo-badge vo-badge--blue">{skill}</span>
                ))}
              </div>
            </div>
          )}

          {isGarage && (provider.services || []).length > 0 && (
            <div>
              <span className="vo-spec-label" style={{ marginBottom: '8px' }}>Available Services (Demo)</span>
              <div className="vo-list">
                {provider.services.map((srv) => (
                  <div key={srv.id} className="vo-list-item">
                    <div>
                      <div className="vo-list-title">{srv.name}</div>
                      <div className="vo-list-sub">
                        {srv.category} &bull; Est. Duration: {srv.estimated_duration}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>
                        LKR {Number(srv.estimated_price).toLocaleString()}
                      </strong>
                      {onBookService && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--primary vo-btn--sm"
                          onClick={() => {
                            onClose();
                            onBookService(provider, srv);
                          }}
                        >
                          Book Service
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '10px 12px',
              fontSize: '0.8rem',
              color: '#64748b',
            }}
          >
            Ratings and reviews will appear here once Phase 06 live provider APIs are connected.
          </div>
        </div>

        <div className="vo-modal-foot">
          {isGarage && onBookService && (
            <button
              type="button"
              className="vo-btn vo-btn--primary"
              onClick={() => {
                onClose();
                onBookService(provider, provider.services?.[0] || null);
              }}
            >
              Book Service
            </button>
          )}

          {isMechanic && (
            <button
              type="button"
              className="vo-btn vo-btn--primary"
              onClick={() => {
                onClose();
                navigate(`/vehicle-owner/emergency-assistance?mechanicId=${encodeURIComponent(provider.id)}`);
              }}
            >
              Request Assistance
            </button>
          )}

          <button
            type="button"
            className="vo-btn vo-btn--secondary"
            onClick={() => {
              onClose();
              navigate(`/vehicle-owner/messages-support?providerId=${encodeURIComponent(provider.id)}`);
            }}
          >
            Send Inquiry
          </button>

          {onViewLocation && (
            <button
              type="button"
              className="vo-btn vo-btn--secondary"
              onClick={() => {
                onClose();
                onViewLocation(provider);
              }}
            >
              View Location
            </button>
          )}

          <button type="button" className="vo-btn vo-btn--secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
