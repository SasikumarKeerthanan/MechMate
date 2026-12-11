import React from 'react';
import {
  UserPlusIcon,
  CompassIcon,
  HandshakeIcon,
  DashboardIcon,
} from './LandingIcons';

const STEPS = [
  {
    step: 'Step 01',
    title: 'Create an Account',
    description: 'Register as a vehicle owner or a service provider.',
    icon: UserPlusIcon,
  },
  {
    step: 'Step 02',
    title: 'Find What You Need',
    description:
      'Identify vehicle issues, search for spare parts or discover suitable service providers.',
    icon: CompassIcon,
  },
  {
    step: 'Step 03',
    title: 'Connect with Providers',
    description:
      'Explore available listings and connect with suitable shops, service centres or mechanics.',
    icon: HandshakeIcon,
  },
  {
    step: 'Step 04',
    title: 'Manage Your Vehicle Needs',
    description:
      'Manage vehicle-related activities, service requests and assistance through a dedicated dashboard.',
    icon: DashboardIcon,
  },
];

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="landing-section landing-section--alt">
      <div className="landing-container">
        <div className="section-header">
          <span className="section-eyebrow">How It Works</span>
          <h2 className="section-title">
            Simple Steps to Get Started
          </h2>
          <p className="section-subtitle">
            MechMate connects vehicle owners and automotive service providers
            through a clear, structured workflow.
          </p>
        </div>

        <div className="steps-grid">
          {STEPS.map(({ step, title, description, icon: Icon }) => (
            <article key={step} className="step-card">
              <div className="step-card-header">
                <span className="step-number-badge">{step}</span>
                <span className="step-icon-circle">
                  <Icon />
                </span>
              </div>
              <h3 className="step-title">{title}</h3>
              <p className="step-desc">{description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
