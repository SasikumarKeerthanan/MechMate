import React from 'react';
import { useNavigate } from 'react-router-dom';

function formatAvailability(avail) {
  if (avail === 'in_stock') return { label: 'In Stock', cls: 'vo-badge--green' };
  if (avail === 'low_stock') return { label: 'Low Stock', cls: 'vo-badge--amber' };
  if (avail === 'out_of_stock') return { label: 'Out of Stock', cls: 'vo-badge--slate' };
  return { label: 'Availability Unconfirmed', cls: 'vo-badge--slate' };
}

export default function SparePartDetailsModal({
  part,
  compatibility,
  isCompared,
  onClose,
  onAddToComparison,
  onSearchSimilar,
  onViewShop,
}) {
  const navigate = useNavigate();
  if (!part) return null;

  const avail = formatAvailability(part.availability);

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="part-details-title">
      <div className="vo-modal">
        <div className="vo-modal-head">
          <div>
            <h2 id="part-details-title" className="vo-modal-title">{part.name}</h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Part No: {part.part_number || 'Not specified'} &bull; {part.brand || 'Manufacturer not specified'}
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close details">
            ✕
          </button>
        </div>

        <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="vo-badge vo-badge--blue">{part.category}</span>
            <span className={`vo-badge ${avail.cls}`}>{avail.label}</span>
            {compatibility && (
              <span className={`vo-badge ${compatibility.badgeClass}`}>{compatibility.label}</span>
            )}
            <span className="vo-badge vo-badge--slate">Demo Listing</span>
          </div>

          <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <div>
              <span className="vo-spec-label">Price (LKR)</span>
              <span className="vo-spec-value">
                {typeof part.price === 'number' ? `LKR ${part.price.toLocaleString()}` : 'Not specified'}
              </span>
            </div>
            <div>
              <span className="vo-spec-label">Condition</span>
              <span className="vo-spec-value">{part.condition || 'Not specified'}</span>
            </div>
            <div>
              <span className="vo-spec-label">Warranty</span>
              <span className="vo-spec-value">{part.warranty || 'Not specified'}</span>
            </div>
            <div>
              <span className="vo-spec-label">Shop &amp; Location</span>
              <span className="vo-spec-value">
                {part.shop_name || 'Shop not specified'}
                {part.shop_city ? ` (${part.shop_city})` : ''}
              </span>
            </div>
            <div>
              <span className="vo-spec-label">Compatible Vehicles</span>
              <span className="vo-spec-value">
                {part.universal_fit
                  ? 'Universal Fit'
                  : (part.compatible_models || []).length > 0
                    ? `${(part.compatible_makes || []).join(', ')} (${part.compatible_models.join(', ')})`
                    : 'Not specified'}
              </span>
            </div>
            <div>
              <span className="vo-spec-label">Last Updated</span>
              <span className="vo-spec-value">{part.last_updated || 'Not specified'}</span>
            </div>
          </div>

          {part.description && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.55 }}>
              {part.description}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              className="vo-btn vo-btn--primary vo-btn--sm"
              disabled={isCompared}
              onClick={() => onAddToComparison(part)}
            >
              {isCompared ? 'In Comparison' : '+ Add to Comparison'}
            </button>
            {onViewShop && part.shop_id && (
              <button
                type="button"
                className="vo-btn vo-btn--secondary vo-btn--sm"
                onClick={() => {
                  onClose();
                  onViewShop(part.shop_id);
                }}
              >
                View Shop Information
              </button>
            )}
            <button
              type="button"
              className="vo-btn vo-btn--secondary vo-btn--sm"
              onClick={() => {
                onClose();
                navigate(`/vehicle-owner/messages-support?partId=${encodeURIComponent(part.id)}`);
              }}
            >
              Send Inquiry (Phase 05.5)
            </button>
            <button
              type="button"
              className="vo-btn vo-btn--secondary vo-btn--sm"
              onClick={() => {
                onSearchSimilar(part);
                onClose();
              }}
            >
              Search Similar Parts
            </button>
          </div>
        </div>

        <div className="vo-modal-foot">
          <button type="button" className="vo-btn vo-btn--primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
