import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  applyMechanicReviewReply,
  computeMechanicRatingSummary,
  executeMechanicJobMutation,
  getCanonicalCancelledJobs,
  getCanonicalCompletedJobs,
  isMechanicDemoModeEnabled,
  isSameAsiaColomboDay,
  MECHANIC_ACTIVE_STATUSES,
  normalizeMechanicStatus,
  syncAvailabilityAfterJobChange,
  validateRejectionPayload,
} from '../utils/mechanicValidation';

const MechanicContext = createContext(null);

const DEMO_MODE_ENABLED = isMechanicDemoModeEnabled(
  import.meta.env.DEV,
  import.meta.env.VITE_ENABLE_MECHANIC_DEMO
);

function buildInitialJobState() {
  if (!DEMO_MODE_ENABLED) {
    return {
      availability: null,
      assistanceRequests: [],
      activeJobs: [],
      completedJobs: [],
      cancelledJobs: [],
    };
  }
  return {
    availability: syncAvailabilityAfterJobChange('available', DEMO_ACTIVE_JOBS),
    assistanceRequests: DEMO_ASSISTANCE_REQUESTS,
    activeJobs: DEMO_ACTIVE_JOBS,
    completedJobs: DEMO_COMPLETED_JOBS,
    cancelledJobs: DEMO_CANCELLED_JOBS,
  };
}

