import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { providerOnboardingApi } from '../../api/services';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './Auth.css';

const PROVIDER_ROLES = ['Shop Owner', 'Service Centre Owner', 'Mechanic'];

export default function PortalStatusPage() {
  const { user, role, logout, refreshSessionUser } = useAuth();
  const navigate = useNavigate();

  const isProvider = PROVIDER_ROLES.includes(role);
  useDocumentTitle(`MechMate | ${isProvider ? 'Provider Onboarding & Status' : `${role || 'Account'} Portal`}`);

  const [onboarding, setOnboarding] = useState(null);
  const [loading, setLoading] = useState(isProvider);
  const [uploadingType, setUploadingType] = useState('');
  const [resubmitting, setResubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadOnboarding = useCallback(async () => {
    if (!isProvider) return;
    setLoading(true);
    try {
      const { data } = await providerOnboardingApi.getStatus();
      if (data?.success && data?.provider) {
        setOnboarding(data);
        const pStatus = String(data.provider.status || '').toLowerCase();
        const pApproval = String(data.provider.approval_status || pStatus).toLowerCase();
        const verified = Boolean(data.email_verified);

        if (verified && ['approved', 'active'].includes(pStatus) && ['approved', 'active'].includes(pApproval)) {
          const freshUser = await refreshSessionUser();
          const freshRole = freshUser?.role || role;
          const freshStatus = String(freshUser?.status || '').toLowerCase();
          const freshApproval = String(freshUser?.approval_status || freshStatus).toLowerCase();
          if (
            freshUser?.email_verified &&
            ['approved', 'active'].includes(freshStatus) &&
            ['approved', 'active'].includes(freshApproval)
          ) {
            if (freshRole === 'Shop Owner') {
              navigate('/shop/dashboard', { replace: true });
            } else if (freshRole === 'Service Centre Owner') {
              navigate('/garage/dashboard', { replace: true });
            } else if (freshRole === 'Mechanic') {
              navigate('/mechanic/dashboard', { replace: true });
            }
          }
        }
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Unable to load provider onboarding status.',
      });
    } finally {
      setLoading(false);
    }
  }, [isProvider, navigate, refreshSessionUser, role]);

  useEffect(() => {
    loadOnboarding();
  }, [loadOnboarding]);

  const handleFileUpload = async (docType, file) => {
    if (!file) return;
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowedTypes.includes(file.type)) {
      setFeedback({ type: 'error', text: 'Only PDF, JPG, and PNG files are permitted.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: 'error', text: 'File size must not exceed 5 MB.' });
      return;
    }

    setUploadingType(docType);
    setFeedback({ type: '', text: '' });
    try {
      const formData = new FormData();
      formData.append('doc_type', docType);
      formData.append('document', file);

      const { data } = await providerOnboardingApi.uploadDocument(formData);
      setFeedback({ type: 'success', text: data?.message || 'Document uploaded securely.' });
      await loadOnboarding();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Document upload failed. Please try again.',
      });
    } finally {
      setUploadingType('');
    }
  };

  const handleViewDocument = async (doc) => {
    try {
      const response = await providerOnboardingApi.downloadDocument(doc.id);
      const blobUrl = URL.createObjectURL(response.data);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    } catch {
      setFeedback({ type: 'error', text: 'Unable to open document.' });
    }
  };

  const handleResubmit = async () => {
    setResubmitting(true);
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await providerOnboardingApi.resubmit({});
      setFeedback({
        type: 'success',
        text: data?.message || 'Application resubmitted for administrator review.',
      });
      await loadOnboarding();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Unable to resubmit application.',
      });
    } finally {
      setResubmitting(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  if (!isProvider) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ maxWidth: '500px' }}>
          <div className="auth-logo">
            <span className="logo-mech">Mech</span>
            <span className="logo-mate">Mate</span>
          </div>

          <h1 className="auth-title">Welcome, {user?.name || 'User'}</h1>
          <p className="auth-subtitle">
            Signed in as <strong>{role || 'Vehicle Owner'}</strong> ({user?.email}).
          </p>

          <div className="auth-info-banner" style={{ marginBottom: '20px', alignItems: 'flex-start' }}>
            <span>
              <strong>Email Verified &amp; Active:</strong> Your dedicated {role} dashboard and operational tools are scheduled for the upcoming phase.
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button type="button" className="auth-btn" onClick={handleLogout}>
              Sign Out
            </button>
            <Link to="/" className="auth-back-link" style={{ marginTop: '6px' }}>
              &larr; Back to MechMate Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const provider = onboarding?.provider || user;
  const emailVerified = Boolean(onboarding?.email_verified ?? user?.email_verified);
  const pStatus = String(provider?.status || 'pending').toLowerCase();
  const pApproval = String(provider?.approval_status || pStatus).toLowerCase();
  const displayApplicationStatus = ['suspended', 'inactive', 'deactivated', 'blocked'].includes(pStatus)
    ? pStatus
    : pApproval;
  const requirements = onboarding?.required_documents || [];
  const submittedDocs = Array.isArray(provider?.documents) ? provider.documents : [];
  const canUpload = emailVerified && ['pending', 'rejected'].includes(displayApplicationStatus);

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: '640px' }}>
        <div className="auth-logo">
          <span className="logo-mech">Mech</span>
          <span className="logo-mate">Mate</span>
        </div>

        <h1 className="auth-title">Provider Account Status</h1>
        <p className="auth-subtitle">
          <strong>{provider?.business_name || provider?.name}</strong> &bull; {role} &bull; {provider?.email}
        </p>

        {feedback.text && (
          <div
            className={feedback.type === 'error' ? 'auth-error' : 'auth-info-banner'}
            role="status"
            style={{ marginBottom: '16px' }}
          >
            {feedback.text}
          </div>
        )}

        {/* Status Summary Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '10px',
            marginBottom: '18px',
            textAlign: 'left',
          }}
        >
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Email Verification
            </div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: emailVerified ? '#059669' : '#d97706', marginTop: '4px' }}>
              {emailVerified ? 'Verified' : 'Pending Verification'}
            </div>
          </div>

          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Application Status
            </div>
            <div
              style={{
                fontSize: '0.92rem',
                fontWeight: 700,
                textTransform: 'capitalize',
                color:
                  displayApplicationStatus === 'approved' || displayApplicationStatus === 'active'
                    ? '#059669'
                    : displayApplicationStatus === 'rejected' || displayApplicationStatus === 'suspended'
                      ? '#dc2626'
                      : '#2563eb',
                marginTop: '4px',
              }}
            >
              {displayApplicationStatus}
            </div>
          </div>
        </div>

        {!emailVerified && (
          <div className="auth-error" style={{ marginBottom: '16px', flexDirection: 'column', gap: '8px' }}>
            <span>
              <strong>Action Required:</strong> Please verify your email address before uploading documents or requesting approval.
            </span>
            <Link to="/verify-email" className="auth-back-link" style={{ marginTop: 0 }}>
              Go to Email Verification &rarr;
            </Link>
          </div>
        )}

        {pStatus === 'rejected' && (
          <div className="auth-error" style={{ marginBottom: '16px', flexDirection: 'column', gap: '6px' }}>
            <strong>Application Rejected</strong>
            <span>{provider?.rejection_reason || 'Please review your documents and resubmit.'}</span>
          </div>
        )}

        {provider?.admin_feedback && (
          <div
            style={{
              background: '#fffbeb',
              border: '1px solid #fde68a',
              color: '#92400e',
              borderRadius: '10px',
              padding: '12px 14px',
              fontSize: '0.85rem',
              marginBottom: '16px',
              textAlign: 'left',
            }}
          >
            <strong>Administrator Feedback:</strong> {provider.admin_feedback}
          </div>
        )}

        {/* Verification Documents Section */}
        <div style={{ textAlign: 'left', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a', marginBottom: '10px' }}>
            Verification Documents (PDF, JPG, PNG &bull; Max 5 MB)
          </h3>

          {loading ? (
            <p style={{ fontSize: '0.85rem', color: '#64748b' }}>Loading onboarding details…</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {requirements.map((req) => {
                const uploaded = submittedDocs.find((d) => d.doc_type === req.doc_type);
                return (
                  <div
                    key={req.doc_type}
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '12px 14px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a' }}>
                        {req.label}{' '}
                        <span style={{ fontSize: '0.72rem', color: req.mandatory ? '#dc2626' : '#64748b' }}>
                          ({req.mandatory ? 'Mandatory' : 'Optional'})
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: uploaded ? '#059669' : '#64748b', marginTop: '2px' }}>
                        {uploaded ? `Submitted: ${uploaded.file} (${uploaded.size})` : 'Not uploaded yet'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {uploaded?.id && (
                        <button
                          type="button"
                          onClick={() => handleViewDocument(uploaded)}
                          className="role-pill-btn"
                        >
                          View
                        </button>
                      )}
                      {canUpload && (
                        <label
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            padding: '6px 10px',
                            borderRadius: '8px',
                            background: '#2563eb',
                            color: '#ffffff',
                            cursor: uploadingType === req.doc_type ? 'wait' : 'pointer',
                          }}
                        >
                          {uploadingType === req.doc_type
                            ? 'Uploading…'
                            : uploaded
                              ? 'Replace'
                              : 'Upload'}
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            style={{ display: 'none' }}
                            disabled={uploadingType !== ''}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleFileUpload(req.doc_type, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {pStatus === 'rejected' && emailVerified && (
            <button
              type="button"
              className="auth-btn"
              onClick={handleResubmit}
              disabled={resubmitting}
            >
              {resubmitting ? 'Resubmitting…' : 'Resubmit Application for Review'}
            </button>
          )}

          <button
            type="button"
            onClick={loadOnboarding}
            style={{
              padding: '10px 16px',
              borderRadius: '10px',
              border: '1.5px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Refresh Status
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="auth-back-link"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
