import React, { useState } from 'react';
import { InfoIcon } from './LandingIcons';

const INITIAL_FORM = {
  fullName: '',
  email: '',
  subject: '',
  message: '',
};

export default function ContactSection() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submissionNotice, setSubmissionNotice] = useState('');

  const validate = (values) => {
    const nextErrors = {};
    if (!values.fullName.trim()) {
      nextErrors.fullName = 'Please enter your full name.';
    }
    if (!values.email.trim()) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!values.subject.trim()) {
      nextErrors.subject = 'Please enter a subject.';
    }
    if (!values.message.trim()) {
      nextErrors.message = 'Please enter your message.';
    } else if (values.message.trim().length < 10) {
      nextErrors.message = 'Message must be at least 10 characters.';
    }
    return nextErrors;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    if (submissionNotice) {
      setSubmissionNotice('');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const validationErrors = validate(form);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setSubmissionNotice('');
      return;
    }

    setSubmissionNotice(
      'Your details passed frontend validation, however online message submission and email delivery are not yet enabled in this phase. No message has been sent.'
    );
  };

  return (
    <section id="contact" className="landing-section">
      <div className="landing-container contact-grid">
        <div className="contact-info-card">
          <span className="section-eyebrow">Contact Us</span>
          <h2 className="contact-info-title">Get in Touch with MechMate</h2>
          <p className="contact-info-text">
            Have questions about the MechMate platform, upcoming vehicle owner
            tools, or service provider onboarding? Use the form to prepare your
            inquiry.
          </p>

          <div className="contact-notice-box" role="note">
            <span style={{ flexShrink: 0, marginTop: '1px' }}>
              <InfoIcon />
            </span>
            <span>
              <strong>Notice:</strong> Contact form submission and automated
              email delivery are scheduled for a future phase and are not yet
              active.
            </span>
          </div>
        </div>

        <div className="contact-form-card">
          <form onSubmit={handleSubmit} className="contact-form" noValidate>
            <div className="contact-form-row">
              <div className="contact-field">
                <label htmlFor="contact-fullName">Full Name</label>
                <input
                  id="contact-fullName"
                  name="fullName"
                  type="text"
                  value={form.fullName}
                  onChange={handleChange}
                  placeholder="Enter your full name"
                  aria-invalid={Boolean(errors.fullName)}
                  aria-describedby={errors.fullName ? 'err-fullName' : undefined}
                  required
                />
                {errors.fullName && (
                  <span id="err-fullName" className="contact-field-error">
                    {errors.fullName}
                  </span>
                )}
              </div>

              <div className="contact-field">
                <label htmlFor="contact-email">Email Address</label>
                <input
                  id="contact-email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'err-email' : undefined}
                  required
                />
                {errors.email && (
                  <span id="err-email" className="contact-field-error">
                    {errors.email}
                  </span>
                )}
              </div>
            </div>

            <div className="contact-field">
              <label htmlFor="contact-subject">Subject</label>
              <input
                id="contact-subject"
                name="subject"
                type="text"
                value={form.subject}
                onChange={handleChange}
                placeholder="How can we help?"
                aria-invalid={Boolean(errors.subject)}
                aria-describedby={errors.subject ? 'err-subject' : undefined}
                required
              />
              {errors.subject && (
                <span id="err-subject" className="contact-field-error">
                  {errors.subject}
                </span>
              )}
            </div>

            <div className="contact-field">
              <label htmlFor="contact-message">Message</label>
              <textarea
                id="contact-message"
                name="message"
                rows={4}
                value={form.message}
                onChange={handleChange}
                placeholder="Write your message here..."
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? 'err-message' : undefined}
                required
              />
              {errors.message && (
                <span id="err-message" className="contact-field-error">
                  {errors.message}
                </span>
              )}
            </div>

            {submissionNotice && (
              <div className="contact-status-banner" role="status">
                {submissionNotice}
              </div>
            )}

            <div>
              <button type="submit" className="mm-btn mm-btn--primary">
                Send Message
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
