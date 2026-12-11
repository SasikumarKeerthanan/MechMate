import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import {
  SPARE_PART_CATEGORIES,
  DEMO_SPARE_PARTS,
  DEMO_SHOPS,
  DEMO_IMAGE_IDENTIFICATION_SAMPLE,
} from '../../services/vehicleOwnerDemoData';
import VehicleSelector from '../../components/vehicle-owner/VehicleSelector';
import SparePartDetailsModal from '../../components/vehicle-owner/SparePartDetailsModal';
import ProviderDetailsModal from '../../components/vehicle-owner/ProviderDetailsModal';
import './VehicleOwnerPages.css';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function computeCompatibility(part, activeVehicle) {
  if (!activeVehicle) {
    return { status: 'unconfirmed', label: 'Select vehicle to check fit', badgeClass: 'vo-badge--slate' };
  }
  if (part.universal_fit) {
    return { status: 'universal', label: 'Universal fit', badgeClass: 'vo-badge--blue' };
  }

  const types = part.compatible_vehicle_types || [];
  const makes = part.compatible_makes || [];
  const models = part.compatible_models || [];

  if (types.length === 0 && makes.length === 0 && models.length === 0) {
    return { status: 'unconfirmed', label: 'Compatibility not confirmed', badgeClass: 'vo-badge--amber' };
  }

  const typeMatch = types.length === 0 || types.includes(activeVehicle.vehicle_type);
  const makeMatch = makes.length === 0 || makes.includes(activeVehicle.brand);
  const modelMatch = models.length === 0 || models.includes(activeVehicle.model);

  if (typeMatch && makeMatch && modelMatch) {
    return { status: 'compatible', label: 'Compatible (Demo Records)', badgeClass: 'vo-badge--green' };
  }

  if (makes.length > 0 && !makeMatch) {
    return { status: 'incompatible', label: 'Not compatible', badgeClass: 'vo-badge--slate' };
  }

  return { status: 'unconfirmed', label: 'Compatibility not confirmed', badgeClass: 'vo-badge--amber' };
}

function availabilityRank(avail) {
  if (avail === 'in_stock') return 0;
  if (avail === 'low_stock') return 1;
  return 2;
}

function formatAvailabilityBadge(avail) {
  if (avail === 'in_stock') return { label: 'In Stock', cls: 'vo-badge--green' };
  if (avail === 'low_stock') return { label: 'Low Stock', cls: 'vo-badge--amber' };
  if (avail === 'out_of_stock') return { label: 'Out of Stock', cls: 'vo-badge--slate' };
  return { label: 'Unconfirmed', cls: 'vo-badge--slate' };
}

