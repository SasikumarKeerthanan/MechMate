import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { mechanicApi } from '../api/services';
import {
  DEMO_ACTIVE_JOBS,
  DEMO_ASSISTANCE_REQUESTS,
  DEMO_CANCELLED_JOBS,
  DEMO_COMPLETED_JOBS,
  DEMO_MECHANIC_NOTIFICATIONS,
  DEMO_MECHANIC_PROFILE,
  DEMO_MECHANIC_PROFILE_STATE,
  DEMO_MECHANIC_REVIEWS,
  DEMO_MECHANIC_SUPPORT_TICKETS,
} from '../services/mechanicDemoData';
import {
  applyMechanicReviewReply,
  buildPersonalProfilePatchPayload,
  buildProfessionalProfilePatchPayload,
  computeMechanicRatingSummary,
  executeMechanicJobMutation,
  executeSupportTicketMutation,
  getCanonicalCancelledJobs,
  getCanonicalCompletedJobs,
  isMechanicDemoModeEnabled,
  isSameAsiaColomboDay,
  MECHANIC_ACTIVE_STATUSES,
  normalizeMechanicApiError,
  normalizeMechanicProfessionalResponse,
  normalizeMechanicProfileResponse,
  normalizeMechanicStatus,
  syncAvailabilityAfterJobChange,
  validateMechanicPersonalProfile,
  validateMechanicProfessionalProfile,
  validateMechanicProfileImageFile,
  validateMechanicSkillsAndVehicles,
  validateRejectionPayload,
  validateServiceAreaConfig,
  validateWorkingHoursSchedule,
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
  const { user, refreshSessionUser } = useAuth();
  const sessionKey = user?.id || user?.firebase_uid || 'guest';
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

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
  const [personalProfile, setPersonalProfile] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.personal : null
  );
  const [professionalProfile, setProfessionalProfile] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.professional : null
  );
  const [supportedSkills, setSupportedSkills] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.skills : []
  );
  const [supportedVehicleTypes, setSupportedVehicleTypes] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.supported_vehicle_types : []
  );
  const [supportedBreakdownCategories, setSupportedBreakdownCategories] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.supported_breakdown_categories : []
  );
  const [workingHours, setWorkingHours] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.working_hours : []
  );
  const [serviceArea, setServiceArea] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.service_area : null
  );
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(null);
  const profileAvatarRef = useRef(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [professionalLoading, setProfessionalLoading] = useState(false);
  const [professionalError, setProfessionalError] = useState('');
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [supportTickets, setSupportTickets] = useState(() =>
    DEMO_MODE_ENABLED
      ? DEMO_MECHANIC_SUPPORT_TICKETS.map((t) => ({ ...t, owner_session_key: sessionKey }))
      : []
  );

  const loadLiveProfileBundle = useCallback(
    async (signal) => {
      if (DEMO_MODE_ENABLED || sessionKey === 'guest') return;
      const capturedSession = activeSessionRef.current;
      setProfileLoading(true);
      setProfessionalLoading(true);
      setProfileError('');
      setProfessionalError('');

      try {
        const [profRes, proRes] = await Promise.allSettled([
          mechanicApi.getProfile({ signal }),
          mechanicApi.getProfessionalDetails({ signal }),
        ]);

        if (activeSessionRef.current !== capturedSession || signal?.aborted) return;

        let hasAvatar = false;
        if (profRes.status === 'fulfilled') {
          const normalized = normalizeMechanicProfileResponse(
            profRes.value?.data?.profile,
            user
          );
          setPersonalProfile(normalized);
          hasAvatar = Boolean(normalized?.has_avatar);
        } else if (profRes.reason?.name !== 'CanceledError' && profRes.reason?.code !== 'ERR_CANCELED') {
          setPersonalProfile(null);
          setProfileError(
            normalizeMechanicApiError(profRes.reason, 'Unable to load personal profile.').message
          );
        }

        if (proRes.status === 'fulfilled') {
          setProfessionalProfile(
            normalizeMechanicProfessionalResponse(proRes.value?.data?.professional)
          );
        } else if (proRes.reason?.name !== 'CanceledError' && proRes.reason?.code !== 'ERR_CANCELED') {
          setProfessionalProfile(null);
          setProfessionalError(
            normalizeMechanicApiError(proRes.reason, 'Unable to load professional details.').message
          );
        }

        if (hasAvatar) {
          setAvatarLoading(true);
          try {
            const blobRes = await mechanicApi.getAvatar({ signal });
            if (activeSessionRef.current !== capturedSession || signal?.aborted) return;
            const blob = blobRes?.data;
            if (blob instanceof Blob && blob.size > 0) {
              const nextUrl = URL.createObjectURL(blob);
              if (profileAvatarRef.current) {
                URL.revokeObjectURL(profileAvatarRef.current);
              }
              profileAvatarRef.current = nextUrl;
              setProfileAvatarUrl(nextUrl);
            }
          } catch (avatarErr) {
            if (avatarErr?.name !== 'CanceledError' && avatarErr?.code !== 'ERR_CANCELED') {
              if (profileAvatarRef.current) {
                URL.revokeObjectURL(profileAvatarRef.current);
                profileAvatarRef.current = null;
              }
              setProfileAvatarUrl(null);
            }
          } finally {
            if (activeSessionRef.current === capturedSession) {
              setAvatarLoading(false);
            }
          }
        } else {
          if (profileAvatarRef.current) {
            URL.revokeObjectURL(profileAvatarRef.current);
            profileAvatarRef.current = null;
          }
          setProfileAvatarUrl(null);
        }
      } finally {
        if (activeSessionRef.current === capturedSession && !signal?.aborted) {
          setProfileLoading(false);
          setProfessionalLoading(false);
        }
      }
    },
    [sessionKey, user]
  );

  // Clear and re-isolate account-scoped state on account switch or logout
  useEffect(() => {
    if (profileAvatarRef.current) {
      URL.revokeObjectURL(profileAvatarRef.current);
      profileAvatarRef.current = null;
    }
    const fresh = buildInitialJobState();
    jobStateRef.current = fresh;
    setJobState(fresh);
    setReviews(DEMO_MODE_ENABLED ? DEMO_MECHANIC_REVIEWS : []);
    setNotifications(DEMO_MODE_ENABLED ? DEMO_MECHANIC_NOTIFICATIONS : []);
    setProfilePreview(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE : null);
    setPersonalProfile(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.personal : null);
    setProfessionalProfile(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.professional : null);
    setSupportedSkills(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.skills : []);
    setSupportedVehicleTypes(
      DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.supported_vehicle_types : []
    );
    setSupportedBreakdownCategories(
      DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.supported_breakdown_categories : []
    );
    setWorkingHours(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.working_hours : []);
    setServiceArea(DEMO_MODE_ENABLED ? DEMO_MECHANIC_PROFILE_STATE.service_area : null);
    setProfileAvatarUrl(null);
    setProfileError('');
    setProfessionalError('');
    setProfileLoading(false);
    setProfessionalLoading(false);
    setAvatarLoading(false);
    setSupportTickets(
      DEMO_MODE_ENABLED
        ? DEMO_MECHANIC_SUPPORT_TICKETS.map((t) => ({ ...t, owner_session_key: sessionKey }))
        : []
    );

    if (!DEMO_MODE_ENABLED && sessionKey !== 'guest') {
      const controller = new AbortController();
      loadLiveProfileBundle(controller.signal);
      return () => controller.abort();
    }
    return undefined;
  }, [sessionKey]);

  useEffect(() => {
    return () => {
      if (profileAvatarRef.current) {
        URL.revokeObjectURL(profileAvatarRef.current);
        profileAvatarRef.current = null;
      }
    };
  }, []);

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

  const updateDemoPersonalProfile = useCallback((values) => {
    if (!DEMO_MODE_ENABLED) {
      return { error: 'Live mechanic profile updates are scheduled for Phase 08.' };
    }
    const check = validateMechanicPersonalProfile(values);
    if (!check.valid) return { error: 'Please fix the highlighted profile errors.', errors: check.errors };
    setPersonalProfile(check.cleaned);
    return { success: true, profile: check.cleaned };
  }, []);

  const savePersonalProfile = useCallback(
    async (values) => {
      if (DEMO_MODE_ENABLED) {
        return updateDemoPersonalProfile(values);
      }
      const check = validateMechanicPersonalProfile(values);
      if (!check.valid) {
        return { error: 'Please fix the highlighted profile errors.', errors: check.errors };
      }
      const capturedSession = activeSessionRef.current;
      try {
        const payload = buildPersonalProfilePatchPayload(check.cleaned);
        const { data } = await mechanicApi.updateProfile(payload);
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        const normalized = normalizeMechanicProfileResponse(data?.profile, user);
        setPersonalProfile(normalized);
        setProfileError('');
        if (typeof refreshSessionUser === 'function') {
          refreshSessionUser().catch(() => {});
        }
        return { success: true, profile: normalized };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        const parsed = normalizeMechanicApiError(err, 'Unable to update personal profile.');
        return { error: parsed.message, errors: parsed.fieldErrors };
      }
    },
    [updateDemoPersonalProfile, user, refreshSessionUser]
  );

  const saveProfessionalDetails = useCallback(
    async (values) => {
      if (DEMO_MODE_ENABLED) {
        const check = validateMechanicProfessionalProfile(values);
        if (!check.valid) {
          return { error: 'Please fix the highlighted professional details.', errors: check.errors };
        }
        setProfessionalProfile(check.cleaned);
        return { success: true, professional: check.cleaned };
      }
      const check = validateMechanicProfessionalProfile(values);
      if (!check.valid) {
        return { error: 'Please fix the highlighted professional details.', errors: check.errors };
      }
      const capturedSession = activeSessionRef.current;
      try {
        const payload = buildProfessionalProfilePatchPayload(check.cleaned);
        const { data } = await mechanicApi.updateProfessionalDetails(payload);
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        const normalized = normalizeMechanicProfessionalResponse(data?.professional);
        setProfessionalProfile(normalized);
        setProfessionalError('');
        return { success: true, professional: normalized };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        const parsed = normalizeMechanicApiError(err, 'Unable to update professional details.');
        return { error: parsed.message, errors: parsed.fieldErrors };
      }
    },
    []
  );

  const uploadProfileAvatar = useCallback(async (file) => {
    const check = validateMechanicProfileImageFile(file);
    if (!check.valid) return { error: check.error };

    if (DEMO_MODE_ENABLED) {
      const nextUrl = URL.createObjectURL(file);
      if (profileAvatarRef.current) {
        URL.revokeObjectURL(profileAvatarRef.current);
      }
      profileAvatarRef.current = nextUrl;
      setProfileAvatarUrl(nextUrl);
      return { success: true, url: nextUrl };
    }

    const capturedSession = activeSessionRef.current;
    setAvatarLoading(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const { data } = await mechanicApi.uploadAvatar(formData);
      if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
      if (data?.profile) {
        setPersonalProfile((prev) => ({
          ...(prev || {}),
          ...normalizeMechanicProfileResponse(data.profile),
        }));
      }
      const blobRes = await mechanicApi.getAvatar();
      if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
      const nextUrl = URL.createObjectURL(blobRes.data);
      if (profileAvatarRef.current) {
        URL.revokeObjectURL(profileAvatarRef.current);
      }
      profileAvatarRef.current = nextUrl;
      setProfileAvatarUrl(nextUrl);
      return { success: true, url: nextUrl };
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
      const parsed = normalizeMechanicApiError(err, 'Unable to upload profile image.');
      return { error: parsed.message };
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setAvatarLoading(false);
      }
    }
  }, []);

  const deleteProfileAvatar = useCallback(async () => {
    if (DEMO_MODE_ENABLED) {
      if (profileAvatarRef.current) {
        URL.revokeObjectURL(profileAvatarRef.current);
        profileAvatarRef.current = null;
      }
      setProfileAvatarUrl(null);
      return { success: true };
    }

    const capturedSession = activeSessionRef.current;
    setAvatarLoading(true);
    try {
      const { data } = await mechanicApi.deleteAvatar();
      if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
      if (profileAvatarRef.current) {
        URL.revokeObjectURL(profileAvatarRef.current);
        profileAvatarRef.current = null;
      }
      setProfileAvatarUrl(null);
      if (data?.profile) {
        setPersonalProfile((prev) => ({
          ...(prev || {}),
          ...normalizeMechanicProfileResponse(data.profile),
        }));
      }
      return { success: true };
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
      const parsed = normalizeMechanicApiError(err, 'Unable to remove profile image.');
      return { error: parsed.message };
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setAvatarLoading(false);
      }
    }
  }, []);

  const setDemoProfileAvatar = useCallback((file) => {
    if (!DEMO_MODE_ENABLED) {
      return { error: 'Live profile image uploads are scheduled for Phase 08.' };
    }
    const check = validateMechanicProfileImageFile(file);
    if (!check.valid) return { error: check.error };
    const nextUrl = URL.createObjectURL(file);
    if (profileAvatarRef.current) {
      URL.revokeObjectURL(profileAvatarRef.current);
    }
    profileAvatarRef.current = nextUrl;
    setProfileAvatarUrl(nextUrl);
    return { success: true, url: nextUrl };
  }, []);

  const removeDemoProfileAvatar = useCallback(() => {
    if (!DEMO_MODE_ENABLED) {
      return { error: 'Live profile image removal is scheduled for Phase 08.' };
    }
    if (profileAvatarRef.current) {
      URL.revokeObjectURL(profileAvatarRef.current);
      profileAvatarRef.current = null;
    }
    setProfileAvatarUrl(null);
    return { success: true };
  }, []);

  const updateDemoProfessionalProfile = useCallback((values) => {
    if (!DEMO_MODE_ENABLED) {
      return { error: 'Live professional profile updates are scheduled for Phase 08.' };
    }
    const check = validateMechanicProfessionalProfile(values);
    if (!check.valid) return { error: 'Please fix the highlighted professional details.', errors: check.errors };
    setProfessionalProfile(check.cleaned);
    return { success: true, professional: check.cleaned };
  }, []);

  const updateDemoSkillsAndVehicles = useCallback((values) => {
    if (!DEMO_MODE_ENABLED) {
      return { error: 'Live skill and vehicle updates are scheduled for Phase 08.' };
    }
    const check = validateMechanicSkillsAndVehicles(values);
    if (!check.valid) return { error: check.error };
    setSupportedSkills(check.cleaned.skills);
    setSupportedVehicleTypes(check.cleaned.vehicleTypes);
    setSupportedBreakdownCategories(check.cleaned.breakdownCategories);
    return { success: true, ...check.cleaned };
  }, []);

  const updateDemoWorkingHours = useCallback((schedule) => {
    if (!DEMO_MODE_ENABLED) {
      return { error: 'Live working-hour updates are scheduled for Phase 08.' };
    }
    const check = validateWorkingHoursSchedule(schedule);
    if (!check.valid) return { error: check.error };
    setWorkingHours(check.cleaned);
    return { success: true, working_hours: check.cleaned };
  }, []);

  const updateDemoServiceArea = useCallback((values) => {
    if (!DEMO_MODE_ENABLED) {
      return { error: 'Live service-area updates are scheduled for Phase 08.' };
    }
    const check = validateServiceAreaConfig(values);
    if (!check.valid) return { error: check.error };
    setServiceArea(check.cleaned);
    return { success: true, service_area: check.cleaned };
  }, []);

  const createDemoSupportTicket = useCallback(
    (payload) => {
      if (!DEMO_MODE_ENABLED) {
        return { error: 'Live support ticket creation is scheduled for Phase 08.' };
      }
      let actionResult = null;
      setSupportTickets((prev) => {
        const { tickets: nextTickets, result } = executeSupportTicketMutation(
          prev,
          { type: 'CREATE_TICKET', payload },
          sessionKey
        );
        actionResult = result;
        return nextTickets;
      });
      return actionResult || { error: 'Unable to create demonstration support ticket.' };
    },
    [sessionKey]
  );

  const replyToDemoSupportTicket = useCallback(
    (ticketId, message) => {
      if (!DEMO_MODE_ENABLED) {
        return { error: 'Live support ticket replies are scheduled for Phase 08 and Phase 18.' };
      }
      let actionResult = null;
      setSupportTickets((prev) => {
        const { tickets: nextTickets, result } = executeSupportTicketMutation(
          prev,
          { type: 'REPLY_TICKET', ticketId, message },
          sessionKey
        );
        actionResult = result;
        return nextTickets;
      });
      return actionResult || { error: 'Unable to send demonstration ticket reply.' };
    },
    [sessionKey]
  );

  const closeDemoSupportTicket = useCallback(
    (ticketId) => {
      if (!DEMO_MODE_ENABLED) {
        return { error: 'Live support ticket closure is scheduled for Phase 08.' };
      }
      let actionResult = null;
      setSupportTickets((prev) => {
        const { tickets: nextTickets, result } = executeSupportTicketMutation(
          prev,
          { type: 'CLOSE_TICKET', ticketId },
          sessionKey
        );
        actionResult = result;
        return nextTickets;
      });
      return actionResult || { error: 'Unable to close demonstration support ticket.' };
    },
    [sessionKey]
  );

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
        personalProfile,
        professionalProfile,
        supportedSkills,
        supportedVehicleTypes,
        supportedBreakdownCategories,
        workingHours,
        serviceArea,
        profileAvatarUrl,
        profileLoading,
        profileError,
        professionalLoading,
        professionalError,
        avatarLoading,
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
        updateDemoPersonalProfile,
        savePersonalProfile,
        saveProfessionalDetails,
        uploadProfileAvatar,
        deleteProfileAvatar,
        setDemoProfileAvatar,
        removeDemoProfileAvatar,
        updateDemoProfessionalProfile,
        updateDemoSkillsAndVehicles,
        updateDemoWorkingHours,
        updateDemoServiceArea,
        createDemoSupportTicket,
        replyToDemoSupportTicket,
        closeDemoSupportTicket,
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
