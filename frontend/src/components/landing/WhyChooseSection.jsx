import React from 'react';
import {
  DiagnosisIcon,
  SearchCompareIcon,
  StoreIcon,
  MapPinIcon,
  BrandWrenchIcon,
  DashboardIcon,
} from './LandingIcons';

const BENEFITS = [
  {
    title: 'Intelligent Vehicle Assistance',
    description:
      'Structured diagnostic guidance designed to help vehicle owners understand potential issues earlier.',
    icon: DiagnosisIcon,
  },
  {
    title: 'Convenient Spare Part Discovery',
    description:
      'Search for compatible spare parts across registered automotive suppliers in one place.',
    icon: SearchCompareIcon,
  },
  {
    title: 'Price and Availability Comparison',
    description:
      'Review part listings, pricing details, and stock availability before visiting a shop.',
    icon: StoreIcon,
  },
  {
    title: 'Location-Based Provider Discovery',
    description:
      'Find nearby spare part shops, service centres, and mechanics suited to your location.',
    icon: MapPinIcon,
  },
  {
    title: 'Convenient Access to Mechanic Assistance',
    description:
      'Connect with mechanics for scheduled repairs or unexpected roadside vehicle issues.',
    icon: BrandWrenchIcon,
  },
  {
    title: 'Centralised Vehicle Management',
    description:
      'Keep track of inquiries, service requests, and provider interactions from a single dashboard.',
    icon: DashboardIcon,
  },
];

export default function WhyChooseSection() {
  return (
    <section id="why-choose" className="landing-section">
      <div className="landing-container">
        <div className="section-header">
          <span className="section-eyebrow">Why Choose MechMate</span>
          <h2 className="section-title">
            Built for Practical Vehicle Support
          </h2>
          <p className="section-subtitle">
            Bringing together diagnostics, spare parts, and automotive service
            coordination in a single, consistent platform.
          </p>
        </div>

        <div className="benefits-grid">
          {BENEFITS.map(({ title, description, icon: Icon }) => (
            <article key={title} className="benefit-card">
              <span className="benefit-icon">
                <Icon />
              </span>
              <div>
                <h3 className="benefit-title">{title}</h3>
                <p className="benefit-desc">{description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