export default function SparePartsFinderPage() {
  const {
    vehicles,
    defaultVehicle,
    comparisonParts,
    maxComparisonItems,
    addToComparison,
    removeFromComparison,
    clearComparison,
  } = useVehicleOwner();

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialVehicleId = searchParams.get('vehicleId');
  const initialQuery = searchParams.get('q') || '';

  const [activeTab, setActiveTab] = useState('search'); // 'search' | 'identify' | 'compare'
  const [toast, setToast] = useState('');

  // Vehicle compatibility state
  const [vehicleMode, setVehicleMode] = useState(() => {
    if (initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)) return 'registered';
    return vehicles.length > 0 ? 'registered' : 'none';
  });
  const [selectedVehicleId, setSelectedVehicleId] = useState(() => {
    if (initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)) return initialVehicleId;
    return defaultVehicle?.id || vehicles[0]?.id || '';
  });
  const [manualVehicle, setManualVehicle] = useState({
    vehicle_type: 'Car',
    brand: 'Toyota',
    model: 'Corolla Axio',
    year: String(new Date().getFullYear()),
    fuel_type: 'Petrol',
    transmission_type: 'Automatic',
    mileage: '',
  });

  // Search & filter state
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [conditionFilter, setConditionFilter] = useState('all');
  const [warrantyFilter, setWarrantyFilter] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState('relevance');
  const [detailsPart, setDetailsPart] = useState(null);
  const [detailsShop, setDetailsShop] = useState(null);

  // Image Identification tab state
  const [dragActive, setDragActive] = useState(false);
  const [idImage, setIdImage] = useState(null); // { url, name, sizeLabel }
  const [idImageError, setIdImageError] = useState('');
  const [idCategory, setIdCategory] = useState('');
  const [idPartNumber, setIdPartNumber] = useState('');
  const [idDescription, setIdDescription] = useState('');
  const [idState, setIdState] = useState('idle'); // idle | loading | unavailable | sample
  const idBlobRef = useRef(null);

  useEffect(() => {
    if (initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)) {
      setVehicleMode('registered');
      setSelectedVehicleId(initialVehicleId);
    }
  }, [initialVehicleId, vehicles]);

  useEffect(() => {
    return () => {
      if (idBlobRef.current) {
        URL.revokeObjectURL(idBlobRef.current);
      }
    };
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const activeVehicle = useMemo(() => {
    if (vehicleMode === 'none') return null;
    if (vehicleMode === 'manual') return manualVehicle;
    return vehicles.find((v) => v.id === selectedVehicleId) || null;
  }, [vehicleMode, manualVehicle, vehicles, selectedVehicleId]);

  const manufacturers = useMemo(() => {
    return [...new Set(DEMO_SPARE_PARTS.map((p) => p.brand).filter(Boolean))];
  }, []);

  const filteredParts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const min = minPrice !== '' ? Number(minPrice) : null;
    const max = maxPrice !== '' ? Number(maxPrice) : null;

    const list = DEMO_SPARE_PARTS.filter((part) => {
      if (categoryFilter !== 'all' && part.category !== categoryFilter) return false;
      if (brandFilter !== 'all' && part.brand !== brandFilter) return false;
      if (availabilityFilter !== 'all' && part.availability !== availabilityFilter) return false;
      if (conditionFilter !== 'all' && part.condition !== conditionFilter) return false;
      if (warrantyFilter === 'with_warranty' && !part.warranty) return false;
      if (min !== null && !Number.isNaN(min) && part.price < min) return false;
      if (max !== null && !Number.isNaN(max) && part.price > max) return false;

      if (!term) return true;
      return (
        part.name.toLowerCase().includes(term) ||
        part.part_number?.toLowerCase().includes(term) ||
        part.brand?.toLowerCase().includes(term) ||
        part.category?.toLowerCase().includes(term) ||
        part.description?.toLowerCase().includes(term)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.price - b.price;
      if (sortBy === 'price_desc') return b.price - a.price;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      if (sortBy === 'availability') return availabilityRank(a.availability) - availabilityRank(b.availability);
      // Relevance: compatible first when vehicle selected
      if (activeVehicle) {
        const compA = computeCompatibility(a, activeVehicle).status === 'compatible' ? 0 : 1;
        const compB = computeCompatibility(b, activeVehicle).status === 'compatible' ? 0 : 1;
        return compA - compB;
      }
      return 0;
    });
  }, [
    searchTerm,
    categoryFilter,
    brandFilter,
    availabilityFilter,
    conditionFilter,
    warrantyFilter,
    minPrice,
    maxPrice,
    sortBy,
    activeVehicle,
  ]);

  const handleAddToComparison = (part) => {
    const outcome = addToComparison(part);
    if (outcome === 'duplicate') {
      showToast('This spare part is already in your comparison list.');
    } else if (outcome === 'limit') {
      showToast(`Maximum of ${maxComparisonItems} items can be compared at once.`);
    } else {
      showToast(`Added "${part.name}" to comparison.`);
    }
  };

  const clearSearchFilters = () => {
    setSearchTerm('');
    setCategoryFilter('all');
    setBrandFilter('all');
    setAvailabilityFilter('all');
    setConditionFilter('all');
    setWarrantyFilter('all');
    setMinPrice('');
    setMaxPrice('');
    setSortBy('relevance');
  };

  // Image Identification handlers
  const handleSelectIdFile = (file) => {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setIdImageError('Only JPG, JPEG, PNG, and WEBP image files are permitted.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setIdImageError('Image file size must not exceed 5 MB.');
      return;
    }

    if (idBlobRef.current) {
      URL.revokeObjectURL(idBlobRef.current);
    }

    const url = URL.createObjectURL(file);
    idBlobRef.current = url;
    const sizeLabel =
      file.size >= 1048576
        ? `${(file.size / 1048576).toFixed(2)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    setIdImage({ url, name: file.name, sizeLabel });
    setIdImageError('');
    setIdState('idle');
  };

  const handleRemoveIdImage = () => {
    if (idBlobRef.current) {
      URL.revokeObjectURL(idBlobRef.current);
      idBlobRef.current = null;
    }
    setIdImage(null);
    setIdImageError('');
    setIdState('idle');
  };

  const handleIdentifySubmit = (e) => {
    e.preventDefault();
    if (!idImage) {
      setIdImageError('Please select a spare part image first.');
      return;
    }
    setIdState('loading');
    setTimeout(() => {
      setIdState('unavailable');
    }, 350);
  };

  // Price Comparison helpers
  const comparableParts = useMemo(() => {
    if (comparisonParts.length < 2) return false;
    const firstCat = comparisonParts[0].category;
    return comparisonParts.every((p) => p.category === firstCat);
  }, [comparisonParts]);

  const lowestComparablePrice = useMemo(() => {
    if (!comparableParts || comparisonParts.length < 2) return null;
    return Math.min(...comparisonParts.map((p) => p.price));
  }, [comparableParts, comparisonParts]);

  return (
    <div className="vo-page">
      <div className="vo-demo-banner" role="note">
        <span>
          <strong>Spare Parts Finder Preview (Phase 05.2):</strong> Listings use isolated
          demonstration data until Phase 06 backend APIs. AI image recognition will be integrated in Phase 15.
        </span>
        <span className="vo-badge vo-badge--blue">Demonstration Catalogue</span>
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
          <h2 className="vo-page-heading">Spare Parts Finder</h2>
          <p className="vo-page-desc">
            Search compatible spare parts, preview image identification, and compare shop prices.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="vo-tabs" role="tablist" aria-label="Spare Parts Finder Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'search'}
          className={`vo-tab-btn ${activeTab === 'search' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('search')}
        >
          Search Parts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'identify'}
          className={`vo-tab-btn ${activeTab === 'identify' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('identify')}
        >
          Image Identification
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'compare'}
          className={`vo-tab-btn ${activeTab === 'compare' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('compare')}
        >
          Price Comparison ({comparisonParts.length}/{maxComparisonItems})
        </button>
      </div>

      {/* ── TAB 1: SEARCH PARTS ────────────────────────────────────────── */}
      {activeTab === 'search' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Vehicle Compatibility Selection */}
          <section className="vo-card">
            <div className="vo-card-head">
              <h3 className="vo-card-title">Vehicle Compatibility Context</h3>
              {activeVehicle && (
                <span className="vo-badge vo-badge--green">
                  Active: {activeVehicle.brand} {activeVehicle.model} ({activeVehicle.year})
                </span>
              )}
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
                allowNone={true}
              />
            </div>
          </section>

          {/* Search & Filters */}
          <div className="vo-toolbar">
            <input
              type="search"
              className="vo-search-input"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by part name, part number, manufacturer, or keyword..."
              aria-label="Search spare parts"
            />

            <select
              className="vo-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="all">All Categories</option>
              {SPARE_PART_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              className="vo-select"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              aria-label="Filter by manufacturer"
            >
              <option value="all">All Manufacturers</option>
              {manufacturers.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <select
              className="vo-select"
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
              aria-label="Filter by stock availability"
            >
              <option value="all">All Stock Statuses</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>

            <select
              className="vo-select"
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              aria-label="Filter by condition"
            >
              <option value="all">All Conditions</option>
              <option value="Brand New">Brand New</option>
              <option value="Used">Used</option>
              <option value="Reconditioned">Reconditioned</option>
            </select>

            <select
              className="vo-select"
              value={warrantyFilter}
              onChange={(e) => setWarrantyFilter(e.target.value)}
              aria-label="Filter by warranty"
            >
              <option value="all">Any Warranty</option>
              <option value="with_warranty">With Warranty Only</option>
            </select>

            <input
              type="number"
              min={0}
              className="vo-select"
              style={{ width: '120px' }}
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Min LKR"
              aria-label="Minimum price LKR"
            />
            <input
              type="number"
              min={0}
              className="vo-select"
              style={{ width: '120px' }}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max LKR"
              aria-label="Maximum price LKR"
            />

            <select
              className="vo-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort spare parts"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="name_asc">Part Name: A–Z</option>
              <option value="availability">Availability</option>
            </select>

            <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearSearchFilters}>
              Clear Filters
            </button>
          </div>

          {/* Results Grid */}
          {filteredParts.length === 0 ? (
            <div className="vo-empty-state">
              <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No spare parts match your filters</h3>
              <p style={{ margin: '0 0 14px', fontSize: '0.88rem' }}>
                Try clearing filters or searching with a broader keyword.
              </p>
              <button type="button" className="vo-btn vo-btn--secondary" onClick={clearSearchFilters}>
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="vo-vehicles-grid">
              {filteredParts.map((part) => {
                const avail = formatAvailabilityBadge(part.availability);
                const compat = computeCompatibility(part, activeVehicle);
                const isCompared = comparisonParts.some((c) => c.id === part.id);

                return (
                  <article key={part.id} className="vo-vehicle-card">
                    <div className="vo-vehicle-media" style={{ height: '132px' }}>
                      <div className="vo-vehicle-fallback-icon">
                        <span>{part.category}</span>
                      </div>
                      <div className="vo-vehicle-top-badges">
                        <span className={`vo-badge ${avail.cls}`}>{avail.label}</span>
                        <span className="vo-badge vo-badge--slate">Demo</span>
                      </div>
                    </div>

                    <div className="vo-vehicle-body">
                      <div>
                        <h3 className="vo-vehicle-title">{part.name}</h3>
                        <div className="vo-vehicle-sub">
                          {part.brand} &bull; {part.part_number}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        <span className={`vo-badge ${compat.badgeClass}`}>{compat.label}</span>
                        {part.condition && <span className="vo-badge vo-badge--slate">{part.condition}</span>}
                      </div>

                      <div className="vo-vehicle-specs">
                        <div>
                          <span className="vo-spec-label">Price</span>
                          <span className="vo-spec-value">LKR {part.price.toLocaleString()}</span>
                        </div>
                        <div>
                          <span className="vo-spec-label">Shop</span>
                          <span className="vo-spec-value">{part.shop_name}</span>
                        </div>
                        <div>
                          <span className="vo-spec-label">Warranty</span>
                          <span className="vo-spec-value">{part.warranty || 'Not specified'}</span>
                        </div>
                        <div>
                          <span className="vo-spec-label">Location</span>
                          <span className="vo-spec-value">{part.shop_city || 'Not specified'}</span>
                        </div>
                      </div>

                      <div className="vo-vehicle-actions">
                        <button
                          type="button"
                          className="vo-btn vo-btn--primary vo-btn--sm"
                          onClick={() => setDetailsPart(part)}
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          className="vo-btn vo-btn--secondary vo-btn--sm"
                          disabled={isCompared}
                          onClick={() => handleAddToComparison(part)}
                        >
                          {isCompared ? 'In Comparison' : '+ Compare'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: IMAGE IDENTIFICATION ────────────────────────────────── */}
      {activeTab === 'identify' && (
        <form onSubmit={handleIdentifySubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <section className="vo-card">
            <div className="vo-card-head">
              <h3 className="vo-card-title">Upload Spare Part Photograph</h3>
              <span className="vo-badge vo-badge--blue">AI Recognition Pending Phase 15</span>
            </div>
            <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <label
                className={`vo-dropzone ${dragActive ? 'vo-dropzone--active' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleSelectIdFile(file);
                }}
              >
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleSelectIdFile(file);
                    e.target.value = '';
                  }}
                />
                <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
                  Click to select or drag &amp; drop a spare part image
                </div>
                <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  Supported formats: JPG, JPEG, PNG, WEBP &bull; Maximum size: 5 MB (local preview only)
                </div>
              </label>

              {idImageError && <div className="vo-field-err">{idImageError}</div>}

              {idImage && (
                <div className="vo-image-preview-box">
                  <img src={idImage.url} alt={idImage.name} className="vo-image-thumb" />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>{idImage.name}</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '8px' }}>
                      Size: {idImage.sizeLabel}
                    </div>
                    <button
                      type="button"
                      className="vo-btn vo-btn--danger vo-btn--sm"
                      onClick={handleRemoveIdImage}
                    >
                      Remove Image
                    </button>
                  </div>
                </div>
              )}

              <div className="vo-form-grid">
                <div className="vo-form-field">
                  <label htmlFor="id-cat">Suspected Category (Optional)</label>
                  <select id="id-cat" value={idCategory} onChange={(e) => setIdCategory(e.target.value)}>
                    <option value="">Not sure</option>
                    {SPARE_PART_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="vo-form-field">
                  <label htmlFor="id-partnum">Part Number, if visible (Optional)</label>
                  <input
                    id="id-partnum"
                    type="text"
                    value={idPartNumber}
                    onChange={(e) => setIdPartNumber(e.target.value)}
                    placeholder="e.g. AKB-AN792WK"
                  />
                </div>

                <div className="vo-form-field vo-form-field--full">
                  <label htmlFor="id-desc">Additional Description (Optional)</label>
                  <input
                    id="id-desc"
                    type="text"
                    value={idDescription}
                    onChange={(e) => setIdDescription(e.target.value)}
                    placeholder="Where the part is located on the vehicle"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button type="submit" className="vo-btn vo-btn--primary" disabled={idState === 'loading'}>
                  {idState === 'loading' ? 'Checking Image…' : 'Identify Spare Part'}
                </button>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary"
                  onClick={() => {
                    handleRemoveIdImage();
                    setIdCategory('');
                    setIdPartNumber('');
                    setIdDescription('');
                  }}
                >
                  Reset
                </button>
              </div>

              {idState === 'unavailable' && (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    color: '#92400e',
                    borderRadius: '10px',
                    padding: '14px 16px',
                    fontSize: '0.86rem',
                    lineHeight: 1.55,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                  role="status"
                >
                  <span>
                    <strong>Image Recognition Pending Phase 15:</strong> Your image was validated
                    locally, however AI vision identification is not yet integrated. No false
                    identification was generated from your photograph.
                  </span>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vo-btn vo-btn--primary vo-btn--sm"
                      onClick={() => setIdState('sample')}
                    >
                      Preview Sample Identification Layout (Demo Fixture)
                    </button>
                  </div>
                </div>
              )}

              {idState === 'sample' && (
                <div className="vo-card" style={{ borderColor: '#bfdbfe' }}>
                  <div className="vo-card-head">
                    <h4 className="vo-card-title">Sample Identification Result (Static Demo Fixture)</h4>
                    <span className="vo-badge vo-badge--amber">Not From Your Image</span>
                  </div>
                  <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <strong>Identified Part:</strong> {DEMO_IMAGE_IDENTIFICATION_SAMPLE.part_name} (
                      {DEMO_IMAGE_IDENTIFICATION_SAMPLE.category})
                    </div>
                    <div className="vo-list-sub" style={{ color: '#334155' }}>
                      {DEMO_IMAGE_IDENTIFICATION_SAMPLE.description}
                    </div>
                    <div className="vo-list-sub">
                      <strong>Alternative possibilities:</strong>{' '}
                      {DEMO_IMAGE_IDENTIFICATION_SAMPLE.alternatives.join(', ')}
                    </div>
                    <div className="vo-list-sub" style={{ color: '#b45309' }}>
                      {DEMO_IMAGE_IDENTIFICATION_SAMPLE.compatibility_note}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="vo-btn vo-btn--primary vo-btn--sm"
                        onClick={() => {
                          setSearchTerm('Brake Pad');
                          setActiveTab('search');
                        }}
                      >
                        Search Identified Part
                      </button>
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => {
                          setCategoryFilter(DEMO_IMAGE_IDENTIFICATION_SAMPLE.category);
                          setActiveTab('search');
                        }}
                      >
                        Search Similar Parts
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </form>
      )}

      {/* ── TAB 3: PRICE COMPARISON ────────────────────────────────────── */}
      {activeTab === 'compare' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="vo-page-header">
            <div>
              <h3 className="vo-card-title">Side-by-Side Offer Comparison</h3>
              <p className="vo-page-desc">
                Compare up to {maxComparisonItems} spare part offers ({comparisonParts.length} selected).
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              {comparisonParts.length > 0 && (
                <button type="button" className="vo-btn vo-btn--danger vo-btn--sm" onClick={clearComparison}>
                  Clear Comparison
                </button>
              )}
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={() => setActiveTab('search')}>
                Return to Search
              </button>
            </div>
          </div>

          {comparisonParts.length === 0 ? (
            <div className="vo-empty-state">
              <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No spare parts selected for comparison</h3>
              <p style={{ margin: '0 0 14px', fontSize: '0.88rem' }}>
                Click <strong>+ Compare</strong> on spare part listings in the Search Parts tab to compare prices and availability side by side.
              </p>
              <button type="button" className="vo-btn vo-btn--primary" onClick={() => setActiveTab('search')}>
                Browse Spare Parts
              </button>
            </div>
          ) : (
            <>
              {!comparableParts && comparisonParts.length > 1 && (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    color: '#92400e',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontSize: '0.84rem',
                  }}
                >
                  <strong>Notice:</strong> Selected items belong to different categories and are not directly equivalent. Lowest-price highlighting is disabled.
                </div>
              )}

              <div className="vo-compare-wrap">
                <table className="vo-compare-table">
                  <tbody>
                    <tr>
                      <th>Part Name</th>
                      {comparisonParts.map((p) => (
                        <td key={p.id}>
                          <strong>{p.name}</strong>
                          <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{p.category}</div>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>Part Number</th>
                      {comparisonParts.map((p) => <td key={p.id}>{p.part_number || '—'}</td>)}
                    </tr>
                    <tr>
                      <th>Manufacturer</th>
                      {comparisonParts.map((p) => <td key={p.id}>{p.brand || '—'}</td>)}
                    </tr>
                    <tr>
                      <th>Shop &amp; Location</th>
                      {comparisonParts.map((p) => (
                        <td key={p.id}>
                          {p.shop_name}
                          {p.shop_city ? ` (${p.shop_city})` : ''}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>Price (LKR)</th>
                      {comparisonParts.map((p) => {
                        const isLowest = lowestComparablePrice !== null && p.price === lowestComparablePrice;
                        return (
                          <td key={p.id} className={isLowest ? 'vo-lowest-price' : ''}>
                            LKR {p.price.toLocaleString()}
                            {isLowest && (
                              <div style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                                Lowest Listed Price
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th>Availability</th>
                      {comparisonParts.map((p) => {
                        const avail = formatAvailabilityBadge(p.availability);
                        return (
                          <td key={p.id}>
                            <span className={`vo-badge ${avail.cls}`}>{avail.label}</span>
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th>Compatibility</th>
                      {comparisonParts.map((p) => {
                        const comp = computeCompatibility(p, activeVehicle);
                        return (
                          <td key={p.id}>
                            <span className={`vo-badge ${comp.badgeClass}`}>{comp.label}</span>
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th>Condition</th>
                      {comparisonParts.map((p) => <td key={p.id}>{p.condition || '—'}</td>)}
                    </tr>
                    <tr>
                      <th>Warranty</th>
                      {comparisonParts.map((p) => <td key={p.id}>{p.warranty || 'Not specified'}</td>)}
                    </tr>
                    <tr>
                      <th>Last Updated</th>
                      {comparisonParts.map((p) => <td key={p.id}>{p.last_updated || '—'}</td>)}
                    </tr>
                    <tr>
                      <th>Actions</th>
                      {comparisonParts.map((p) => (
                        <td key={p.id}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <button
                              type="button"
                              className="vo-btn vo-btn--primary vo-btn--sm"
                              onClick={() => setDetailsPart(p)}
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              className="vo-btn vo-btn--secondary vo-btn--sm"
                              onClick={() =>
                                navigate(`/vehicle-owner/messages-support?partId=${encodeURIComponent(p.id)}`)
                              }
                            >
                              Send Inquiry
                            </button>
                            <button
                              type="button"
                              className="vo-btn vo-btn--danger vo-btn--sm"
                              onClick={() => removeFromComparison(p.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Details Modal */}
      <SparePartDetailsModal
        part={detailsPart}
        compatibility={detailsPart ? computeCompatibility(detailsPart, activeVehicle) : null}
        isCompared={detailsPart ? comparisonParts.some((c) => c.id === detailsPart.id) : false}
        onClose={() => setDetailsPart(null)}
        onAddToComparison={handleAddToComparison}
        onSearchSimilar={(part) => {
          setCategoryFilter(part.category);
          setSearchTerm('');
          setActiveTab('search');
        }}
        onViewShop={(shopId) => {
          const matchedShop = DEMO_SHOPS.find((s) => s.id === shopId) || null;
          setDetailsShop(matchedShop);
        }}
      />

      {/* Shop Details Modal */}
      <ProviderDetailsModal
        provider={detailsShop}
        onClose={() => setDetailsShop(null)}
        onViewLocation={(shop) =>
          navigate(`/vehicle-owner/service-providers?tab=map&providerId=${encodeURIComponent(shop.id)}`)
        }
      />
    </div>
  );
}
