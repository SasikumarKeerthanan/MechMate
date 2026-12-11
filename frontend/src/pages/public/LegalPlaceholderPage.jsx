import React from 'react';
import { Link } from 'react-router-dom';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import '../auth/Auth.css';

const LEGAL_PAGES = {
  privacy: {
    docTitle: 'MechMate | Privacy Policy',
    title: 'Privacy Policy',
    subtitle:
      'Details on how MechMate handles vehicle owner and provider data.',
    notice:
      'The full Privacy Policy document is pending implementation and will be published prior to public user onboarding.',
  },
  terms: {
    docTitle: 'MechMate | Terms and Conditions',
    title: 'Terms and Conditions',
    subtitle:
      'Platform usage terms for vehicle owners and automotive service providers.',
    notice:
      'The full Terms and Conditions document is pending implementation and will be published prior to public user onboarding.',
  },
};

export default function LegalPlaceholderPage({ type = 'privacy' }) {
  const config = LEGAL_PAGES[type] || LEGAL_PAGES.privacy;
  useDocumentTitle(config.docTitle);

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: '520px' }}>
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h1 className="auth-title">{config.title}</h1>
        <p className="auth-subtitle">{config.subtitle}</p>

        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            borderRadius: '10px',
            padding: '14px 16px',
            fontSize: '0.88rem',
            lineHeight: 1.55,
            marginBottom: '20px',
            textAlign: 'left',
          }}
          role="note"
        >
          <strong>Pending Implementation:</strong> {config.notice}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Link to="/" className="auth-back-link">
            &larr; Back to MechMate Home
          </Link>
        </div>
      </div>
    </div>
  );
}
