import React from 'react';
import { Link } from 'react-router-dom';
import './MechanicPages.css';

export default function MechanicPlaceholderPage({ title, phase, description, plannedSections = [] }) {
  return (
    <div className="mc-page">
      <div className="mc-demo-banner" role="note">
        <span>
          <strong>{title} ({phase}):</strong> This interface is scheduled for implementation in{' '}
          {phase}.
        </span>
        <span className="mc-badge mc-badge--blue">{phase} Placeholder</span>
      </div>

      <section className="mc-card mc-card--padded">
        <h2 style={{ margin: '0 0 8px', fontSize: '1.2rem', color: '#0f172a' }}>{title}</h2>
        <p style={{ margin: '0 0 16px', fontSize: '0.9rem', color: '#475569', lineHeight: 1.55 }}>
          {description}
        </p>

        {plannedSections.length > 0 && (
          <div style={{ marginBottom: '18px' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
              Planned Sections
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {plannedSections.map((sec) => (
                <span key={sec} className="mc-badge mc-badge--slate">
                  {sec}
                </span>
              ))}
            </div>
          </div>
        )}

        <Link to="/mechanic/dashboard" className="mc-btn mc-btn--primary mc-btn--sm">
          Back to Dashboard
        </Link>
      </section>
    </div>
  );
}
