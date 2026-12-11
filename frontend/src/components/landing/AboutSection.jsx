import React from 'react';
import { CheckCircleIcon, HandshakeIcon, MapPinIcon } from './LandingIcons';

export default function AboutSection() {
  return (
    <section id="about" className="landing-section landing-section--alt">
      <div className="landing-container about-grid">
        <div className="about-content">
          <span className="section-eyebrow">About Us</span>
          <h2 className="section-title">
            Connecting Sri Lanka&apos;s Automotive Care Ecosystem
          </h2>
          <p className="about-text">
            MechMate is designed to connect vehicle owners with spare part
            shops, service centres, and mechanics through a centralised,
            intelligent vehicle assistance platform.
          </p>
          <p className="about-text">
            Across Sri Lanka, finding the right spare part, verifying workshop
            capabilities, or locating timely roadside mechanical support often
            requires multiple phone calls and visits. MechMate brings these
            essential interactions into one structured digital experience.
          </p>
        </div>

        <div className="about-pillars">
          <div className="about-pillar-card">
            <span className="about-pillar-icon">
              <CheckCircleIcon />
            </span>
            <div>
              <h3 className="about-pillar-title">Structured Information</h3>
              <p className="about-pillar-desc">
                Clear listings for spare parts, vehicle compatibility, and
                workshop services.
              </p>
            </div>
          </div>

          <div className="about-pillar-card">
            <span className="about-pillar-icon">
              <HandshakeIcon />
            </span>
            <div>
              <h3 className="about-pillar-title">Unified Collaboration</h3>
              <p className="about-pillar-desc">
                Bridging vehicle owners with verified automotive businesses and
                skilled mechanics.
              </p>
            </div>
          </div>

          <div className="about-pillar-card">
            <span className="about-pillar-icon">
              <MapPinIcon />
            </span>
            <div>
              <h3 className="about-pillar-title">Local Industry Focus</h3>
              <p className="about-pillar-desc">
                Tailored to the practical workflows of Sri Lankan spare part
                retailers and service garages.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
