import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandWrenchIcon, MenuIcon, CloseIcon } from './LandingIcons';

const NAV_LINKS = [
  { id: 'home', label: 'Home' },
  { id: 'services', label: 'Our Services' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'about', label: 'About Us' },
  { id: 'contact', label: 'Contact Us' },
];

export default function LandingNavbar({ activeSection }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavClick = (e, id) => {
    e.preventDefault();
    setMobileOpen(false);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <header className="landing-nav-header">
      <div className="landing-container landing-nav-inner">
        <a
          href="#home"
          className="landing-brand"
          onClick={(e) => handleNavClick(e, 'home')}
          aria-label="MechMate Home"
        >
          <span className="landing-brand-mark">
            <BrandWrenchIcon />
          </span>
          <span className="landing-brand-wordmark">
            <span className="landing-brand-mech">Mech</span>
            <span className="landing-brand-mate">Mate</span>
          </span>
        </a>

        <nav className="landing-nav-links" aria-label="Primary navigation">
          {NAV_LINKS.map(({ id, label }) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => handleNavClick(e, id)}
              className={`landing-nav-link ${activeSection === id ? 'landing-nav-link--active' : ''}`}
              aria-current={activeSection === id ? 'page' : undefined}
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="landing-nav-actions">
          <Link to="/vehicle-owner/login" className="mm-btn mm-btn--secondary">
            Vehicle Owner Login
          </Link>
          <Link to="/provider/login" className="mm-btn mm-btn--primary">
            Provider Login
          </Link>
        </div>

        <button
          type="button"
          className="landing-mobile-toggle"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="landing-mobile-menu"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? <CloseIcon /> : <MenuIcon />}
        </button>
      </div>

      <div
        id="landing-mobile-menu"
        className={`landing-mobile-menu ${mobileOpen ? 'is-open' : ''}`}
      >
        <nav className="landing-mobile-links" aria-label="Mobile navigation">
          {NAV_LINKS.map(({ id, label }) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => handleNavClick(e, id)}
              className={`landing-nav-link ${activeSection === id ? 'landing-nav-link--active' : ''}`}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="landing-mobile-actions">
          <Link
            to="/vehicle-owner/login"
            className="mm-btn mm-btn--secondary"
            onClick={() => setMobileOpen(false)}
          >
            Vehicle Owner Login
          </Link>
          <Link
            to="/provider/login"
            className="mm-btn mm-btn--primary"
            onClick={() => setMobileOpen(false)}
          >
            Provider Login
          </Link>
        </div>
      </div>
    </header>
  );
}
