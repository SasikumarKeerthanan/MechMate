import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  DEMO_ACTIVE_JOBS,
  DEMO_ASSISTANCE_REQUESTS,
  DEMO_CANCELLED_JOBS,
  DEMO_COMPLETED_JOBS,
  DEMO_MECHANIC_NOTIFICATIONS,
  DEMO_MECHANIC_PROFILE,
  DEMO_MECHANIC_REVIEWS,
} from '../services/mechanicDemoData';
import {
  computeMechanicRatingSummary,
  isMechanicDemoModeEnabled,
  isSameAsiaColomboDay,
  MECHANIC_ACTIVE_STATUSES,
  normalizeMechanicStatus,
  validateRejectionPayload,
} from '../utils/mechanicValidation';

const MechanicContext = createContext(null);

const DEMO_MODE_ENABLED = isMechanicDemoModeEnabled(
  import.meta.env.DEV,
  import.meta.env.VITE_ENABLE_MECHANIC_DEMO
);

export function MechanicProvider({ children }) {
  const { user } = useAuth();
  const sessionKey = user?.id || user?.firebase_uid || 'guest';

  const [availability, setAvailability] = useState(() =>
    DEMO_MODE_ENABLED ? 'available' : null
  );
  const [assistanceRequests, setAssistanceRequests] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_ASSISTANCE_REQUESTS : []
  );
  const [activeJobs, setActiveJobs] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_ACTIVE_JOBS : []
  );
  const [completedJobs, setCompletedJobs] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_COMPLETED_JOBS : []
  );
  const [cancelledJobs, setCancelledJobs] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_CANCELLED_JOBS : []
  );
  const [reviews, setReviews] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_REVIEWS : []
  );
  const [notifications, setNotifications] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_NOTIFICATIONS : []
  );
  const [profilePreview, setProfilePreview] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE : null
  );
  const [supportTickets, setSupportTickets] = useState([]);

  // Clear and re-isolate account-scoped state on account switch or logout
  useEffect(() => {
    setAvailability(DEMO_MODE_ENABLED ? 'available' : null);
    setAssistanceRequests(DEMO_MODE_ENABLED ? DEMO_ASSISTANCE_REQUESTS : []);
    setActiveJobs(DEMO_MODE_ENABLED ? DEMO_ACTIVE_JOBS : []);
    setCompletedJobs(DEMO_MODE_ENABLED ? DEMO_COMPLETED_JOBS : []);
    setCancelledJobs(DEMO_MODE_ENABLED ? DEMO_CANCELLED_JOBS : []);
    setReviews(DEMO_MODE_ENABLED ? DEMO_MECHANIC_REVIEWS : []);
    setNotifications(DEMO_MODE_ENABLED ? DEMO_MECHANIC_NOTIFICATIONS : []);
    setProfilePreview(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE : null);
    setSupportTickets([]);
  }, [sessionKey]);

  const setDemoAvailability = useCallback((nextAvailability) => {
    if (!DEMO_MODE_ENABLED) return;
    if (['available', 'busy', 'offline'].includes(nextAvailability)) {
      setAvailability(nextAvailability);
    }
  }, []);

  const markNotificationRead = useCallback((id) => {
    if (!DEMO_MODE_ENABLED) return;
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    if (!DEMO_MODE_ENABLED) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const acceptAssistanceRequest = useCallback(
    (requestId) => {
      if (!DEMO_MODE_ENABLED) {
        return { error: 'Live assistance request acceptance is pending Phase 08 and Phase 17.' };
      }
      const target = assistanceRequests.find((r) => r.id === requestId);
      if (!target) {
        return { error: 'Assistance request not found in this demonstration session.' };
      }
      if (normalizeMechanicStatus(target.status) !== 'pending') {
        return { error: 'Only pending requests can be accepted.' };
      }
      const hasExistingActiveJob = activeJobs.some((j) =>
        MECHANIC_ACTIVE_STATUSES.includes(normalizeMechanicStatus(j.status))
      );
      if (hasExistingActiveJob) {
        return {
          error:
            'Single-active-job demonstration policy: you already have an active job in progress. Complete or manage it on Active Jobs first.',
          activeJobConflict: true,
        };
      }
      if (activeJobs.some((j) => j.request_id === target.id)) {
        return { error: 'An active job already exists for this request.' };
      }

      const nowIso = new Date().toISOString();
      const nextHistory = [
        ...(Array.isArray(target.status_history) ? target.status_history : []),
        { status: 'accepted', timestamp: nowIso },
      ];

      setAssistanceRequests((prev) =>
        prev.map((r) =>
          r.id === target.id && normalizeMechanicStatus(r.status) === 'pending'
            ? {
                ...r,
                status: 'accepted',
                accepted_at: nowIso,
                updated_at: nowIso,
                status_history: nextHistory,
              }
            : r
        )
      );

      const derivedJob = {
        id: `demo-job-${target.id}`,
        request_id: target.id,
        reference_no: target.reference_no || target.id,
        customer_display_name: target.owner_display_name,
        contact_phone: target.contact_phone || null,
        vehicle_snapshot: target.vehicle_snapshot,
        breakdown_category: target.breakdown_category,
        breakdown_description: target.breakdown_description,
        location_summary: target.location_summary,
        status: 'accepted',
        status_history: nextHistory,
        created_at: target.created_at || nowIso,
        updated_at: nowIso,
      };

      setActiveJobs((prev) =>
        prev.some((j) => j.request_id === target.id) ? prev : [derivedJob, ...prev]
      );

      return { success: true, request: { ...target, status: 'accepted', accepted_at: nowIso }, job: derivedJob };
    },
    [assistanceRequests, activeJobs]
  );

  const rejectAssistanceRequest = useCallback(
    (requestId, { reason, otherText = '' }) => {
      if (!DEMO_MODE_ENABLED) {
        return { error: 'Live assistance request rejection is pending Phase 08 and Phase 17.' };
      }
      const target = assistanceRequests.find((r) => r.id === requestId);
      if (!target) {
        return { error: 'Assistance request not found in this demonstration session.' };
      }
      if (normalizeMechanicStatus(target.status) !== 'pending') {
        return { error: 'Only pending requests can be rejected.' };
      }
      const validation = validateRejectionPayload({ reason, otherText });
      if (!validation.valid) {
        return { error: validation.error };
      }

      const nowIso = new Date().toISOString();
      const nextHistory = [
        ...(Array.isArray(target.status_history) ? target.status_history : []),
        { status: 'rejected', timestamp: nowIso, reason: validation.finalReason },
      ];

      setAssistanceRequests((prev) =>
        prev.map((r) =>
          r.id === target.id && normalizeMechanicStatus(r.status) === 'pending'
            ? {
                ...r,
                status: 'rejected',
                rejected_at: nowIso,
                rejection_reason: validation.finalReason,
                updated_at: nowIso,
                status_history: nextHistory,
              }
            : r
        )
      );

      return { success: true };
    },
    [assistanceRequests]
  );

  const stats = useMemo(() => {
    if (!DEMO_MODE_ENABLED) {
      return {
        newRequestsCount: null,
        highPriorityCount: null,
        acceptedTodayCount: null,
        rejectedTodayCount: null,
        activeJobsCount: null,
        completedJobsCount: null,
        ratingSummary: { average_rating: null, review_count: 0 },
      };
    }

    const pendingRequests = assistanceRequests.filter(
      (r) => normalizeMechanicStatus(r.status) === 'pending'
    );
    const newRequestsCount = pendingRequests.length;
    const highPriorityCount = pendingRequests.filter(
      (r) => String(r.urgency || '').toLowerCase() === 'high'
    ).length;
    const acceptedTodayCount = assistanceRequests.filter(
      (r) => normalizeMechanicStatus(r.status) === 'accepted' && isSameAsiaColomboDay(r.accepted_at)
    ).length;
    const rejectedTodayCount = assistanceRequests.filter(
      (r) => normalizeMechanicStatus(r.status) === 'rejected' && isSameAsiaColomboDay(r.rejected_at)
    ).length;
    const activeJobsCount = activeJobs.filter((j) =>
      MECHANIC_ACTIVE_STATUSES.includes(normalizeMechanicStatus(j.status))
    ).length;
    const completedJobsCount = completedJobs.filter(
      (j) => normalizeMechanicStatus(j.status) === 'completed'
    ).length;
    const ratingSummary = computeMechanicRatingSummary(reviews);

    return {
      newRequestsCount,
      highPriorityCount,
      acceptedTodayCount,
      rejectedTodayCount,
      activeJobsCount,
      completedJobsCount,
      ratingSummary,
    };
  }, [assistanceRequests, activeJobs, completedJobs, reviews]);

  return (
    <MechanicContext.Provider
      value={{
        isDemonstrationMode: DEMO_MODE_ENABLED,
        availability,
        setDemoAvailability,
        assistanceRequests,
        activeJobs,
        completedJobs,
        cancelledJobs,
        reviews,
        notifications,
        profilePreview,
        supportTickets,
        stats,
        markNotificationRead,
        markAllNotificationsRead,
        acceptAssistanceRequest,
        rejectAssistanceRequest,
      }}
    >
      {children}
    </MechanicContext.Provider>
  );
}

export function useMechanic() {
  const ctx = useContext(MechanicContext);
  if (!ctx) {
    throw new Error('useMechanic must be used inside <MechanicProvider>');
  }
  return ctx;
}
