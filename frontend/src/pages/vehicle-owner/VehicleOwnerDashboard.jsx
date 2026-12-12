import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import { vehicleOwnerApi } from '../../api/services';
import './VehicleOwnerPages.css';

function formatKpiCount(val, isLoading) {
  if (isLoading) return '…';
  if (val === null || val === undefined) return 'Unavailable';
  return val;
}

export default function VehicleOwnerDashboard() {
  const { user } = useAuth();
  const {
    isDemonstrationMode,
    vehicles,
    activeRequests,
    serviceBookings,
    diagnosisRecords,
    recentActivities,
    recommendations,
    dashboardVersion,
  } = useVehicleOwner();

  const [liveSummary, setLiveSummary] = useState(null);
  const [liveRecentActivities, setLiveRecentActivities] = useState([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [liveRetry, setLiveRetry] = useState(0);

  useEffect(() => {
    if (isDemonstrationMode) return;
    const controller = new AbortController();
    setLiveLoading(true);
    setLiveError('');

    Promise.all([
      vehicleOwnerApi.getDashboard({ signal: controller.signal }),
      vehicleOwnerApi.getDashboardRecentActivities({ limit: 6 }, { signal: controller.signal }),
    ])
      .then(([sumRes, actRes]) => {
        if (controller.signal.aborted) return;
        setLiveSummary(sumRes.data?.dashboard || sumRes.data?.data?.dashboard || null);
        const acts = actRes.data?.items || actRes.data?.data?.items || [];
        setLiveRecentActivities(Array.isArray(acts) ? acts : []);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setLiveSummary(null);
        setLiveRecentActivities([]);
        setLiveError(err?.response?.data?.message || 'Unable to load dashboard summary.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLiveLoading(false);
      });

    return () => controller.abort();
  }, [isDemonstrationMode, dashboardVersion, liveRetry]);

  const firstName = (liveSummary?.owner?.name || user?.name || 'Vehicle Owner').split(' ')[0];

  // Prioritise default vehicle first, show up to 3 in preview
  const previewVehicles = [...vehicles]
    .sort((a, b) => Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)))
    .slice(0, 3);

  const vehicleCountDisplay = isDemonstrationMode
    ? vehicles.length
    : formatKpiCount(liveSummary?.vehicles?.total_active ?? vehicles.length, liveLoading && !liveSummary);
  const activeReqCountDisplay = isDemonstrationMode
    ? activeRequests.length
    : formatKpiCount(liveSummary?.mechanic_requests?.active_count, liveLoading && !liveSummary);
  const bookingCountDisplay = isDemonstrationMode
    ? serviceBookings.length
    : formatKpiCount(liveSummary?.service_bookings?.upcoming_count, liveLoading && !liveSummary);
  const diagCountDisplay = isDemonstrationMode
    ? diagnosisRecords.length
    : formatKpiCount(liveSummary?.diagnoses?.eligible_count, liveLoading && !liveSummary);

  return (
    <div className="vo-page">
      {isDemonstrationMode && (
        <div className="vo-demo-banner" role="note">
          <span>
            <strong>Demonstration Mode (Phase 05.1):</strong> Vehicle, booking, and diagnosis
            summaries below use isolated frontend demonstration data until Phase 06 backend APIs are connected.
          </span>
          <span className="vo-badge vo-badge--blue">Frontend Preview</span>
        </div>
      )}

      {!isDemonstrationMode && liveError && (
        <div className="vo-empty-state" role="alert">
          <p style={{ margin: '0 0 10px', color: '#b91c1c' }}>{liveError}</p>
          <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={() => setLiveRetry((t) => t + 1)}>
            Retry
          </button>
        </div>
      )}

      {/* 9.1 Welcome Section */}
      <section className="vo-welcome-card">
        <div>
          <h2 className="vo-welcome-title">Welcome back, {firstName}</h2>
          <p className="vo-welcome-desc">
            Manage your vehicles, explore planned diagnostic tools, locate spare parts, and
            connect with trusted service centres and mechanics across MechMate.
          </p>
        </div>
        <div className="vo-welcome-actions">
          <Link to="/vehicle-owner/my-vehicles?action=add" className="vo-btn vo-btn--primary">
            + Add Vehicle
          </Link>
          <Link to="/vehicle-owner/diagnosis" className="vo-btn vo-btn--dark-outline">
            Diagnose Vehicle
          </Link>
        </div>
      </section>

      {/* 9.2 Summary Cards */}
      <section className="vo-kpi-grid" aria-label="Account summaries">
        <Link to="/vehicle-owner/my-vehicles" className="vo-kpi-card" style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff' }}>
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
              <circle cx="7.5" cy="17.5" r="1.5" />
              <circle cx="16.5" cy="17.5" r="1.5" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{vehicleCountDisplay}</div>
            <div className="vo-kpi-label">My Vehicles</div>
          </div>
        </Link>

        <Link to="/vehicle-owner/activities?tab=requests" className="vo-kpi-card" style={{ '--kpi-accent': '#dc2626', '--kpi-bg': '#fef2f2' }}>
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{activeReqCountDisplay}</div>
            <div className="vo-kpi-label">Active Mechanic Requests</div>
          </div>
        </Link>

        <Link to="/vehicle-owner/activities?tab=bookings" className="vo-kpi-card" style={{ '--kpi-accent': '#0d9488', '--kpi-bg': '#f0fdfa' }}>
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{bookingCountDisplay}</div>
            <div className="vo-kpi-label">Upcoming Service Bookings</div>
          </div>
        </Link>

        <Link to="/vehicle-owner/diagnosis" className="vo-kpi-card" style={{ '--kpi-accent': '#6366f1', '--kpi-bg': '#eef2ff' }}>
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 3v2" />
              <path d="M15 3v2" />
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M7 12h2l1.5-2.5L13 14l1.5-2H17" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{diagCountDisplay}</div>
            <div className="vo-kpi-label">Diagnosis Records</div>
          </div>
        </Link>
      </section>

      {/* 9.3 Quick Actions */}
      <section aria-label="Quick actions">
        <div className="vo-quick-grid">
          <Link to="/vehicle-owner/diagnosis" className="vo-quick-card">
            <span className="vo-badge vo-badge--blue" style={{ alignSelf: 'flex-start' }}>Phase 05.2</span>
            <span className="vo-quick-title">Diagnose Vehicle</span>
            <span className="vo-quick-desc">Describe symptoms to explore vehicle issue guidance.</span>
          </Link>

          <Link to="/vehicle-owner/spare-parts" className="vo-quick-card">
            <span className="vo-badge vo-badge--blue" style={{ alignSelf: 'flex-start' }}>Phase 05.2</span>
            <span className="vo-quick-title">Find Spare Parts</span>
            <span className="vo-quick-desc">Search compatible parts and compare shop listings.</span>
          </Link>

          <Link to="/vehicle-owner/service-providers" className="vo-quick-card">
            <span className="vo-badge vo-badge--blue" style={{ alignSelf: 'flex-start' }}>Phase 05.3</span>
            <span className="vo-quick-title">Find Service Providers</span>
            <span className="vo-quick-desc">Discover nearby service centres, shops, and mechanics.</span>
          </Link>

          <Link to="/vehicle-owner/emergency-assistance" className="vo-quick-card vo-quick-card--emergency">
            <span className="vo-badge vo-badge--amber" style={{ alignSelf: 'flex-start' }}>Phase 05.3</span>
            <span className="vo-quick-title">Request Emergency Assistance</span>
            <span className="vo-quick-desc">Request on-spot mechanic support for breakdowns.</span>
          </Link>
        </div>
      </section>

      {/* 9.4 My Vehicles Preview & 9.5 Active Requests / Bookings */}
      <div className="vo-dash-grid">
        <section className="vo-card">
          <div className="vo-card-head">
            <h3 className="vo-card-title">My Vehicles Preview</h3>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              <Link to="/vehicle-owner/my-vehicles?action=add" className="vo-btn vo-btn--primary vo-btn--sm">
                + Add Vehicle
              </Link>
              <Link to="/vehicle-owner/my-vehicles" className="vo-link">
                View All Vehicles &rarr;
              </Link>
            </div>
          </div>

          <div className="vo-card-body">
            {previewVehicles.length === 0 ? (
              <div className="vo-empty-state">
                <p style={{ margin: '0 0 12px', fontWeight: 600 }}>No vehicles registered yet.</p>
                <Link to="/vehicle-owner/my-vehicles?action=add" className="vo-btn vo-btn--primary vo-btn--sm">
                  Add Your First Vehicle
                </Link>
              </div>
            ) : (
              <div className="vo-list">
                {previewVehicles.map((v) => (
                  <div key={v.id} className="vo-list-item">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      {v.image_url ? (
                        <img
                          src={v.image_url}
                          alt={v.nickname || `${v.brand} ${v.model}`}
                          style={{ width: '54px', height: '42px', objectFit: 'cover', borderRadius: '8px' }}
                        />
                      ) : (
                        <span
                          style={{
                            width: '44px',
                            height: '44px',
                            borderRadius: '10px',
                            background: '#eff6ff',
                            color: '#2563eb',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
                            <circle cx="7.5" cy="17.5" r="1.5" />
                            <circle cx="16.5" cy="17.5" r="1.5" />
                          </svg>
                        </span>
                      )}
                      <div>
                        <div className="vo-list-title">
                          {v.nickname?.trim() || `${v.brand} ${v.model}`}
                        </div>
                        <div className="vo-list-sub">
                          {v.vehicle_type} &bull; {v.brand} {v.model} ({v.year})
                          {v.registration_number ? ` • ${v.registration_number}` : ''}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {v.is_default && <span className="vo-badge vo-badge--green">Default</span>}
                      <Link to="/vehicle-owner/my-vehicles" className="vo-btn vo-btn--secondary vo-btn--sm">
                        Manage
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 9.5 Active Requests & Service Bookings */}
        <section className="vo-card">
          <div className="vo-card-head">
            <h3 className="vo-card-title">Active Requests &amp; Bookings</h3>
            <Link to="/vehicle-owner/activities" className="vo-link">
              View Activities &rarr;
            </Link>
          </div>
          <div className="vo-card-body">
            <div className="vo-list">
              {activeRequests.map((req) => (
                <div key={req.id} className="vo-list-item">
                  <div>
                    <div className="vo-list-title">{req.type}</div>
                    <div className="vo-list-sub">
                      {req.vehicle_name} &bull; {req.date}
                    </div>
                  </div>
                  <span className="vo-badge vo-badge--amber">{req.status}</span>
                </div>
              ))}

              {serviceBookings.map((b) => (
                <div key={b.id} className="vo-list-item">
                  <div>
                    <div className="vo-list-title">{b.service_name}</div>
                    <div className="vo-list-sub">
                      {b.vehicle_name} &bull; Scheduled: {b.scheduled_date}
                    </div>
                  </div>
                  <span className="vo-badge vo-badge--blue">{b.status}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 9.6 Recent Diagnosis & 9.7 Recent Activities */}
      <div className="vo-dash-grid">
        <section className="vo-card">
          <div className="vo-card-head">
            <h3 className="vo-card-title">{isDemonstrationMode ? 'Recent Diagnosis (Demo Sample)' : 'Account Communication Summary'}</h3>
            <Link to={isDemonstrationMode ? '/vehicle-owner/diagnosis?tab=history' : '/vehicle-owner/messages-support'} className="vo-link">
              {isDemonstrationMode ? 'View History →' : 'Messages & Support →'}
            </Link>
          </div>
          <div className="vo-card-body">
            {!isDemonstrationMode ? (
              <div className="vo-list">
                <div className="vo-list-item">
                  <div>
                    <div className="vo-list-title">Submitted Reviews</div>
                    <div className="vo-list-sub">
                      Pending moderation: {formatKpiCount(liveSummary?.reviews?.pending_count, liveLoading && !liveSummary)} &bull; Published: {formatKpiCount(liveSummary?.reviews?.published_count, liveLoading && !liveSummary)}
                    </div>
                  </div>
                  <span className="vo-badge vo-badge--blue">{formatKpiCount(liveSummary?.reviews?.active_count, liveLoading && !liveSummary)}</span>
                </div>
                <div className="vo-list-item">
                  <div>
                    <div className="vo-list-title">Provider Inquiries</div>
                    <div className="vo-list-sub">
                      Pending: {formatKpiCount(liveSummary?.inquiries?.pending_count, liveLoading && !liveSummary)} &bull; Replied: {formatKpiCount(liveSummary?.inquiries?.replied_count, liveLoading && !liveSummary)}
                    </div>
                  </div>
                  <span className="vo-badge vo-badge--blue">{formatKpiCount(liveSummary?.inquiries?.total_count, liveLoading && !liveSummary)}</span>
                </div>
                <div className="vo-list-item">
                  <div>
                    <div className="vo-list-title">Support Tickets</div>
                    <div className="vo-list-sub">
                      Open: {formatKpiCount(liveSummary?.support_tickets?.open_count, liveLoading && !liveSummary)} &bull; Closed: {formatKpiCount(liveSummary?.support_tickets?.closed_count, liveLoading && !liveSummary)}
                    </div>
                  </div>
                  <span className="vo-badge vo-badge--slate">{formatKpiCount(liveSummary?.support_tickets?.open_count, liveLoading && !liveSummary)}</span>
                </div>
              </div>
            ) : diagnosisRecords.length === 0 ? (
              <div className="vo-empty-state">No diagnosis records yet.</div>
            ) : (
              <div className="vo-list">
                {diagnosisRecords.map((d) => (
                  <div key={d.id} className="vo-list-item">
                    <div>
                      <div className="vo-list-title">{d.vehicle_name}</div>
                      <div className="vo-list-sub" style={{ marginTop: '4px' }}>
                        {d.summary}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '4px' }}>
                        Date: {d.date}
                      </div>
                    </div>
                    <span className="vo-badge vo-badge--slate">{d.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="vo-card">
          <div className="vo-card-head">
            <h3 className="vo-card-title">Recent Activities</h3>
            <Link to="/vehicle-owner/activities" className="vo-link">
              All Activities &rarr;
            </Link>
          </div>
          <div className="vo-card-body">
            {(isDemonstrationMode ? recentActivities : liveRecentActivities).length === 0 ? (
              <div className="vo-empty-state">
                {liveLoading ? 'Loading recent activities...' : 'No recent activities recorded yet.'}
              </div>
            ) : (
              <div className="vo-list">
                {(isDemonstrationMode ? recentActivities : liveRecentActivities).slice(0, 5).map((act) => (
                  <div key={act.activity_id || act.id} className="vo-list-item">
                    <div>
                      <div className="vo-list-title">{act.title}</div>
                      <div className="vo-list-sub">
                        {act.description || act.detail} &bull; {act.timestamp ? String(act.timestamp).slice(0, 10) : act.date}
                      </div>
                    </div>
                    {act.navigation_target ? (
                      <Link to={act.navigation_target} className="vo-badge vo-badge--blue" style={{ textDecoration: 'none' }}>
                        {act.status}
                      </Link>
                    ) : (
                      <span className="vo-badge vo-badge--slate">{act.status}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 9.8 Recommendations */}
      <section className="vo-card">
        <div className="vo-card-head">
          <h3 className="vo-card-title">Vehicle Maintenance Guidance &amp; Recommendations</h3>
          <span className="vo-badge vo-badge--slate">
            {isDemonstrationMode ? 'General & Demo Guidance' : 'AI Recommendations Pending Phases 14–16'}
          </span>
        </div>
        <div className="vo-card-body">
          {!isDemonstrationMode ? (
            <div className="vo-empty-state">
              {liveSummary?.recommendations?.reason ||
                'Personalized AI diagnosis, image part identification, and location-based provider recommendations will be integrated in Phases 14–16.'}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
              {recommendations.map((rec) => (
                <div key={rec.id} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px' }}>
                  <span className="vo-badge vo-badge--blue" style={{ marginBottom: '8px' }}>{rec.tag}</span>
                  <div className="vo-list-title">{rec.title}</div>
                  <p className="vo-list-sub" style={{ margin: '6px 0 0', lineHeight: 1.5 }}>
                    {rec.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
