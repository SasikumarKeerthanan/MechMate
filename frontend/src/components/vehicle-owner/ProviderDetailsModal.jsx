import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { vehicleOwnerApi } from '../../api/services';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';

export default function ProviderDetailsModal({
  provider,
  onClose,
  onBookService,
  onViewLocation,
}) {
  const navigate = useNavigate();
  const { isDemonstrationMode } = useVehicleOwner();
  const [liveDetail, setLiveDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  useEffect(() => {
    if (!provider || isDemonstrationMode || !provider.id) {
      setLiveDetail(null);
      setDetailLoading(false);
      setDetailError('');
      return;
    }

    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError('');

    vehicleOwnerApi
      .getProvider(provider.id, {}, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setLiveDetail(res.data?.data?.provider || res.data?.provider || null);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setDetailError(err?.response?.data?.message || 'Unable to load full provider details.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      });

    return () => controller.abort();
  }, [provider, isDemonstrationMode]);

  if (!provider) return null;

  const activeProvider = liveDetail || provider;
  const isGarage = activeProvider.provider_type === 'garage';
  const isMechanic = activeProvider.provider_type === 'mechanic';
  const isShop = activeProvider.provider_type === 'shop';

  const displayName = activeProvider.business_name || activeProvider.name || 'Provider';
  const hours = activeProvider.working_hours || activeProvider.opening_hours || 'Hours not specified';

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="prov-details-title">
      <div className="vo-modal" style={{ maxWidth: '680px' }}>
        <div className="vo-modal-head">
          <div>
            <h2 id="prov-details-title" className="vo-modal-title">{displayName}</h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {activeProvider.business_category || (isMechanic ? 'Mobile / Workshop Mechanic' : 'Automotive Provider')}
              {activeProvider.city ? ` • ${activeProvider.city}` : ''}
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
            <span className={`vo-badge ${activeProvider.availability === 'available' ? 'vo-badge--green' : 'vo-badge--amber'}`}>
              {activeProvider.availability === 'available'
                ? 'Available'
                : activeProvider.availability === 'booking_only'
                  ? 'Booking Only'
                  : 'Busy / Limited'}
            </span>
            <span className={`vo-badge ${isDemonstrationMode ? 'vo-badge--slate' : 'vo-badge--green'}`}>
              {isDemonstrationMode ? 'Demo Profile' : 'Verified Provider'}
            </span>
          </div>

          {activeProvider.description && (
            <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155', lineHeight: 1.55 }}>
              {activeProvider.description}
            </p>
          )}

          <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <div>
              <span className="vo-spec-label">Address / Service Area</span>
              <span className="vo-spec-value">
                {activeProvider.address || activeProvider.service_area || `${activeProvider.city || ''}${activeProvider.district ? `, ${activeProvider.district}` : ''}` || 'Not listed'}
              </span>
            </div>
            <div>
              <span className="vo-spec-label">Contact Phone</span>
              <span className="vo-spec-value">{activeProvider.phone || 'Not listed'}</span>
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
                  {activeProvider.experience_years ? `${activeProvider.experience_years} years` : 'Not specified'}
                </span>
              </div>
            )}
            {isMechanic && (
              <div>
                <span className="vo-spec-label">Listed Call-Out Fee</span>
                <span className="vo-spec-value">
                  {typeof activeProvider.callout_fee === 'number'
                    ? `LKR ${activeProvider.callout_fee.toLocaleString()}`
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

          {detailLoading && (
            <div className="vo-demo-banner" role="status">
              <span>Loading provider services, supported vehicles, and published reviews…</span>
            </div>
          )}

          {detailError && (
            <div className="vo-field-err" role="alert">
              {detailError}
            </div>
          )}

          {isGarage && (activeProvider.services || []).length > 0 && (
            <div>
              <span className="vo-spec-label" style={{ marginBottom: '8px' }}>
                {isDemonstrationMode ? 'Available Services (Demo)' : 'Available Services'}
              </span>
              <div className="vo-list">
                {activeProvider.services.map((srv) => (
                  <div key={srv.id} className="vo-list-item">
                    <div>
                      <div className="vo-list-title">{srv.name}</div>
                      <div className="vo-list-sub">
                        {srv.category}
                        {srv.estimated_duration ? ` • Est. Duration: ${srv.estimated_duration}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>
                        {typeof srv.estimated_price === 'number'
                          ? `LKR ${Number(srv.estimated_price).toLocaleString()}`
                          : 'Price on inquiry'}
                      </strong>
                      {onBookService && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--primary vo-btn--sm"
                          onClick={() => {
                            onClose();
                            onBookService(activeProvider, srv);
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

          {isDemonstrationMode ? (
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
              Demonstration mode active: published customer reviews are loaded from Firestore in live mode.
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span className="vo-spec-label" style={{ margin: 0 }}>Published Customer Reviews</span>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0f172a' }}>
                  {activeProvider.review_count > 0 && activeProvider.average_rating != null
                    ? `${activeProvider.average_rating} / 5 (${activeProvider.review_count} review${activeProvider.review_count === 1 ? '' : 's'})`
                    : 'No published reviews yet'}
                </span>
              </div>
              {Array.isArray(activeProvider.reviews) && activeProvider.reviews.length > 0 ? (
                <div className="vo-list">
                  {activeProvider.reviews.map((rev) => (
                    <div key={rev.id} className="vo-list-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                        <strong style={{ fontSize: '0.85rem', color: '#0f172a' }}>{rev.user || 'Customer'}</strong>
                        <span className="vo-badge vo-badge--blue">{rev.rating} / 5</span>
                      </div>
                      {rev.comment && <p style={{ margin: 0, fontSize: '0.82rem', color: '#334155' }}>{rev.comment}</p>}
                      {rev.provider_reply && (
                        <div style={{ fontSize: '0.78rem', color: '#475569', background: '#f8fafc', padding: '6px 10px', borderRadius: '8px', width: '100%' }}>
                          <strong>Provider Reply:</strong> {rev.provider_reply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  No published reviews are available for this provider yet.
                </div>
              )}
            </div>
          )}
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