export function MechanicProvider({ children }) {
  const { user } = useAuth();
  const sessionKey = user?.id || user?.firebase_uid || 'guest';

  const [jobState, setJobState] = useState(buildInitialJobState);
  const jobStateRef = useRef(jobState);
  jobStateRef.current = jobState;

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
    const fresh = buildInitialJobState();
    jobStateRef.current = fresh;
    setJobState(fresh);
    setReviews(DEMO_MODE_ENABLED ? DEMO_MECHANIC_REVIEWS : []);
    setNotifications(DEMO_MODE_ENABLED ? DEMO_MECHANIC_NOTIFICATIONS : []);
    setProfilePreview(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE : null);
    setSupportTickets([]);
  }, [sessionKey]);

  const runJobMutation = useCallback((action, pendingMessage) => {
    if (!DEMO_MODE_ENABLED) {
      return {
        error:
          pendingMessage ||
          'Live mechanic job persistence and progression are scheduled for Phase 08 and Phase 17.',
      };
    }
    const { state: nextState, result } = executeMechanicJobMutation(jobStateRef.current, action);
    if (result?.success) {
      jobStateRef.current = nextState;
      setJobState(nextState);
    }
    return result;
  }, []);

  const setDemoAvailability = useCallback(
    (nextAvailability) =>
      runJobMutation(
        { type: 'SET_AVAILABILITY', availability: nextAvailability },
        'Live mechanic availability updates are pending Phase 08.'
      ),
    [runJobMutation]
  );

  const markNotificationRead = useCallback((id) => {
    if (!DEMO_MODE_ENABLED) return;
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    if (!DEMO_MODE_ENABLED) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const acceptAssistanceRequest = useCallback(
    (requestId) =>
      runJobMutation(
        { type: 'ACCEPT_REQUEST', requestId },
        'Live assistance request acceptance is pending Phase 08 and Phase 17.'
      ),
    [runJobMutation]
  );

  const rejectAssistanceRequest = useCallback(
    (requestId, { reason, otherText = '' }) => {
      if (!DEMO_MODE_ENABLED) {
        return { error: 'Live assistance request rejection is pending Phase 08 and Phase 17.' };
      }
      const current = jobStateRef.current;
      const target = current.assistanceRequests.find((r) => r.id === requestId);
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

      const nextState = {
        ...current,
        assistanceRequests: current.assistanceRequests.map((r) =>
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
        ),
      };
      jobStateRef.current = nextState;
      setJobState(nextState);
      return { success: true };
    },
    []
  );

  const progressJobStatus = useCallback(
    (jobId, nextStatus, note = '') =>
      runJobMutation(
        { type: 'PROGRESS_JOB_STATUS', jobId, nextStatus, note },
        'Live job status updates are scheduled for Phase 17.'
      ),
    [runJobMutation]
  );

  const addJobRepairNote = useCallback(
    (jobId, note) =>
      runJobMutation(
        { type: 'ADD_REPAIR_NOTE', jobId, note },
        'Live repair note persistence is scheduled for Phase 08 and Phase 17.'
      ),
    [runJobMutation]
  );

  const updateJobRepairNote = useCallback(
    (jobId, noteId, note) =>
      runJobMutation(
        { type: 'UPDATE_REPAIR_NOTE', jobId, noteId, note },
        'Live repair note persistence is scheduled for Phase 08 and Phase 17.'
      ),
    [runJobMutation]
  );

  const removeJobRepairNote = useCallback(
    (jobId, noteId) =>
      runJobMutation(
        { type: 'REMOVE_REPAIR_NOTE', jobId, noteId },
        'Live repair note persistence is scheduled for Phase 08 and Phase 17.'
      ),
    [runJobMutation]
  );

  const upsertJobMaterial = useCallback(
    (jobId, material, materialId = null) =>
      runJobMutation(
        { type: 'UPSERT_MATERIAL', jobId, material, materialId },
        'Live repair material persistence is scheduled for Phase 08 and Phase 17.'
      ),
    [runJobMutation]
  );

  const removeJobMaterial = useCallback(
    (jobId, materialId) =>
      runJobMutation(
        { type: 'REMOVE_MATERIAL', jobId, materialId },
        'Live repair material persistence is scheduled for Phase 08 and Phase 17.'
      ),
    [runJobMutation]
  );

  const updateJobCostCharges = useCallback(
    (jobId, charges) =>
      runJobMutation(
        { type: 'UPDATE_COST_CHARGES', jobId, ...charges },
        'Live repair cost persistence is scheduled for Phase 08 and Phase 17.'
      ),
    [runJobMutation]
  );

  const completeActiveJob = useCallback(
    (jobId, payload) =>
      runJobMutation(
        { type: 'COMPLETE_JOB', jobId, payload },
        'Live job completion is scheduled for Phase 17.'
      ),
    [runJobMutation]
  );

  const cancelActiveJob = useCallback(
    (jobId, payload) =>
      runJobMutation(
        { type: 'CANCEL_JOB', jobId, payload },
        'Live job cancellation is scheduled for Phase 17.'
      ),
    [runJobMutation]
  );

  const replyToDemoReview = useCallback((reviewId, replyText) => {
    if (!DEMO_MODE_ENABLED) {
      return {
        error: 'Live customer review replies are scheduled for Phase 08 and Phase 18.',
      };
    }
    let actionResult = null;
    setReviews((prev) => {
      const { reviews: nextReviews, result } = applyMechanicReviewReply(prev, {
        reviewId,
        replyText,
      });
      actionResult = result;
      return nextReviews;
    });
    return actionResult || { error: 'Unable to update demonstration review reply.' };
  }, []);

  const {
    availability,
    assistanceRequests,
    activeJobs,
    completedJobs,
    cancelledJobs,
  } = jobState;

  const stats = useMemo(() => {
    if (!DEMO_MODE_ENABLED) {
      return {
        newRequestsCount: null,
        highPriorityCount: null,
        acceptedTodayCount: null,
        rejectedTodayCount: null,
        activeJobsCount: null,
        completedJobsCount: null,
        cancelledJobsCount: null,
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
    const completedJobsCount = getCanonicalCompletedJobs(completedJobs).length;
    const cancelledJobsCount = getCanonicalCancelledJobs(cancelledJobs).length;
    const ratingSummary = computeMechanicRatingSummary(reviews);

    return {
      newRequestsCount,
      highPriorityCount,
      acceptedTodayCount,
      rejectedTodayCount,
      activeJobsCount,
      completedJobsCount,
      cancelledJobsCount,
      ratingSummary,
    };
  }, [assistanceRequests, activeJobs, completedJobs, cancelledJobs, reviews]);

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
        progressJobStatus,
        addJobRepairNote,
        updateJobRepairNote,
        removeJobRepairNote,
        upsertJobMaterial,
        removeJobMaterial,
        updateJobCostCharges,
        completeActiveJob,
        cancelActiveJob,
        replyToDemoReview,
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
