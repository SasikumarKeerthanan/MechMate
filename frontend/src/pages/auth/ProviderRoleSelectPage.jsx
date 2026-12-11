import React from 'react';
import { Link } from 'react-router-dom';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './Auth.css';

const PROVIDER_CATEGORIES = [
  {
    type: 'shop',
    title: 'Spare Part Shop Owner',
    description:
      'Manage spare part listings, inventory, prices and customer inquiries.',
    route: '/provider/register/shop',
  },
  {
    type: 'garage',
    title: 'Service Centre / Garage Owner',
    description:
      'Manage service listings, business information and customer service requests.',
    route: '/provider/register/garage',
  },
  {
    type: 'mechanic',
    title: 'Mechanic',
    description:
      'Manage professional profiles, availability and vehicle assistance requests.',
    route: '/provider/register/mechanic',
  },
];

export default function ProviderRoleSelectPage() {
  useDocumentTitle('MechMate | Provider Registration');

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: '520px' }}>
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h2 className="auth-title">Provider Registration</h2>
        <p className="auth-subtitle">
          Select your service provider category to continue registration.
        </p>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            marginBottom: '20px',
            textAlign: 'left',
          }}
        >
          {PROVIDER_CATEGORIES.map((cat) => (
            <Link
              key={cat.type}
              to={cat.route}
              style={{
                display: 'block',
                background: '#f8fafc',
                border: '1.5px solid #e2e8f0',
                borderRadius: '12px',
                padding: '14px 16px',
                textDecoration: 'none',
                transition: 'border-color 0.16s ease, background-color 0.16s ease',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '4px',
                }}
              >
                <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                  {cat.title}
                </span>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#2563eb' }}>
                  Select &rarr;
                </span>
              </div>
              <p style={{ fontSize: '0.83rem', color: '#64748b', margin: 0, lineHeight: 1.45 }}>
                {cat.description}
              </p>
            </Link>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'center' }}>
          <Link to="/provider/login" className="auth-back-link">
            Already registered? Sign In to Provider Portal
          </Link>
          <Link to="/" className="auth-back-link" style={{ color: '#64748b' }}>
            &larr; Back to MechMate Home
          </Link>
        </div>
      </div>
    </div>
  );
}
