import React from 'react';
import { Link } from 'react-router-dom';
import { BrandWrenchIcon } from './LandingIcons';

export default function LandingFooter() {
  const scrollToSection = (e, id) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <footer className="landing-footer">
      <div className="landing-container">
        <div className="footer-grid">
          <div>
            <a
              href="#home"
              className="landing-brand landing-brand--dark"
              onClick={(e) => scrollToSection(e, 'home')}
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
            <p className="footer-brand-desc">
              AI-Powered Vehicle Parts and Service Recommendation System
              connecting vehicle owners, spare part shops, service centres, and
              mechanics.
            </p>
          </div>

          <div>
            <h3 className="footer-heading">Quick Links</h3>
            <ul className="footer-links">
              <li>
                <a
                  href="#home"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'home')}
                >
                  Home
                </a>
              </li>
              <li>
                <a
                  href="#how-it-works"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'how-it-works')}
                >
                  How It Works
                </a>
              </li>
              <li>
                <a
                  href="#about"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'about')}
                >
                  About Us
                </a>
              </li>
              <li>
                <a
                  href="#contact"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'contact')}
                >
                  Contact Us
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Services</h3>
            <ul className="footer-links">
              <li>
                <a
                  href="#services"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'services')}
                >
                  AI Vehicle Diagnosis
                </a>
              </li>
              <li>
                <a
                  href="#services"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'services')}
                >
                  Part Identification
                </a>
              </li>
              <li>
                <a
                  href="#services"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'services')}
                >
                  Parts Search &amp; Comparison
                </a>
              </li>
              <li>
                <a
                  href="#services"
                  className="footer-link"
                  onClick={(e) => scrollToSection(e, 'services')}
                >
                  Service Centre Discovery
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Portals</h3>
            <ul className="footer-links">
              <li>
                <Link to="/vehicle-owner/login" className="footer-link">
                  Vehicle Owner Login
                </Link>
              </li>
              <li>
                <Link to="/provider/login" className="footer-link">
                  Provider Login
                </Link>
              </li>
              <li>
                <Link to="/provider/register" className="footer-link">
                  Provider Registration
                </Link>
              </li>
              <li>
                <Link to="/privacy-policy" className="footer-link">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms-and-conditions" className="footer-link">
                  Terms and Conditions
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            &copy; {new Date().getFullYear()} MechMate. All rights reserved.
          </span>
          <div className="footer-bottom-links">
            <Link to="/privacy-policy" className="footer-link">
              Privacy Policy
            </Link>
            <Link to="/terms-and-conditions" className="footer-link">
              Terms and Conditions
            </Link>
            <Link to="/admin/login" className="footer-admin-link">
              Administrator Login
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
