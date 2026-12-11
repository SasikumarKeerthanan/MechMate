import React, { useEffect, useState } from 'react';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import LandingNavbar from '../../components/landing/LandingNavbar';
import HeroSection from '../../components/landing/HeroSection';
import ServicesSection from '../../components/landing/ServicesSection';
import HowItWorksSection from '../../components/landing/HowItWorksSection';
import WhyChooseSection from '../../components/landing/WhyChooseSection';
import ProviderSection from '../../components/landing/ProviderSection';
import AboutSection from '../../components/landing/AboutSection';
import ContactSection from '../../components/landing/ContactSection';
import LandingFooter from '../../components/landing/LandingFooter';
import './LandingPage.css';

const TRACKED_SECTIONS = [
  'home',
  'services',
  'how-it-works',
  'about',
  'contact',
];

export default function LandingPage() {
  useDocumentTitle('MechMate — Smarter Vehicle Care, All in One Place');
  const [activeSection, setActiveSection] = useState('home');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

        if (visible.length > 0) {
          setActiveSection(visible[0].target.id);
        }
      },
      {
        rootMargin: '-25% 0px -55% 0px',
        threshold: [0.1, 0.35, 0.6],
      }
    );

    TRACKED_SECTIONS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  return (
    <div className="landing-root">
      <LandingNavbar activeSection={activeSection} />
      <main>
        <HeroSection />
        <ServicesSection />
        <HowItWorksSection />
        <WhyChooseSection />
        <ProviderSection />
        <AboutSection />
        <ContactSection />
      </main>
      <LandingFooter />
    </div>
  );
}
