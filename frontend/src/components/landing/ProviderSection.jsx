import React from 'react';
import { Link } from 'react-router-dom';
import { StoreIcon, GarageIcon, BrandWrenchIcon } from './LandingIcons';

const PROVIDER_CATEGORIES = [
  {
    title: 'Spare Part Shop Owners',
    description:
      'Manage spare part listings, inventory, prices and customer inquiries.',
    icon: StoreIcon,
    iconBg: 'rgba(245, 158, 11, 0.16)',
    iconColor: '#fbbf24',
  },
  {
    title: 'Service Centre / Garage Owners',
    description:
      'Manage service listings, business information and customer service requests.',
    icon: GarageIcon,
    iconBg: 'rgba(20, 184, 166, 0.16)',
    iconColor: '#2dd4bf',
  },
  {
    title: 'Mechanics',
    description:
      'Manage professional profiles, availability and vehicle assistance requests.',
    icon: BrandWrenchIcon,
    iconBg: 'rgba(59, 130, 246, 0.18)',
    iconColor: '#60a5fa',
  },
];

export default function ProviderSection() {
  return (
    <section id="providers" className="landing-section landing-section--dark">
      <div className="landing-container">
        <div className="section-header">
          <span className="section-eyebrow">For Automotive Providers</span>
          <h2 className="section-title">
            Grow Your Service Reach with MechMate
          </h2>
          <p className="section-subtitle">
            Dedicated portals for spare part businesses, service centres, and
            independent mechanics to connect with vehicle owners.
          </p>
        </div>

        <div className="providers-grid">
          {PROVIDER_CATEGORIES.map(
            ({ title, description, icon: Icon, iconBg, iconColor }) => (
              <article key={title} className="provider-card">
                <span
                  className="provider-icon-wrap"
                  style={{ backgroundColor: iconBg, color: iconColor }}
                >
                  <Icon />
                </span>
                <h3 className="provider-title">{title}</h3>
                <p className="provider-desc">{description}</p>
              </article>
            )
          )}
        </div>

        <div className="provider-cta-wrap">
          <Link
            to="/provider/register"
            className="mm-btn mm-btn--primary mm-btn--lg"
          >
            Register as a Provider
          </Link>
        </div>
      </div>
    </section>
  );
}
