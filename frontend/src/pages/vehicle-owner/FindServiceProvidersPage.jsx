import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import {
  VEHICLE_TYPES,
  SERVICE_CATEGORIES,
  BREAKDOWN_CATEGORIES,
  DEMO_SHOPS,
  DEMO_SERVICE_CENTRES,
  DEMO_MECHANICS,
} from '../../services/vehicleOwnerDemoData';
import VehicleSelector from '../../components/vehicle-owner/VehicleSelector';
import ProviderDetailsModal from '../../components/vehicle-owner/ProviderDetailsModal';
import ServiceBookingModal from '../../components/vehicle-owner/ServiceBookingModal';
import './VehicleOwnerPages.css';

export default function FindServiceProvidersPage() {
  const { vehicles, defaultVehicle } = useVehicleOwner();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialTab = searchParams.get('tab');
  const initialProviderId = searchParams.get('providerId');
  const initialVehicleId = searchParams.get('vehicleId');
  const initialCategory = searchParams.get('category') || 'all';

  const [activeTab, setActiveTab] = useState(
    initialTab === 'map' ? 'map' : initialTab === 'mechanics' ? 'mechanics' : 'centres'
  );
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

  // Service Centres Filters
  const [centreSearch, setCentreSearch] = useState('');
  const [centreTypeFilter, setCentreTypeFilter] = useState('all');
  const [centreCatFilter, setCentreCatFilter] = useState(initialCategory);
  const [centreDistrictFilter, setCentreDistrictFilter] = useState('all');
  const [centreAvailFilter, setCentreAvailFilter] = useState('all');

  // Mechanics Filters
  const [mechSearch, setMechSearch] = useState('');
  const [mechTypeFilter, setMechTypeFilter] = useState('all');
  const [mechAvailFilter, setMechAvailFilter] = useState('all');
  const [mechSkillFilter, setMechSkillFilter] = useState('all');
  const [mechMinExp, setMechMinExp] = useState('');
  const [mechSort, setMechSort] = useState('experience_desc');

  // Map View State
  const [mapCategory, setMapCategory] = useState('all'); // all | garage | mechanic | shop
  const [mapLocationQuery, setMapLocationQuery] = useState('');
  const [mapRadius, setMapRadius] = useState('10');
  const [selectedMapProviderId, setSelectedMapProviderId] = useState(initialProviderId || '');
  const [geoState, setGeoState] = useState({ status: 'idle', coords: null, message: '' });

  // Modals
  const [detailsProvider, setDetailsProvider] = useState(null);
  const [bookingState, setBookingState] = useState({ isOpen: false, centre: null, service: null });

  const allProviders = useMemo(
    () => [...DEMO_SERVICE_CENTRES, ...DEMO_MECHANICS, ...DEMO_SHOPS],
    []
  );

  useEffect(() => {
    if (initialTab === 'map') setActiveTab('map');
    if (initialProviderId) {
      setSelectedMapProviderId(initialProviderId);
    }
  }, [initialTab, initialProviderId]);

  const activeVehicle = useMemo(() => {
    if (vehicleMode === 'none') return null;
    if (vehicleMode === 'manual') return manualVehicle;
    return vehicles.find((v) => v.id === selectedVehicleId) || null;
  }, [vehicleMode, manualVehicle, vehicles, selectedVehicleId]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3600);
  };

  // Filtered Service Centres
  const filteredCentres = useMemo(() => {
    const term = centreSearch.trim().toLowerCase();
    return DEMO_SERVICE_CENTRES.filter((c) => {
      if (centreTypeFilter !== 'all' && !(c.supported_vehicle_types || []).includes(centreTypeFilter)) {
        return false;
      }
      if (
        activeVehicle &&
        centreTypeFilter === 'all' &&
        !(c.supported_vehicle_types || []).includes(activeVehicle.vehicle_type)
      ) {
        return false;
      }
      if (centreCatFilter !== 'all' && !(c.service_categories || []).includes(centreCatFilter)) {
        return false;
      }
      if (centreDistrictFilter !== 'all' && c.district !== centreDistrictFilter) {
        return false;
      }
      if (centreAvailFilter !== 'all' && c.availability !== centreAvailFilter) {
        return false;
      }
      if (!term) return true;
      return (
        c.business_name.toLowerCase().includes(term) ||
        c.business_category.toLowerCase().includes(term) ||
        c.city.toLowerCase().includes(term) ||
        c.district.toLowerCase().includes(term) ||
        c.description.toLowerCase().includes(term)
      );
    });
  }, [centreSearch, centreTypeFilter, centreCatFilter, centreDistrictFilter, centreAvailFilter, activeVehicle]);

  // Filtered Mechanics
  const filteredMechanics = useMemo(() => {
    const term = mechSearch.trim().toLowerCase();
    const minExp = mechMinExp !== '' ? Number(mechMinExp) : 0;

    const list = DEMO_MECHANICS.filter((m) => {
      if (mechTypeFilter !== 'all' && !(m.supported_vehicle_types || []).includes(mechTypeFilter)) {
        return false;
      }
      if (
        activeVehicle &&
        mechTypeFilter === 'all' &&
        !(m.supported_vehicle_types || []).includes(activeVehicle.vehicle_type)
      ) {
        return false;
      }
      if (mechAvailFilter !== 'all' && m.availability !== mechAvailFilter) return false;
      if (mechSkillFilter !== 'all' && !(m.specialisations || []).includes(mechSkillFilter)) return false;
      if (minExp > 0 && (m.experience_years || 0) < minExp) return false;

      if (!term) return true;
      return (
        m.name.toLowerCase().includes(term) ||
        m.business_name.toLowerCase().includes(term) ||
        m.city.toLowerCase().includes(term) ||
        m.district.toLowerCase().includes(term) ||
        (m.repair_skills || []).some((s) => s.toLowerCase().includes(term))
      );
    });

    return [...list].sort((a, b) => {
      if (mechSort === 'name_asc') return a.name.localeCompare(b.name);
      return (b.experience_years || 0) - (a.experience_years || 0);
    });
  }, [mechSearch, mechTypeFilter, mechAvailFilter, mechSkillFilter, mechMinExp, mechSort, activeVehicle]);

  // Filtered Map Providers
  const filteredMapProviders = useMemo(() => {
    const term = mapLocationQuery.trim().toLowerCase();
    return allProviders.filter((p) => {
      if (mapCategory !== 'all' && p.provider_type !== mapCategory) return false;
      if (!term) return true;
      return (
        p.business_name?.toLowerCase().includes(term) ||
        p.city?.toLowerCase().includes(term) ||
        p.district?.toLowerCase().includes(term) ||
        p.address?.toLowerCase().includes(term)
      );
    });
  }, [allProviders, mapCategory, mapLocationQuery]);

  const selectedMapProvider =
    allProviders.find((p) => p.id === selectedMapProviderId) || filteredMapProviders[0] || null;

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState({
        status: 'error',
        coords: null,
        message: 'Browser geolocation is not supported. Please enter your city or district manually.',
      });
      return;
    }

    setGeoState({ status: 'loading', coords: null, message: 'Requesting device location…' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoState({
          status: 'granted',
          coords: {
            lat: pos.coords.latitude.toFixed(5),
            lng: pos.coords.longitude.toFixed(5),
          },
          message:
            'Coordinates captured locally. Address geocoding and distance calculation require Phase 16 Google Maps integration.',
        });
      },
      (err) => {
        setGeoState({
          status: 'error',
          coords: null,
          message:
            err.code === 1
              ? 'Location permission denied. Please enter your city or district manually.'
              : 'Unable to determine location (timeout or unavailable). Please enter location manually.',
        });
      },
      { timeout: 8000 }
    );
  };

  const openOnMap = (provider) => {
    setSelectedMapProviderId(provider.id);
    setActiveTab('map');
  };

  return (
    <div className="vo-page">
      <div className="vo-demo-banner" role="note">
        <span>
          <strong>Find Service Providers Preview (Phase 05.3):</strong> Provider listings and
          appointment previews use isolated demonstration records. Google Maps &amp; real bookings
          will be integrated in Phases 16 and 17.
        </span>
        <span className="vo-badge vo-badge--blue">Demonstration Providers</span>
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
          <h2 className="vo-page-heading">Find Service Providers</h2>
          <p className="vo-page-desc">
            Discover demonstration service centres, mechanics, and spare part shop locations.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="vo-tabs" role="tablist" aria-label="Find Service Providers Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'centres'}
          className={`vo-tab-btn ${activeTab === 'centres' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('centres')}
        >
          Service Centres ({DEMO_SERVICE_CENTRES.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'mechanics'}
          className={`vo-tab-btn ${activeTab === 'mechanics' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('mechanics')}
        >
          Mechanics ({DEMO_MECHANICS.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'map'}
          className={`vo-tab-btn ${activeTab === 'map' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('map')}
        >
          Map View
        </button>
      </div>

      {/* Vehicle Selection Context (shared for Centres & Mechanics tabs) */}
      {activeTab !== 'map' && (
        <section className="vo-card">
          <div className="vo-card-head">
            <h3 className="vo-card-title">Vehicle Context (Optional Filtering)</h3>
            {activeVehicle && (
              <span className="vo-badge vo-badge--green">
                Filtering for: {activeVehicle.vehicle_type} ({activeVehicle.brand} {activeVehicle.model})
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
      )}

      {/* ── TAB 1: SERVICE CENTRES ─────────────────────────────────────── */}
      {activeTab === 'centres' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="vo-toolbar">
            <input
              type="search"
              className="vo-search-input"
              value={centreSearch}
              onChange={(e) => setCentreSearch(e.target.value)}
              placeholder="Search service centres by name, category, city, or district..."
              aria-label="Search service centres"
            />
            <select
              className="vo-select"
              value={centreTypeFilter}
              onChange={(e) => setCentreTypeFilter(e.target.value)}
              aria-label="Filter by vehicle type"
            >
              <option value="all">All Vehicle Types</option>
              {VEHICLE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select
              className="vo-select"
              value={centreCatFilter}
              onChange={(e) => setCentreCatFilter(e.target.value)}
              aria-label="Filter by service category"
            >
              <option value="all">All Service Categories</option>
              {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              className="vo-select"
              value={centreDistrictFilter}
              onChange={(e) => setCentreDistrictFilter(e.target.value)}
              aria-label="Filter by district"
            >
              <option value="all">All Districts</option>
              <option value="Colombo">Colombo</option>
              <option value="Kandy">Kandy</option>
            </select>
            <select
              className="vo-select"
              value={centreAvailFilter}
              onChange={(e) => setCentreAvailFilter(e.target.value)}
              aria-label="Filter by availability"
            >
              <option value="all">Any Availability</option>
              <option value="available">Available</option>
              <option value="booking_only">Booking Only</option>
            </select>
            <button
              type="button"
              className="vo-btn vo-btn--secondary vo-btn--sm"
              onClick={() => {
                setCentreSearch('');
                setCentreTypeFilter('all');
                setCentreCatFilter('all');
                setCentreDistrictFilter('all');
                setCentreAvailFilter('all');
              }}
            >
              Clear Filters
            </button>
          </div>

          <div style={{ fontSize: '0.84rem', color: '#64748b', fontWeight: 600 }}>
            Showing {filteredCentres.length} demonstration service centre(s)
          </div>

          {filteredCentres.length === 0 ? (
            <div className="vo-empty-state">
              <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No matching service centres</h3>
              <p style={{ margin: '0 0 14px', fontSize: '0.88rem' }}>
                Try clearing filters or switching vehicle context to Search Without Vehicle.
              </p>
            </div>
          ) : (
            <div className="vo-vehicles-grid">
              {filteredCentres.map((centre) => (
                <article key={centre.id} className="vo-vehicle-card">
                  <div className="vo-vehicle-media" style={{ height: '124px' }}>
                    <div className="vo-vehicle-fallback-icon">
                      <span>Service Centre</span>
                    </div>
                    <div className="vo-vehicle-top-badges">
                      <span className={`vo-badge ${centre.availability === 'available' ? 'vo-badge--green' : 'vo-badge--amber'}`}>
                        {centre.availability === 'available' ? 'Available' : 'Booking Only'}
                      </span>
                      <span className="vo-badge vo-badge--slate">Demo</span>
                    </div>
                  </div>

                  <div className="vo-vehicle-body">
                    <div>
                      <h3 className="vo-vehicle-title">{centre.business_name}</h3>
                      <div className="vo-vehicle-sub">{centre.business_category}</div>
                    </div>

                    <div className="vo-vehicle-specs">
                      <div>
                        <span className="vo-spec-label">Location</span>
                        <span className="vo-spec-value">{centre.city}, {centre.district}</span>
                      </div>
                      <div>
                        <span className="vo-spec-label">Hours</span>
                        <span className="vo-spec-value">{centre.working_hours}</span>
                      </div>
                      <div style={{ gridColumn: '1 / -1' }}>
                        <span className="vo-spec-label">Supported Vehicles</span>
                        <span className="vo-spec-value">{centre.supported_vehicle_types.join(', ')}</span>
                      </div>
                    </div>

                    <div className="vo-vehicle-actions">
                      <button
                        type="button"
                        className="vo-btn vo-btn--primary vo-btn--sm"
                        onClick={() => setBookingState({ isOpen: true, centre, service: centre.services?.[0] || null })}
                      >
                        Book Service
                      </button>
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => setDetailsProvider(centre)}
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => openOnMap(centre)}
                      >
                        View on Map
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: MECHANICS ───────────────────────────────────────────── */}
      {activeTab === 'mechanics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="vo-toolbar">
            <input
              type="search"
              className="vo-search-input"
              value={mechSearch}
              onChange={(e) => setMechSearch(e.target.value)}
              placeholder="Search mechanics by name, skill, city, or district..."
              aria-label="Search mechanics"
            />
            <select
              className="vo-select"
              value={mechTypeFilter}
              onChange={(e) => setMechTypeFilter(e.target.value)}
              aria-label="Filter mechanics by vehicle type"
            >
              <option value="all">All Vehicle Types</option>
              {VEHICLE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select
              className="vo-select"
              value={mechSkillFilter}
              onChange={(e) => setMechSkillFilter(e.target.value)}
              aria-label="Filter mechanics by specialisation"
            >
              <option value="all">All Specialisations</option>
              {BREAKDOWN_CATEGORIES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select
              className="vo-select"
              value={mechAvailFilter}
              onChange={(e) => setMechAvailFilter(e.target.value)}
              aria-label="Filter mechanics by availability"
            >
              <option value="all">Any Availability</option>
              <option value="available">Available</option>
              <option value="busy">Busy</option>
            </select>
            <input
              type="number"
              min={0}
              className="vo-select"
              style={{ width: '140px' }}
              value={mechMinExp}
              onChange={(e) => setMechMinExp(e.target.value)}
              placeholder="Min Exp (yrs)"
              aria-label="Minimum years of experience"
            />
            <select
              className="vo-select"
              value={mechSort}
              onChange={(e) => setMechSort(e.target.value)}
              aria-label="Sort mechanics"
            >
              <option value="experience_desc">Experience: High to Low</option>
              <option value="name_asc">Name: A–Z</option>
            </select>
            <button
              type="button"
              className="vo-btn vo-btn--secondary vo-btn--sm"
              onClick={() => {
                setMechSearch('');
                setMechTypeFilter('all');
                setMechSkillFilter('all');
                setMechAvailFilter('all');
                setMechMinExp('');
              }}
            >
              Clear Filters
            </button>
          </div>

          {filteredMechanics.length === 0 ? (
            <div className="vo-empty-state">No mechanics match your current filters.</div>
          ) : (
            <div className="vo-vehicles-grid">
              {filteredMechanics.map((mech) => (
                <article key={mech.id} className="vo-vehicle-card">
                  <div className="vo-vehicle-body">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div>
                        <h3 className="vo-vehicle-title">{mech.name}</h3>
                        <div className="vo-vehicle-sub">{mech.business_name}</div>
                      </div>
                      <span className={`vo-badge ${mech.availability === 'available' ? 'vo-badge--green' : 'vo-badge--amber'}`}>
                        {mech.availability === 'available' ? 'Available' : 'Busy'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {mech.repair_skills.map((s) => (
                        <span key={s} className="vo-badge vo-badge--blue">{s}</span>
                      ))}
                    </div>

                    <div className="vo-vehicle-specs">
                      <div>
                        <span className="vo-spec-label">Service Area</span>
                        <span className="vo-spec-value">{mech.service_area}</span>
                      </div>
                      <div>
                        <span className="vo-spec-label">Experience</span>
                        <span className="vo-spec-value">{mech.experience_years} years</span>
                      </div>
                      <div>
                        <span className="vo-spec-label">Call-Out Fee</span>
                        <span className="vo-spec-value">
                          {typeof mech.callout_fee === 'number'
                            ? `LKR ${mech.callout_fee.toLocaleString()}`
                            : 'Not listed'}
                        </span>
                      </div>
                      <div>
                        <span className="vo-spec-label">Vehicles</span>
                        <span className="vo-spec-value">{mech.supported_vehicle_types.join(', ')}</span>
                      </div>
                    </div>

                    <div className="vo-vehicle-actions">
                      <button
                        type="button"
                        className="vo-btn vo-btn--primary vo-btn--sm"
                        onClick={() =>
                          navigate(`/vehicle-owner/emergency-assistance?mechanicId=${encodeURIComponent(mech.id)}`)
                        }
                      >
                        Request Assistance
                      </button>
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => setDetailsProvider(mech)}
                      >
                        View Profile
                      </button>
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => openOnMap(mech)}
                      >
                        Map
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: MAP VIEW ────────────────────────────────────────────── */}
      {activeTab === 'map' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="vo-toolbar">
            <input
              type="search"
              className="vo-search-input"
              value={mapLocationQuery}
              onChange={(e) => setMapLocationQuery(e.target.value)}
              placeholder="Filter providers by city, district, or address..."
              aria-label="Search map location"
            />
            <select
              className="vo-select"
              value={mapCategory}
              onChange={(e) => setMapCategory(e.target.value)}
              aria-label="Filter map provider category"
            >
              <option value="all">All Provider Categories</option>
              <option value="garage">Service Centres</option>
              <option value="mechanic">Mechanics</option>
              <option value="shop">Spare Part Shops</option>
            </select>
            <select
              className="vo-select"
              value={mapRadius}
              onChange={(e) => setMapRadius(e.target.value)}
              aria-label="Select search radius"
            >
              <option value="5">Radius: 5 km (Phase 16)</option>
              <option value="10">Radius: 10 km (Phase 16)</option>
              <option value="25">Radius: 25 km (Phase 16)</option>
              <option value="50">Radius: 50 km (Phase 16)</option>
            </select>
            <button type="button" className="vo-btn vo-btn--primary vo-btn--sm" onClick={handleUseMyLocation}>
              Use My Location
            </button>
          </div>

          {geoState.message && (
            <div className={geoState.status === 'error' ? 'vo-field-err' : 'vo-demo-banner'}>
              <span>
                {geoState.message}
                {geoState.coords && ` (Lat: ${geoState.coords.lat}, Lng: ${geoState.coords.lng})`}
              </span>
            </div>
          )}

          <div className="vo-dash-grid">
            {/* Map Display Container (Honest Phase 16 Placeholder) */}
            <section className="vo-card">
              <div className="vo-card-head">
                <h3 className="vo-card-title">Interactive Map (Google Maps Pending Phase 16)</h3>
                <span className="vo-badge vo-badge--amber">Map Pending Phase 16</span>
              </div>
              <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    minHeight: '280px',
                    borderRadius: '12px',
                    border: '2px dashed #cbd5e1',
                    background: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px',
                    textAlign: 'center',
                    gap: '10px',
                  }}
                >
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                    Google Maps Display Unavailable in Phase 05.3
                  </div>
                  <p style={{ margin: 0, maxWidth: '460px', fontSize: '0.86rem', color: '#64748b', lineHeight: 1.55 }}>
                    Live map tiles, geocoding, distance calculations, and turn-by-turn directions
                    will be integrated in Phase 16. Select a provider from the side list to inspect
                    their address and details.
                  </p>
                  {selectedMapProvider && (
                    <div
                      style={{
                        background: '#ffffff',
                        border: '1px solid #bfdbfe',
                        borderRadius: '10px',
                        padding: '12px 16px',
                        maxWidth: '420px',
                        width: '100%',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{selectedMapProvider.business_name}</div>
                      <div style={{ fontSize: '0.8rem', color: '#475569', margin: '4px 0 10px' }}>
                        {selectedMapProvider.address || selectedMapProvider.service_area} ({selectedMapProvider.city})
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="vo-btn vo-btn--primary vo-btn--sm"
                          onClick={() => setDetailsProvider(selectedMapProvider)}
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          className="vo-btn vo-btn--secondary vo-btn--sm"
                          onClick={() => showToast('Directions will be available once Google Maps is integrated in Phase 16.')}
                        >
                          Directions (Phase 16)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Provider Side Panel */}
            <section className="vo-card">
              <div className="vo-card-head">
                <h3 className="vo-card-title">Providers ({filteredMapProviders.length})</h3>
              </div>
              <div className="vo-card-body" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                {filteredMapProviders.length === 0 ? (
                  <div className="vo-empty-state">No providers match this location filter.</div>
                ) : (
                  <div className="vo-list">
                    {filteredMapProviders.map((p) => (
                      <div
                        key={p.id}
                        className="vo-list-item"
                        style={{
                          borderColor: selectedMapProvider?.id === p.id ? '#2563eb' : '#e2e8f0',
                          background: selectedMapProvider?.id === p.id ? '#eff6ff' : '#f8fafc',
                        }}
                      >
                        <div>
                          <div className="vo-list-title">{p.business_name}</div>
                          <div className="vo-list-sub">
                            {p.provider_type === 'garage'
                              ? 'Service Centre'
                              : p.provider_type === 'mechanic'
                                ? 'Mechanic'
                                : 'Spare Part Shop'}{' '}
                            &bull; {p.city}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="vo-btn vo-btn--secondary vo-btn--sm"
                          onClick={() => setSelectedMapProviderId(p.id)}
                        >
                          Select
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Provider Details Modal */}
      <ProviderDetailsModal
        provider={detailsProvider}
        onClose={() => setDetailsProvider(null)}
        onBookService={(centre, service) => setBookingState({ isOpen: true, centre, service })}
        onViewLocation={openOnMap}
      />

      {/* Service Booking Modal */}
      <ServiceBookingModal
        isOpen={bookingState.isOpen}
        serviceCentre={bookingState.centre}
        initialService={bookingState.service}
        onClose={() => setBookingState({ isOpen: false, centre: null, service: null })}
        onBooked={(booking) =>
          showToast(`Demonstration booking ${booking.reference_no} saved to your session.`)
        }
      />
    </div>
  );
}
