import React from 'react';
import { Link } from 'react-router-dom';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './Auth.css';

const PORTAL_CONFIGS = {
  'vehicle-owner-login': {
    docTitle: 'MechMate | Vehicle Owner Login',
    title: 'Vehicle Owner Login',
    subtitle:
      'Access your vehicle diagnostics, spare part searches, and service requests.',
    notice:
      'Vehicle Owner authentication and dashboard access will be implemented in Phase 03.',
    links: [
      { to: '/vehicle-owner/register', label: 'Create a Vehicle Owner account' },
      { to: '/vehicle-owner/forgot-password', label: 'Forgot password?' },
    ],
  },
  'vehicle-owner-register': {
    docTitle: 'MechMate | Vehicle Owner Registration',
    title: 'Vehicle Owner Registration',
    subtitle:
      'Create a Vehicle Owner account to manage your vehicle care on MechMate.',
    notice:
      'Vehicle Owner registration and Firebase Authentication integration will be implemented in Phase 03.',
    links: [
      { to: '/vehicle-owner/login', label: 'Already have an account? Login' },
    ],
  },
  'vehicle-owner-forgot': {
    docTitle: 'MechMate | Vehicle Owner Password Recovery',
    title: 'Vehicle Owner Password Recovery',
    subtitle: 'Reset the password for your Vehicle Owner account.',
    notice:
      'Vehicle Owner password recovery will be implemented in Phase 03.',
    links: [
      { to: '/vehicle-owner/login', label: 'Return to Vehicle Owner Login' },
    ],
  },
  'provider-login': {
    docTitle: 'MechMate | Provider Login',
    title: 'Provider Login',
    subtitle:
      'Unified sign-in portal for Spare Part Shop Owners, Service Centre / Garage Owners, and Mechanics.',
    notice:
      'Role-aware provider authentication and automatic dashboard redirection will be implemented in Phase 03.',
    links: [
      { to: '/provider/register', label: 'Register as a Provider' },
      { to: '/provider/forgot-password', label: 'Forgot password?' },
    ],
  },
  'provider-register': {
    docTitle: 'MechMate | Provider Registration',
    title: 'Provider Registration',
    subtitle:
      'Choose your service provider category to join the MechMate platform.',
    notice:
      'Provider onboarding and role-based registration workflows will be implemented in Phase 03.',
    showProviderRoles: true,
    links: [
      { to: '/provider/login', label: 'Already registered? Provider Login' },
    ],
  },
  'provider-forgot': {
    docTitle: 'MechMate | Provider Password Recovery',
    title: 'Provider Password Recovery',
    subtitle: 'Reset the password for your MechMate Provider account.',
    notice:
      'Provider password recovery will be implemented in Phase 03.',
    links: [
      { to: '/provider/login', label: 'Return to Provider Login' },
    ],
  },
};

const PROVIDER_ROLES = [
  {
    name: 'Spare Part Shop Owner',
    desc: 'Manage spare part listings, inventory, prices and customer inquiries.',
  },
  {
    name: 'Service Centre / Garage Owner',
    desc: 'Manage service listings, business information and customer service requests.',
  },
  {
    name: 'Mechanic',
    desc: 'Manage professional profiles, availability and vehicle assistance requests.',
  },
];

export default function PortalAuthPlaceholder({ portalKey }) {
  const config =
    PORTAL_CONFIGS[portalKey] || PORTAL_CONFIGS['vehicle-owner-login'];
  useDocumentTitle(config.docTitle);

  return (
    <div className="auth-page">
      <div
        className="auth-card"
        style={{ maxWidth: config.showProviderRoles ? '520px' : '440px' }}
      >
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h1 className="auth-title">{config.title}</h1>
        <p className="auth-subtitle">{config.subtitle}</p>

        {config.showProviderRoles && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              marginBottom: '18px',
              textAlign: 'left',
            }}
          >
            {PROVIDER_ROLES.map((role) => (
              <div
                key={role.name}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '12px 14px',
                }}
              >
                <div
                  style={{
                    fontSize: '0.9rem',
                    fontWeight: 700,
                    color: '#0f172a',
                    marginBottom: '3px',
                  }}
                >
                  {role.name}
                </div>
                <div
                  style={{
                    fontSize: '0.82rem',
                    color: '#64748b',
                    lineHeight: 1.45,
                  }}
                >
                  {role.desc}
                </div>
              </div>
            ))}
          </div>
        )}

        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: '#1e40af',
            borderRadius: '10px',
            padding: '13px 15px',
            fontSize: '0.86rem',
            lineHeight: 1.55,
            marginBottom: '18px',
            textAlign: 'left',
          }}
          role="note"
        >
          <strong>Phase 03 Pending:</strong> {config.notice}
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          {config.links.map((item) => (
            <Link key={item.to} to={item.to} className="auth-back-link">
              {item.label}
            </Link>
          ))}
          <Link to="/" className="auth-back-link" style={{ marginTop: '8px', color: '#475569' }}>
            &larr; Back to MechMate Home
          </Link>
        </div>
      </div>
    </div>
  );
}
