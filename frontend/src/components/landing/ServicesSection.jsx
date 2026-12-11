import React from 'react';
import {
  DiagnosisIcon,
  CameraPartIcon,
  SearchCompareIcon,
  GarageIcon,
  MapPinIcon,
  EmergencyShieldIcon,
} from './LandingIcons';

const SERVICES = [
  {
    title: 'AI-Powered Vehicle Diagnosis',
    description:
      'Identify possible vehicle problems using symptom descriptions and intelligent diagnostic assistance.',
    icon: DiagnosisIcon,
    iconBg: '#eff6ff',
    iconColor: '#2563eb',
  },
  {
    title: 'Image-Based Spare Part Identification',
    description:
      'Identify vehicle spare parts using uploaded photographs.',
    icon: CameraPartIcon,
    iconBg: '#eef2ff',
    iconColor: '#4f46e5',
  },
  {
    title: 'Spare Parts Search and Comparison',
    description:
      'Discover compatible spare parts and compare prices and availability across shops.',
    icon: SearchCompareIcon,
    iconBg: '#fffbeb',
    iconColor: '#d97706',
  },
  {
    title: 'Service Centre Discovery',
    description:
      'Find suitable service centres and explore available repair and maintenance services.',
    icon: GarageIcon,
    iconBg: '#f0fdfa',
    iconColor: '#0d9488',
  },
  {
    title: 'Nearby Provider Discovery',
    description:
      "Locate spare part shops, service centres and mechanics based on the user's location.",
    icon: MapPinIcon,
    iconBg: '#ecfdf5',
    iconColor: '#059669',
  },
  {
    title: 'Emergency Mechanic Assistance',
    description:
      'Request on-spot mechanic assistance when experiencing unexpected vehicle problems.',
    icon: EmergencyShieldIcon,
    iconBg: '#fef2f2',
    iconColor: '#dc2626',
  },
];

export default function ServicesSection() {
  return (
    <section id="services" className="landing-section">
      <div className="landing-container">
        <div className="section-header">
          <span className="section-eyebrow">Our Services</span>
          <h2 className="section-title">
            Core Platform Capabilities
          </h2>
          <p className="section-subtitle">
            Explore the planned vehicle care, spare part discovery, and service
            coordination features being built into the MechMate platform.
          </p>
        </div>

        <div className="services-grid">
          {SERVICES.map(({ title, description, icon: Icon, iconBg, iconColor }) => (
            <article key={title} className="service-card">
              <div className="service-card-top">
                <span
                  className="service-icon-wrap"
                  style={{ backgroundColor: iconBg, color: iconColor }}
                >
                  <Icon />
                </span>
                <span className="service-status-tag">Planned</span>
              </div>
              <h3 className="service-card-title">{title}</h3>
              <p className="service-card-desc">{description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
