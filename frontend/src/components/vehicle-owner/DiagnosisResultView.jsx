import React from 'react';
import { Link } from 'react-router-dom';

function getSeverityClass(severity) {
  const s = String(severity || '').toLowerCase();
  if (s === 'low') return 'vo-sev--low';
  if (s === 'moderate' || s === 'medium') return 'vo-sev--moderate';
  if (s === 'high') return 'vo-sev--high';
  if (s === 'critical') return 'vo-sev--critical';
  return 'vo-sev--unknown';
}

export default function DiagnosisResultView({
  result,
  onStartNewDiagnosis,
  onViewHistory,
  showFooterActions = true,
}) {
  if (!result) return null;

  const vehicleQuery = result.vehicle_id
    ? `?vehicleId=${encodeURIComponent(result.vehicle_id)}`
    : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {result.is_demo_fixture && (
        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            borderRadius: '10px',
            padding: '12px 14px',
            fontSize: '0.84rem',
            lineHeight: 1.5,
          }}
          role="note"
        >
          <strong>Demonstration Example Only:</strong> This is a static sample diagnosis fixture for
          UI preview. It is not a real AI assessment of your vehicle.
        </div>
      )}

      {/* Header Metadata */}
      <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <div>
          <span className="vo-spec-label">Reference No.</span>
          <span className="vo-spec-value">{result.reference_no || result.id}</span>
        </div>
        <div>
          <span className="vo-spec-label">Date</span>
          <span className="vo-spec-value">{result.date}</span>
        </div>
        <div>
          <span className="vo-spec-label">Vehicle</span>
          <span className="vo-spec-value">{result.vehicle_name}</span>
        </div>
        <div>
          <span className="vo-spec-label">Severity Indicator</span>
          <span className={`vo-sev-badge ${getSeverityClass(result.severity)}`}>
            {result.severity || 'Unknown'}
          </span>
        </div>
      </div>

      {/* Reported Symptoms & Summary */}
      <div className="vo-list-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
        <div className="vo-list-title">Reported Symptoms</div>
        <div className="vo-list-sub" style={{ color: '#1e293b', lineHeight: 1.55 }}>
          {result.symptoms}
        </div>
      </div>

      <div className="vo-list-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
        <div className="vo-list-title">Problem Summary</div>
        <div className="vo-list-sub" style={{ color: '#1e293b', lineHeight: 1.55 }}>
          {result.summary}
        </div>
      </div>

      {/* Causes, Inspection Steps, Suggested Actions */}
      <div className="vo-dash-grid">
        <div className="vo-card">
          <div className="vo-card-head">
            <h4 className="vo-card-title">Possible Causes</h4>
          </div>
          <div className="vo-card-body">
            {(result.possible_causes || []).length === 0 ? (
              <p className="vo-list-sub">Insufficient information to list possible causes.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.65 }}>
                {result.possible_causes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="vo-card">
          <div className="vo-card-head">
            <h4 className="vo-card-title">Recommended Inspection Steps</h4>
          </div>
          <div className="vo-card-body">
            {(result.inspection_steps || []).length === 0 ? (
              <p className="vo-list-sub">No inspection steps provided.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.65 }}>
                {result.inspection_steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="vo-dash-grid">
        <div className="vo-card">
          <div className="vo-card-head">
            <h4 className="vo-card-title">Suggested Maintenance Actions</h4>
          </div>
          <div className="vo-card-body">
            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.65 }}>
              {(result.suggested_actions || []).map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="vo-card">
          <div className="vo-card-head">
            <h4 className="vo-card-title">Recommended Parts &amp; Services</h4>
          </div>
          <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <span className="vo-spec-label" style={{ marginBottom: '4px' }}>Spare Parts</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(result.recommended_parts || []).map((p) => (
                  <span key={p} className="vo-badge vo-badge--blue">{p}</span>
                ))}
              </div>
            </div>
            <div>
              <span className="vo-spec-label" style={{ marginBottom: '4px' }}>Service Categories</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(result.recommended_services || []).map((s) => (
                  <span key={s} className="vo-badge vo-badge--green">{s}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Safety Notice */}
      <div
        style={{
          background: '#fef2f2',
          border: '1px solid #fecaca',
          color: '#991b1b',
          borderRadius: '10px',
          padding: '12px 14px',
          fontSize: '0.83rem',
          lineHeight: 1.5,
        }}
      >
        <strong>Safety &amp; Professional Inspection Notice:</strong> AI-assisted vehicle diagnosis is
        informational only and is not a substitute for a physical inspection by a qualified mechanic.
      </div>

      {showFooterActions && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <Link
            to={`/vehicle-owner/spare-parts${vehicleQuery}`}
            className="vo-btn vo-btn--primary vo-btn--sm"
          >
            Find Recommended Spare Parts
          </Link>
          <Link
            to={`/vehicle-owner/service-providers${vehicleQuery}`}
            className="vo-btn vo-btn--secondary vo-btn--sm"
          >
            Find Suitable Service Providers
          </Link>
          {result.vehicle_id && (
            <Link
              to="/vehicle-owner/my-vehicles"
              className="vo-btn vo-btn--secondary vo-btn--sm"
            >
              View Vehicle Details
            </Link>
          )}
          {onStartNewDiagnosis && (
            <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={onStartNewDiagnosis}>
              Start New Diagnosis
            </button>
          )}
          {onViewHistory && (
            <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={onViewHistory}>
              View Diagnosis History
            </button>
          )}
        </div>
      )}
    </div>
  );
}
