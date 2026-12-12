import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import { VEHICLE_TYPES } from '../../services/vehicleOwnerDemoData';
import VehicleFormModal from '../../components/vehicle-owner/VehicleFormModal';
import VehicleDetailsModal from '../../components/vehicle-owner/VehicleDetailsModal';
import './VehicleOwnerPages.css';

export default function MyVehiclesPage() {
  const {
    isDemonstrationMode,
    vehicles,
    vehiclesLoading,
    vehiclesError,
    reloadVehicles,
    addVehicle,
    updateVehicle,
    removeVehicle,
    setDefaultVehicle,
  } = useVehicleOwner();

  const [toast, setToast] = useState('');
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');

  const [formModal, setFormModal] = useState({ isOpen: false, mode: 'add', vehicle: null });
  const [detailsVehicle, setDetailsVehicle] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (searchParams.get('action') === 'add') {
      setFormModal({ isOpen: true, mode: 'add', vehicle: null });
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const filteredVehicles = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = vehicles.filter((v) => {
      if (typeFilter !== 'all' && v.vehicle_type !== typeFilter) return false;
      if (!term) return true;
      return (
        v.nickname?.toLowerCase().includes(term) ||
        v.brand?.toLowerCase().includes(term) ||
        v.model?.toLowerCase().includes(term) ||
        v.registration_number?.toLowerCase().includes(term)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'newest') return Number(b.year) - Number(a.year);
      if (sortBy === 'oldest') return Number(a.year) - Number(b.year);
      if (sortBy === 'name') {
        const nameA = (a.nickname || `${a.brand} ${a.model}`).toLowerCase();
        const nameB = (b.nickname || `${b.brand} ${b.model}`).toLowerCase();
        return nameA.localeCompare(nameB);
      }
      return Number(Boolean(b.is_default)) - Number(Boolean(a.is_default));
    });
  }, [vehicles, search, typeFilter, sortBy]);

  const handleSaveVehicle = async (payload) => {
    if (formModal.mode === 'edit' && formModal.vehicle) {
      const res = await updateVehicle(formModal.vehicle.id, payload);
      if (res?.imageError) {
        showToast(res.imageError);
      } else {
        showToast('Vehicle updated.');
      }
    } else {
      const res = await addVehicle(payload);
      if (res?.imageError) {
        showToast(res.imageError);
      } else {
        showToast('Vehicle registered.');
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await removeVehicle(deleteTarget.id);
      setDeleteTarget(null);
      showToast('Vehicle removed.');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to remove vehicle.');
      setDeleteTarget(null);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setSortBy('default');
  };

  return (
    <div className="vo-page">
      {isDemonstrationMode && (
        <div className="vo-demo-banner" role="note">
          <span>
            <strong>Demonstration Mode (Phase 05.1):</strong> Vehicle additions, edits, removals,
            and default selections update your frontend session state. Database persistence will be
            connected in Phase 06.
          </span>
          <span className="vo-badge vo-badge--blue">{vehicles.length} Registered</span>
        </div>
      )}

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

      {vehiclesError && (
        <div className="vo-card vo-card--padded" style={{ borderColor: '#fecaca', background: '#fef2f2', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span className="vo-error-text">{vehiclesError}</span>
          <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={reloadVehicles}>
            Retry
          </button>
        </div>
      )}

      {vehiclesLoading && (
        <div className="vo-demo-banner" role="status">
          <span>Loading your registered vehicles...</span>
          <span className="vo-badge vo-badge--blue">Syncing</span>
        </div>
      )}

      {/* 10.1 Page Header */}
      <div className="vo-page-header">
        <div>
          <h2 className="vo-page-heading">My Vehicles</h2>
          <p className="vo-page-desc">
            Manage your vehicles, set a default vehicle, and launch diagnostics or spare part searches.
          </p>
        </div>
        <button
          type="button"
          className="vo-btn vo-btn--primary"
          onClick={() => setFormModal({ isOpen: true, mode: 'add', vehicle: null })}
        >
          + Add Vehicle
        </button>
      </div>

      {/* 10.3 Search & Filtering */}
      <div className="vo-toolbar">
        <input
          type="search"
          className="vo-search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by nickname, brand, model, or registration no..."
          aria-label="Search vehicles"
        />

        <select
          className="vo-select"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by vehicle type"
        >
          <option value="all">All Vehicle Types</option>
          {VEHICLE_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>

        <select
          className="vo-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label="Sort vehicles"
        >
          <option value="default">Default First</option>
          <option value="newest">Newest Year</option>
          <option value="oldest">Oldest Year</option>
          <option value="name">Name (A–Z)</option>
        </select>

        {(search || typeFilter !== 'all' || sortBy !== 'default') && (
          <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearFilters}>
            Clear Filters
          </button>
        )}
      </div>

      {/* 10.2 Vehicle Listing */}
      {vehicles.length === 0 ? (
        <div className="vo-empty-state">
          <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No vehicles added yet</h3>
          <p style={{ margin: '0 0 16px', fontSize: '0.88rem' }}>
            Add your vehicle details to streamline diagnostics, spare parts discovery, and service requests.
          </p>
          <button
            type="button"
            className="vo-btn vo-btn--primary"
            onClick={() => setFormModal({ isOpen: true, mode: 'add', vehicle: null })}
          >
            + Add Your First Vehicle
          </button>
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div className="vo-empty-state">
          <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No matching vehicles found</h3>
          <p style={{ margin: '0 0 16px', fontSize: '0.88rem' }}>
            Try adjusting your search keywords or vehicle type filter.
          </p>
          <button type="button" className="vo-btn vo-btn--secondary" onClick={clearFilters}>
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="vo-vehicles-grid">
          {filteredVehicles.map((v) => {
            const title = v.nickname?.trim() || `${v.brand} ${v.model}`;
            return (
              <article
                key={v.id}
                className={`vo-vehicle-card ${v.is_default ? 'vo-vehicle-card--default' : ''}`}
              >
                <div className="vo-vehicle-media">
                  {v.image_url ? (
                    <img src={v.image_url} alt={title} />
                  ) : (
                    <div className="vo-vehicle-fallback-icon">
                      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
                        <circle cx="7.5" cy="17.5" r="1.5" />
                        <circle cx="16.5" cy="17.5" r="1.5" />
                      </svg>
                      <span>{v.vehicle_type}</span>
                    </div>
                  )}

                  <div className="vo-vehicle-top-badges">
                    <span className="vo-badge vo-badge--blue">{v.vehicle_type}</span>
                    {v.is_default && <span className="vo-badge vo-badge--green">Default Vehicle</span>}
                  </div>
                </div>

                <div className="vo-vehicle-body">
                  <div>
                    <h3 className="vo-vehicle-title">{title}</h3>
                    <div className="vo-vehicle-sub">
                      {v.brand} {v.model} &bull; {v.year}
                    </div>
                  </div>

                  <div className="vo-vehicle-specs">
                    <div>
                      <span className="vo-spec-label">Registration</span>
                      <span className="vo-spec-value">{v.registration_number || '—'}</span>
                    </div>
                    <div>
                      <span className="vo-spec-label">Mileage</span>
                      <span className="vo-spec-value">
                        {v.mileage !== null && v.mileage !== undefined
                          ? `${Number(v.mileage).toLocaleString()} km`
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="vo-spec-label">Fuel</span>
                      <span className="vo-spec-value">{v.fuel_type}</span>
                    </div>
                    <div>
                      <span className="vo-spec-label">Transmission</span>
                      <span className="vo-spec-value">{v.transmission_type}</span>
                    </div>
                  </div>

                  <div className="vo-vehicle-actions">
                    <button
                      type="button"
                      className="vo-btn vo-btn--primary vo-btn--sm"
                      onClick={() => setDetailsVehicle(v)}
                    >
                      View Details
                    </button>
                    <button
                      type="button"
                      className="vo-btn vo-btn--secondary vo-btn--sm"
                      onClick={() => setFormModal({ isOpen: true, mode: 'edit', vehicle: v })}
                    >
                      Edit
                    </button>
                    {!v.is_default && (
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => setDefaultVehicle(v.id)}
                      >
                        Set as Default
                      </button>
                    )}
                    <button
                      type="button"
                      className="vo-btn vo-btn--danger vo-btn--sm"
                      onClick={() => setDeleteTarget(v)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      <VehicleFormModal
        isOpen={formModal.isOpen}
        mode={formModal.mode}
        initialVehicle={formModal.vehicle}
        existingVehicles={vehicles}
        onSave={handleSaveVehicle}
        onClose={() => setFormModal({ isOpen: false, mode: 'add', vehicle: null })}
      />

      {/* Details Modal */}
      <VehicleDetailsModal
        vehicle={detailsVehicle}
        onClose={() => setDetailsVehicle(null)}
        onEdit={(v) => setFormModal({ isOpen: true, mode: 'edit', vehicle: v })}
      />

      {/* Remove Confirmation Modal */}
      {deleteTarget && (
        <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-vehicle-title">
          <div className="vo-modal vo-modal--sm">
            <div className="vo-modal-head">
              <h2 id="delete-vehicle-title" className="vo-modal-title">Remove Vehicle</h2>
              <button
                type="button"
                className="vo-modal-close"
                onClick={() => setDeleteTarget(null)}
                aria-label="Close confirmation"
              >
                ✕
              </button>
            </div>
            <div className="vo-modal-body">
              <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: '#1e293b', lineHeight: 1.55 }}>
                Are you sure you want to remove{' '}
                <strong>{deleteTarget.nickname || `${deleteTarget.brand} ${deleteTarget.model}`}</strong>{' '}
                from your demonstration vehicle list?
              </p>
              {deleteTarget.is_default && vehicles.length > 1 && (
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#d97706' }}>
                  This is your current default vehicle. Another remaining vehicle will be set as default automatically.
                </p>
              )}
            </div>
            <div className="vo-modal-foot">
              <button
                type="button"
                className="vo-btn vo-btn--secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="vo-btn vo-btn--danger-solid"
                onClick={handleConfirmDelete}
              >
                Remove Vehicle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
