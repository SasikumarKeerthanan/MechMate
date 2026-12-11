import React from 'react';
import { Link } from 'react-router-dom';
import {
  DiagnosisIcon,
  StoreIcon,
  GarageIcon,
  BrandWrenchIcon,
} from './LandingIcons';

export default function HeroSection() {
  return (
    <section id="home" className="hero-section">
      <div className="landing-container hero-grid">
        <div>
          <span className="hero-badge">
            AI-Powered Vehicle Parts &amp; Service Platform
          </span>
          <h1 className="hero-title">
            Smarter Vehicle Care,{' '}
            <span className="hero-title-accent">All in One Place</span>
          </h1>
          <p className="hero-description">
            MechMate helps vehicle owners identify vehicle problems, find
            suitable spare parts, compare prices, discover trusted service
            centres and connect with nearby mechanics through an integrated,
            intelligent platform.
          </p>

          <div className="hero-actions">
            <Link
              to="/vehicle-owner/login"
              className="mm-btn mm-btn--primary mm-btn--lg"
            >
              Vehicle Owner Login
            </Link>
            <Link
              to="/provider/login"
              className="mm-btn mm-btn--dark-outline mm-btn--lg"
            >
              Provider Login
            </Link>
          </div>

          <div className="hero-highlights">
            <span className="hero-highlight-item">
              <span className="hero-highlight-dot" />
              Designed for Sri Lankan Vehicle Owners
            </span>
            <span className="hero-highlight-item">
              <span className="hero-highlight-dot" />
              Spare Part Shops, Garages &amp; Mechanics
            </span>
          </div>
        </div>

        <div className="hero-visual-card" aria-label="MechMate Platform Overview">
          <div className="hero-visual-header">
            <span className="hero-visual-title">
              MechMate Connected Ecosystem
            </span>
            <span className="hero-visual-pill">Integrated Platform</span>
          </div>

          <div className="hero-illustration-box">
            <svg
              width="100%"
              height="168"
              viewBox="0 0 360 168"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              role="img"
              aria-label="Illustration of a connected vehicle with diagnostic, spare parts, and service indicators"
            >
              {/* Road / Base line */}
              <line
                x1="20"
                y1="140"
                x2="340"
                y2="140"
                stroke="#334155"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {/* Subtle grid arcs */}
              <circle
                cx="180"
                cy="95"
                r="72"
                stroke="#3b82f6"
                strokeOpacity="0.2"
                strokeWidth="1.5"
                strokeDasharray="5 5"
              />
              {/* Vehicle silhouette */}
              <path
                d="M72 118H288C293 118 296 114 296 109V99C296 93 291 89 285 88L252 83L222 58C217 54 210 52 203 52H142C133 52 125 56 119 62L96 84L74 89C68 91 64 96 64 102V110C64 115 67 118 72 118Z"
                fill="#1e293b"
                stroke="#60a5fa"
                strokeWidth="2.2"
              />
              {/* Windows */}
              <path
                d="M126 65C130 61 136 59 142 59H176V83H108L126 65Z"
                fill="#2563eb"
                fillOpacity="0.28"
                stroke="#93c5fd"
                strokeWidth="1.4"
              />
              <path
                d="M184 59H203C208 59 213 61 217 64L239 83H184V59Z"
                fill="#2563eb"
                fillOpacity="0.28"
                stroke="#93c5fd"
                strokeWidth="1.4"
              />
              {/* Wheels */}
              <circle
                cx="114"
                cy="120"
                r="17"
                fill="#0f172a"
                stroke="#94a3b8"
                strokeWidth="3"
              />
              <circle cx="114" cy="120" r="6" fill="#3b82f6" />
              <circle
                cx="248"
                cy="120"
                r="17"
                fill="#0f172a"
                stroke="#94a3b8"
                strokeWidth="3"
              />
              <circle cx="248" cy="120" r="6" fill="#3b82f6" />
              {/* Diagnostic pulse node */}
              <circle cx="180" cy="30" r="14" fill="#1d4ed8" fillOpacity="0.35" stroke="#60a5fa" strokeWidth="1.8" />
              <path
                d="M173 30H177L179 25L182 35L184 30H187"
                stroke="#93c5fd"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line
                x1="180"
                y1="44"
                x2="180"
                y2="52"
                stroke="#60a5fa"
                strokeWidth="1.5"
                strokeDasharray="2 2"
              />
            </svg>
          </div>

          <div className="hero-visual-modules">
            <div className="hero-module-chip">
              <span
                className="hero-module-icon"
                style={{ background: 'rgba(59, 130, 246, 0.18)', color: '#60a5fa' }}
              >
                <DiagnosisIcon />
              </span>
              <div>
                <div className="hero-module-name">Smart Diagnosis</div>
                <div className="hero-module-sub">Planned AI insights</div>
              </div>
            </div>

            <div className="hero-module-chip">
              <span
                className="hero-module-icon"
                style={{ background: 'rgba(245, 158, 11, 0.18)', color: '#fbbf24' }}
              >
                <StoreIcon />
              </span>
              <div>
                <div className="hero-module-name">Spare Part Shops</div>
                <div className="hero-module-sub">Parts &amp; inventory</div>
              </div>
            </div>

            <div className="hero-module-chip">
              <span
                className="hero-module-icon"
                style={{ background: 'rgba(20, 184, 166, 0.18)', color: '#2dd4bf' }}
              >
                <GarageIcon />
              </span>
              <div>
                <div className="hero-module-name">Service Centres</div>
                <div className="hero-module-sub">Repairs &amp; maintenance</div>
              </div>
            </div>

            <div className="hero-module-chip">
              <span
                className="hero-module-icon"
                style={{ background: 'rgba(16, 185, 129, 0.18)', color: '#34d399' }}
              >
                <BrandWrenchIcon />
              </span>
              <div>
                <div className="hero-module-name">Mechanics</div>
                <div className="hero-module-sub">On-spot assistance</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
