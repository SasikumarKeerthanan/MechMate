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
  buildMechanicReviewReplyPayload,
  buildPersonalProfilePatchPayload,
  buildProfessionalProfilePatchPayload,
  buildSupportTicketCreatePayload,
  buildSupportTicketReplyPayload,
  computeMechanicRatingSummary,
  executeMechanicJobMutation,
  executeSupportTicketMutation,
  getCanonicalCancelledJobs,
  getCanonicalCompletedJobs,
  isMechanicDemoModeEnabled,
  isSameAsiaColomboDay,
  MECHANIC_ACTIVE_STATUSES,
  normalizeActiveJobsApiResponse,
  normalizeAssistanceRequestsApiResponse,
  normalizeHistoricalJobPayload,
  normalizeJobHistoryApiResponse,
  normalizeMechanicApiError,
  normalizeMechanicAvailabilityResponse,
  normalizeMechanicDashboardResponse,
  normalizeMechanicPreferencesResponse,
  normalizeMechanicProfessionalResponse,
  normalizeMechanicProfileResponse,
  normalizeMechanicRecentActivitiesResponse,
  normalizeMechanicReviewPayload,
  normalizeMechanicReviewSummaryResponse,
  normalizeMechanicReviewsApiResponse,
  normalizeSupportTicketPayload,
  normalizeSupportTicketSummaryResponse,
  normalizeSupportTicketsApiResponse,
  normalizeMechanicServiceAreasResponse,
  normalizeMechanicStatus,
  normalizeMechanicWorkingHoursResponse,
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
  const [preferencesLoading, setPreferencesLoading] = useState(false);
  const [preferencesError, setPreferencesError] = useState('');
  const [preferencesConfigured, setPreferencesConfigured] = useState(DEMO_MODE_ENABLED);
  const [workingHoursConfigured, setWorkingHoursConfigured] = useState(DEMO_MODE_ENABLED);
  const [serviceAreaConfigured, setServiceAreaConfigured] = useState(DEMO_MODE_ENABLED);
  const [availabilityMeta, setAvailabilityMeta] = useState(() => ({
    is_configured: DEMO_MODE_ENABLED,
    can_set_available: DEMO_MODE_ENABLED,
    has_active_job: false,
    restriction_reason: null,
  }));
  const [availabilityUpdating, setAvailabilityUpdating] = useState(false);
  const availabilitySeqRef = useRef(0);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [requestsMeta, setRequestsMeta] = useState(() => ({
    visibility_available: DEMO_MODE_ENABLED,
    visibility_reason: null,
    total_available: DEMO_MODE_ENABLED,
  }));
  const [activeJobsLoading, setActiveJobsLoading] = useState(false);
  const [activeJobsError, setActiveJobsError] = useState('');
  const [activeJobsMeta, setActiveJobsMeta] = useState(() => ({
    active_jobs_count: DEMO_MODE_ENABLED ? DEMO_ACTIVE_JOBS.length : null,
    has_multiple_active_jobs: false,
    is_truncated: false,
  }));
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyJobs, setHistoryJobs] = useState([]);
  const [historyMeta, setHistoryMeta] = useState(() => ({
    total: null,
    total_available: false,
    is_truncated: false,
    has_more: false,
    next_cursor: null,
  }));
  const [historySummary, setHistorySummary] = useState(() => ({
    completed_jobs_count: null,
    cancelled_jobs_count: null,
    total_available: false,
    is_truncated: false,
  }));
  const [historyDetailsLoading, setHistoryDetailsLoading] = useState(false);
  const [historyDetailsError, setHistoryDetailsError] = useState('');
  const [selectedHistoryJob, setSelectedHistoryJob] = useState(null);
  const historySeqRef = useRef(0);
  const historyDetailsSeqRef = useRef(0);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewsMeta, setReviewsMeta] = useState(() => ({
    total: null,
    total_available: false,
    is_truncated: false,
    has_more: false,
    next_cursor: null,
  }));
  const [reviewSummary, setReviewSummary] = useState(() =>
    normalizeMechanicReviewSummaryResponse(null)
  );
  const [replySubmittingId, setReplySubmittingId] = useState(null);
  const reviewsSeqRef = useRef(0);
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [supportMeta, setSupportMeta] = useState(() => ({
    total: null,
    total_available: false,
    is_truncated: false,
    has_more: false,
    next_cursor: null,
  }));
  const [supportSummary, setSupportSummary] = useState(() =>
    normalizeSupportTicketSummaryResponse(null)
  );
  const [selectedSupportTicket, setSelectedSupportTicket] = useState(null);
  const [supportDetailsLoading, setSupportDetailsLoading] = useState(false);
  const [supportDetailsError, setSupportDetailsError] = useState('');
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [supportReplySubmitting, setSupportReplySubmitting] = useState(false);
  const [supportClosing, setSupportClosing] = useState(false);
  const supportSeqRef = useRef(0);
  const supportDetailsSeqRef = useRef(0);
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState('');
  const [dashboardRecentActivities, setDashboardRecentActivities] = useState(() =>
    normalizeMechanicRecentActivitiesResponse(null)
  );
  const [recentActivitiesLoading, setRecentActivitiesLoading] = useState(false);
  const [recentActivitiesError, setRecentActivitiesError] = useState('');
  const dashboardSeqRef = useRef(0);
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
      setPreferencesLoading(true);
      setRequestsLoading(true);
      setActiveJobsLoading(true);
      setDashboardLoading(true);
      setRecentActivitiesLoading(true);
      setProfileError('');
      setProfessionalError('');
      setPreferencesError('');
      setRequestsError('');
      setActiveJobsError('');
      setDashboardError('');
      setRecentActivitiesError('');

      try {
        const [profRes, proRes, prefsRes, hoursRes, areaRes, availRes, reqRes, actRes, histRes, revSumRes, dashRes, actFeedRes] = await Promise.allSettled([
          mechanicApi.getProfile({ signal }),
          mechanicApi.getProfessionalDetails({ signal }),
          mechanicApi.getPreferences({ signal }),
          mechanicApi.getWorkingHours({ signal }),
          mechanicApi.getServiceAreas({ signal }),
          mechanicApi.getAvailability({ signal }),
          mechanicApi.getAssistanceRequests({}, { signal }),
          mechanicApi.getActiveJobs({}, { signal }),
          mechanicApi.getJobHistory({ limit: 20 }, { signal }),
          mechanicApi.getReviewSummary({ signal }),
          mechanicApi.getDashboard({ signal }),
          mechanicApi.getDashboardRecentActivities({ limit: 8 }, { signal }),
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

        if (prefsRes.status === 'fulfilled') {
          const p = normalizeMechanicPreferencesResponse(prefsRes.value?.data?.preferences);
          setSupportedSkills(p.skills);
          setSupportedVehicleTypes(p.supported_vehicle_types);
          setSupportedBreakdownCategories(p.supported_breakdown_categories);
          setPreferencesConfigured(p.is_configured);
        } else if (prefsRes.reason?.name !== 'CanceledError' && prefsRes.reason?.code !== 'ERR_CANCELED') {
          setPreferencesError(
            normalizeMechanicApiError(prefsRes.reason, 'Unable to load skills and preferences.').message
          );
        }

        if (hoursRes.status === 'fulfilled') {
          const h = normalizeMechanicWorkingHoursResponse(hoursRes.value?.data);
          setWorkingHours(h.working_hours);
          setWorkingHoursConfigured(h.is_configured);
        }

        if (areaRes.status === 'fulfilled') {
          const a = normalizeMechanicServiceAreasResponse(areaRes.value?.data?.service_area);
          setServiceArea(a);
          setServiceAreaConfigured(a.is_configured);
        }

        if (availRes.status === 'fulfilled') {
          const av = normalizeMechanicAvailabilityResponse(availRes.value?.data);
          setJobState((prev) => {
            const next = { ...prev, availability: av.availability };
            jobStateRef.current = next;
            return next;
          });
          setAvailabilityMeta({
            is_configured: av.is_configured,
            can_set_available: av.can_set_available,
            has_active_job: av.has_active_job,
            restriction_reason: av.restriction_reason,
          });
        }

        if (reqRes.status === 'fulfilled') {
          const rq = normalizeAssistanceRequestsApiResponse(reqRes.value?.data);
          setJobState((prev) => {
            const next = { ...prev, assistanceRequests: rq.requests };
            jobStateRef.current = next;
            return next;
          });
          setRequestsMeta({
            visibility_available: rq.visibility_available,
            visibility_reason: rq.visibility_reason,
            total_available: rq.total_available,
          });
        } else if (reqRes.reason?.name !== 'CanceledError' && reqRes.reason?.code !== 'ERR_CANCELED') {
          setRequestsError(
            normalizeMechanicApiError(reqRes.reason, 'Unable to load assistance requests.').message
          );
        }

        if (actRes.status === 'fulfilled') {
          const aj = normalizeActiveJobsApiResponse(actRes.value?.data);
          setJobState((prev) => {
            const next = { ...prev, activeJobs: aj.active_jobs };
            jobStateRef.current = next;
            return next;
          });
          setActiveJobsMeta({
            active_jobs_count: aj.active_jobs_count,
            has_multiple_active_jobs: aj.has_multiple_active_jobs,
            is_truncated: aj.is_truncated,
          });
        } else if (actRes.reason?.name !== 'CanceledError' && actRes.reason?.code !== 'ERR_CANCELED') {
          setActiveJobsError(
            normalizeMechanicApiError(actRes.reason, 'Unable to load active jobs.').message
          );
        }

        if (histRes.status === 'fulfilled') {
          const hs = normalizeJobHistoryApiResponse(histRes.value?.data);
          setHistorySummary(hs.summary);
        } else if (histRes.reason?.name !== 'CanceledError' && histRes.reason?.code !== 'ERR_CANCELED') {
          setHistorySummary({
            completed_jobs_count: null,
            cancelled_jobs_count: null,
            total_available: false,
            is_truncated: false,
          });
        }

        if (revSumRes.status === 'fulfilled') {
          setReviewSummary(normalizeMechanicReviewSummaryResponse(revSumRes.value?.data?.summary));
        } else if (revSumRes.reason?.name !== 'CanceledError' && revSumRes.reason?.code !== 'ERR_CANCELED') {
          setReviewSummary(normalizeMechanicReviewSummaryResponse(null));
        }

        if (dashRes.status === 'fulfilled') {
          setDashboardSummary(normalizeMechanicDashboardResponse(dashRes.value?.data?.dashboard));
        } else if (dashRes.reason?.name !== 'CanceledError' && dashRes.reason?.code !== 'ERR_CANCELED') {
          setDashboardSummary(null);
          setDashboardError(
            normalizeMechanicApiError(dashRes.reason, 'Unable to load dashboard summary.').message
          );
        }

        if (actFeedRes.status === 'fulfilled') {
          setDashboardRecentActivities(normalizeMechanicRecentActivitiesResponse(actFeedRes.value?.data));
        } else if (actFeedRes.reason?.name !== 'CanceledError' && actFeedRes.reason?.code !== 'ERR_CANCELED') {
          setDashboardRecentActivities(normalizeMechanicRecentActivitiesResponse(null));
          setRecentActivitiesError(
            normalizeMechanicApiError(actFeedRes.reason, 'Unable to load recent activities.').message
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
          setPreferencesLoading(false);
          setRequestsLoading(false);
          setActiveJobsLoading(false);
          setDashboardLoading(false);
          setRecentActivitiesLoading(false);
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
    setPreferencesError('');
    setProfileLoading(false);
    setProfessionalLoading(false);
    setPreferencesLoading(false);
    setAvatarLoading(false);
    setPreferencesConfigured(DEMO_MODE_ENABLED);
    setWorkingHoursConfigured(DEMO_MODE_ENABLED);
    setServiceAreaConfigured(DEMO_MODE_ENABLED);
    setAvailabilityMeta({
      is_configured: DEMO_MODE_ENABLED,
      can_set_available: DEMO_MODE_ENABLED,
      has_active_job: false,
      restriction_reason: null,
    });
    setAvailabilityUpdating(false);
    availabilitySeqRef.current += 1;
    setRequestsLoading(false);
    setRequestsError('');
    setRequestsMeta({
      visibility_available: DEMO_MODE_ENABLED,
      visibility_reason: null,
      total_available: DEMO_MODE_ENABLED,
    });
    setActiveJobsLoading(false);
    setActiveJobsError('');
    setActiveJobsMeta({
      active_jobs_count: DEMO_MODE_ENABLED ? DEMO_ACTIVE_JOBS.length : null,
      has_multiple_active_jobs: false,
      is_truncated: false,
    });
    setHistoryLoading(false);
    setHistoryError('');
    setHistoryJobs([]);
    setHistoryMeta({
      total: null,
      total_available: false,
      is_truncated: false,
      has_more: false,
      next_cursor: null,
    });
    setHistorySummary({
      completed_jobs_count: null,
      cancelled_jobs_count: null,
      total_available: false,
      is_truncated: false,
    });
    setHistoryDetailsLoading(false);
    setHistoryDetailsError('');
    setSelectedHistoryJob(null);
    historySeqRef.current += 1;
    historyDetailsSeqRef.current += 1;
    setReviewsLoading(false);
    setReviewsError('');
    setReviewsMeta({
      total: null,
      total_available: false,
      is_truncated: false,
      has_more: false,
      next_cursor: null,
    });
    setReviewSummary(normalizeMechanicReviewSummaryResponse(null));
    setReplySubmittingId(null);
    reviewsSeqRef.current += 1;
    setSupportLoading(false);
    setSupportError('');
    setSupportMeta({
      total: null,
      total_available: false,
      is_truncated: false,
      has_more: false,
      next_cursor: null,
    });
    setSupportSummary(normalizeSupportTicketSummaryResponse(null));
    setSelectedSupportTicket(null);
    setSupportDetailsLoading(false);
    setSupportDetailsError('');
    setSupportSubmitting(false);
    setSupportReplySubmitting(false);
    setSupportClosing(false);
    supportSeqRef.current += 1;
    supportDetailsSeqRef.current += 1;
    setDashboardSummary(null);
    setDashboardLoading(false);
    setDashboardError('');
    setDashboardRecentActivities(normalizeMechanicRecentActivitiesResponse(null));
    setRecentActivitiesLoading(false);
    setRecentActivitiesError('');
    dashboardSeqRef.current += 1;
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
        'Live mechanic availability updates use updateAvailabilityStatus().'
      ),
    [runJobMutation]
  );

  const updateAvailabilityStatus = useCallback(
    async (nextAvailability) => {
      if (DEMO_MODE_ENABLED) {
        return setDemoAvailability(nextAvailability);
      }
      if (!['available', 'busy', 'offline'].includes(nextAvailability)) {
        return { error: 'Invalid availability option.' };
      }
      if (availabilityUpdating) {
        return { error: 'An availability update is already in progress.' };
      }

      const capturedSession = activeSessionRef.current;
      const reqSeq = ++availabilitySeqRef.current;
      setAvailabilityUpdating(true);

      try {
        const { data } = await mechanicApi.updateAvailability({ availability: nextAvailability });
        if (
          activeSessionRef.current !== capturedSession ||
          availabilitySeqRef.current !== reqSeq
        ) {
          return { error: 'Superseded by a newer availability request.' };
        }
        const av = normalizeMechanicAvailabilityResponse(data);
        setJobState((prev) => {
          const next = { ...prev, availability: av.availability };
          jobStateRef.current = next;
          return next;
        });
        setAvailabilityMeta({
          is_configured: av.is_configured,
          can_set_available: av.can_set_available,
          has_active_job: av.has_active_job,
          restriction_reason: av.restriction_reason,
        });
        return { success: true, availability: av.availability };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        const parsed = normalizeMechanicApiError(err, 'Unable to update availability.');
        return { error: parsed.message };
      } finally {
        if (activeSessionRef.current === capturedSession) {
          setAvailabilityUpdating(false);
        }
      }
    },
    [setDemoAvailability, availabilityUpdating]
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

  const saveSkillsAndVehicles = useCallback(
    async (values) => {
      if (DEMO_MODE_ENABLED) {
        return updateDemoSkillsAndVehicles(values);
      }
      const check = validateMechanicSkillsAndVehicles(values);
      if (!check.valid) return { error: check.error };
      const capturedSession = activeSessionRef.current;
      try {
        const { data } = await mechanicApi.updatePreferences({
          skills: check.cleaned.skills,
          supported_vehicle_types: check.cleaned.vehicleTypes,
          supported_breakdown_categories: check.cleaned.breakdownCategories,
        });
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        const p = normalizeMechanicPreferencesResponse(data?.preferences);
        setSupportedSkills(p.skills);
        setSupportedVehicleTypes(p.supported_vehicle_types);
        setSupportedBreakdownCategories(p.supported_breakdown_categories);
        setPreferencesConfigured(p.is_configured);
        return { success: true, ...p };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        return { error: normalizeMechanicApiError(err, 'Unable to save skills and preferences.').message };
      }
    },
    [updateDemoSkillsAndVehicles]
  );

  const saveWorkingHours = useCallback(
    async (schedule) => {
      if (DEMO_MODE_ENABLED) {
        return updateDemoWorkingHours(schedule);
      }
      const check = validateWorkingHoursSchedule(schedule);
      if (!check.valid) return { error: check.error };
      const capturedSession = activeSessionRef.current;
      try {
        const { data } = await mechanicApi.updateWorkingHours({ working_hours: check.cleaned });
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        const h = normalizeMechanicWorkingHoursResponse(data);
        setWorkingHours(h.working_hours);
        setWorkingHoursConfigured(h.is_configured);
        return { success: true, ...h };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        return { error: normalizeMechanicApiError(err, 'Unable to save working hours.').message };
      }
    },
    [updateDemoWorkingHours]
  );

  const saveServiceAreas = useCallback(
    async (values) => {
      if (DEMO_MODE_ENABLED) {
        return updateDemoServiceArea(values);
      }
      const check = validateServiceAreaConfig(values);
      if (!check.valid) return { error: check.error };
      const capturedSession = activeSessionRef.current;
      try {
        const { data } = await mechanicApi.updateServiceAreas(check.cleaned);
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        const a = normalizeMechanicServiceAreasResponse(data?.service_area);
        setServiceArea(a);
        setServiceAreaConfigured(a.is_configured);
        return { success: true, service_area: a };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) return { error: 'Session changed.' };
        return { error: normalizeMechanicApiError(err, 'Unable to save service areas.').message };
      }
    },
    [updateDemoServiceArea]
  );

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

  const refreshActivityData = useCallback(() => {
    if (DEMO_MODE_ENABLED || sessionKey === 'guest') return;
    const controller = new AbortController();
    loadLiveProfileBundle(controller.signal);
  }, [sessionKey, loadLiveProfileBundle]);

  const loadJobHistoryPage = useCallback(
    async (params = {}, { append = false, signal } = {}) => {
      if (DEMO_MODE_ENABLED || sessionKey === 'guest') return null;
      const capturedSession = activeSessionRef.current;
      const reqSeq = ++historySeqRef.current;
      setHistoryLoading(true);
      setHistoryError('');

      try {
        const cleanParams = {};
        Object.entries(params || {}).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '' && v !== 'all') {
            cleanParams[k] = v;
          } else if (k === 'status' && v) {
            cleanParams[k] = v;
          }
        });
        const { data } = await mechanicApi.getJobHistory(cleanParams, { signal });
        if (
          activeSessionRef.current !== capturedSession ||
          historySeqRef.current !== reqSeq ||
          signal?.aborted
        ) {
          return null;
        }
        const normalized = normalizeJobHistoryApiResponse(data);
        setHistoryJobs((prev) => {
          if (!append) return normalized.jobs;
          const seen = new Set(prev.map((j) => j.id));
          const merged = [...prev];
          normalized.jobs.forEach((j) => {
            if (!seen.has(j.id)) {
              seen.add(j.id);
              merged.push(j);
            }
          });
          return merged;
        });
        setHistoryMeta({
          total: normalized.total,
          total_available: normalized.total_available,
          is_truncated: normalized.is_truncated,
          has_more: normalized.has_more,
          next_cursor: normalized.next_cursor,
        });
        setHistorySummary(normalized.summary);
        return normalized;
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return null;
        }
        if (activeSessionRef.current === capturedSession && historySeqRef.current === reqSeq) {
          if (!append) setHistoryJobs([]);
          setHistoryError(
            normalizeMechanicApiError(err, 'Unable to load job history.').message
          );
        }
        return null;
      } finally {
        if (activeSessionRef.current === capturedSession && historySeqRef.current === reqSeq) {
          setHistoryLoading(false);
        }
      }
    },
    [sessionKey]
  );

  const loadJobHistoryDetails = useCallback(
    async (id, { signal } = {}) => {
      if (DEMO_MODE_ENABLED || sessionKey === 'guest' || !id) return null;
      const capturedSession = activeSessionRef.current;
      const reqSeq = ++historyDetailsSeqRef.current;
      setHistoryDetailsLoading(true);
      setHistoryDetailsError('');
      setSelectedHistoryJob(null);

      try {
        const { data } = await mechanicApi.getJobHistoryDetails(id, { signal });
        if (
          activeSessionRef.current !== capturedSession ||
          historyDetailsSeqRef.current !== reqSeq ||
          signal?.aborted
        ) {
          return null;
        }
        const normalized = normalizeHistoricalJobPayload(data?.job);
        if (!normalized) {
          setHistoryDetailsError('Historical job record is unavailable.');
          return null;
        }
        setSelectedHistoryJob(normalized);
        return normalized;
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return null;
        }
        if (
          activeSessionRef.current === capturedSession &&
          historyDetailsSeqRef.current === reqSeq
        ) {
          setSelectedHistoryJob(null);
          setHistoryDetailsError(
            normalizeMechanicApiError(err, 'Historical job record could not be loaded.').message
          );
        }
        return null;
      } finally {
        if (
          activeSessionRef.current === capturedSession &&
          historyDetailsSeqRef.current === reqSeq
        ) {
          setHistoryDetailsLoading(false);
        }
      }
    },
    [sessionKey]
  );

  const clearSelectedHistoryJob = useCallback(() => {
    historyDetailsSeqRef.current += 1;
    setSelectedHistoryJob(null);
    setHistoryDetailsError('');
    setHistoryDetailsLoading(false);
  }, []);

  const loadReviewsPage = useCallback(
    async (params = {}, { append = false, signal } = {}) => {
      if (DEMO_MODE_ENABLED || sessionKey === 'guest') return null;
      const capturedSession = activeSessionRef.current;
      const reqSeq = ++reviewsSeqRef.current;
      setReviewsLoading(true);
      setReviewsError('');

      try {
        const cleanParams = {};
        Object.entries(params || {}).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '' && v !== 'all') {
            cleanParams[k] = v;
          }
        });
        const { data } = await mechanicApi.getReviews(cleanParams, { signal });
        if (
          activeSessionRef.current !== capturedSession ||
          reviewsSeqRef.current !== reqSeq ||
          signal?.aborted
        ) {
          return null;
        }
        const normalized = normalizeMechanicReviewsApiResponse(data);
        setReviews((prev) => {
          if (!append) return normalized.reviews;
          const seen = new Set(prev.map((r) => r.id));
          const merged = [...prev];
          normalized.reviews.forEach((r) => {
            if (!seen.has(r.id)) {
              seen.add(r.id);
              merged.push(r);
            }
          });
          return merged;
        });
        setReviewsMeta({
          total: normalized.total,
          total_available: normalized.total_available,
          is_truncated: normalized.is_truncated,
          has_more: normalized.has_more,
          next_cursor: normalized.next_cursor,
        });
        setReviewSummary(normalized.summary);
        return normalized;
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return null;
        }
        if (activeSessionRef.current === capturedSession && reviewsSeqRef.current === reqSeq) {
          if (!append) setReviews([]);
          setReviewsError(
            normalizeMechanicApiError(err, 'Unable to load customer reviews.').message
          );
        }
        return null;
      } finally {
        if (activeSessionRef.current === capturedSession && reviewsSeqRef.current === reqSeq) {
          setReviewsLoading(false);
        }
      }
    },
    [sessionKey]
  );

  const submitReviewReply = useCallback(
    async (reviewId, replyText) => {
      if (DEMO_MODE_ENABLED) {
        return replyToDemoReview(reviewId, replyText);
      }
      if (sessionKey === 'guest') {
        return { error: 'Please sign in to reply to reviews.' };
      }
      const check = buildMechanicReviewReplyPayload(replyText);
      if (!check.valid) {
        return { error: check.error };
      }

      const capturedSession = activeSessionRef.current;
      const hadExistingReply = Boolean(
        reviews.find((r) => r.id === reviewId)?.has_reply ||
          reviews.find((r) => r.id === reviewId)?.provider_reply
      );
      setReplySubmittingId(reviewId);

      try {
        const { data } = await mechanicApi.submitReviewReply(reviewId, check.payload);
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        const updated = normalizeMechanicReviewPayload(data?.review);
        if (updated) {
          setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        }
        try {
          const sumRes = await mechanicApi.getReviewSummary();
          if (activeSessionRef.current === capturedSession) {
            setReviewSummary(normalizeMechanicReviewSummaryResponse(sumRes.data?.summary));
          }
        } catch {
          // Non-fatal: summary refresh failed; review list already updated
        }
        return { success: true, review: updated, isEdit: hadExistingReply };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        const parsed = normalizeMechanicApiError(err, 'Unable to save provider reply.');
        return { error: parsed.message };
      } finally {
        if (activeSessionRef.current === capturedSession) {
          setReplySubmittingId(null);
        }
      }
    },
    [sessionKey, reviews, replyToDemoReview]
  );

  const loadSupportTicketsPage = useCallback(
    async (params = {}, { append = false, signal } = {}) => {
      if (DEMO_MODE_ENABLED || sessionKey === 'guest') return null;
      const capturedSession = activeSessionRef.current;
      const reqSeq = ++supportSeqRef.current;
      setSupportLoading(true);
      setSupportError('');

      try {
        const cleanParams = {};
        Object.entries(params || {}).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '' && v !== 'all') {
            cleanParams[k] = v;
          }
        });
        const [listRes, sumRes] = await Promise.allSettled([
          mechanicApi.getSupportTickets(cleanParams, { signal }),
          append ? Promise.resolve(null) : mechanicApi.getSupportTicketSummary({ signal }),
        ]);

        if (
          activeSessionRef.current !== capturedSession ||
          supportSeqRef.current !== reqSeq ||
          signal?.aborted
        ) {
          return null;
        }

        if (listRes.status !== 'fulfilled') {
          throw listRes.reason;
        }

        const normalized = normalizeSupportTicketsApiResponse(listRes.value?.data);
        setSupportTickets((prev) => {
          if (!append) return normalized.tickets;
          const seen = new Set(prev.map((t) => t.id));
          const merged = [...prev];
          normalized.tickets.forEach((t) => {
            if (!seen.has(t.id)) {
              seen.add(t.id);
              merged.push(t);
            }
          });
          return merged;
        });
        setSupportMeta({
          total: normalized.total,
          total_available: normalized.total_available,
          is_truncated: normalized.is_truncated,
          has_more: normalized.has_more,
          next_cursor: normalized.next_cursor,
        });

        if (sumRes.status === 'fulfilled' && sumRes.value?.data?.summary) {
          setSupportSummary(normalizeSupportTicketSummaryResponse(sumRes.value.data.summary));
        } else {
          setSupportSummary(normalized.summary);
        }
        return normalized;
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return null;
        }
        if (activeSessionRef.current === capturedSession && supportSeqRef.current === reqSeq) {
          if (!append) setSupportTickets([]);
          setSupportError(
            normalizeMechanicApiError(err, 'Unable to load support tickets.').message
          );
        }
        return null;
      } finally {
        if (activeSessionRef.current === capturedSession && supportSeqRef.current === reqSeq) {
          setSupportLoading(false);
        }
      }
    },
    [sessionKey]
  );

  const loadSupportTicketDetails = useCallback(
    async (id, { signal } = {}) => {
      if (DEMO_MODE_ENABLED || sessionKey === 'guest' || !id) return null;
      const capturedSession = activeSessionRef.current;
      const reqSeq = ++supportDetailsSeqRef.current;
      setSupportDetailsLoading(true);
      setSupportDetailsError('');
      setSelectedSupportTicket(null);

      try {
        const { data } = await mechanicApi.getSupportTicket(id, {}, { signal });
        if (
          activeSessionRef.current !== capturedSession ||
          supportDetailsSeqRef.current !== reqSeq ||
          signal?.aborted
        ) {
          return null;
        }
        const normalized = normalizeSupportTicketPayload(data?.ticket);
        if (!normalized) {
          setSupportDetailsError('Support ticket record is unavailable.');
          return null;
        }
        setSelectedSupportTicket(normalized);
        return normalized;
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return null;
        }
        if (
          activeSessionRef.current === capturedSession &&
          supportDetailsSeqRef.current === reqSeq
        ) {
          setSelectedSupportTicket(null);
          setSupportDetailsError(
            normalizeMechanicApiError(err, 'Support ticket could not be loaded.').message
          );
        }
        return null;
      } finally {
        if (
          activeSessionRef.current === capturedSession &&
          supportDetailsSeqRef.current === reqSeq
        ) {
          setSupportDetailsLoading(false);
        }
      }
    },
    [sessionKey]
  );

  const clearSelectedSupportTicket = useCallback(() => {
    supportDetailsSeqRef.current += 1;
    setSelectedSupportTicket(null);
    setSupportDetailsError('');
    setSupportDetailsLoading(false);
  }, []);

  const createSupportTicket = useCallback(
    async (payload) => {
      if (DEMO_MODE_ENABLED) {
        return createDemoSupportTicket(payload);
      }
      if (sessionKey === 'guest') {
        return { error: 'Please sign in to create a support ticket.' };
      }
      const check = buildSupportTicketCreatePayload(payload);
      if (!check.valid) return { error: check.error };
      if (supportSubmitting) return { error: 'Submission already in progress.' };

      const capturedSession = activeSessionRef.current;
      setSupportSubmitting(true);

      try {
        const { data } = await mechanicApi.createSupportTicket(check.payload);
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        const created = normalizeSupportTicketPayload(data?.ticket);
        if (created) {
          setSupportTickets((prev) => [created, ...prev]);
          setSelectedSupportTicket(created);
        }
        try {
          const sumRes = await mechanicApi.getSupportTicketSummary();
          if (activeSessionRef.current === capturedSession) {
            setSupportSummary(normalizeSupportTicketSummaryResponse(sumRes.data?.summary));
          }
        } catch {
          // Non-fatal
        }
        return { success: true, ticket: created };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        return { error: normalizeMechanicApiError(err, 'Unable to create support ticket.').message };
      } finally {
        if (activeSessionRef.current === capturedSession) {
          setSupportSubmitting(false);
        }
      }
    },
    [sessionKey, supportSubmitting, createDemoSupportTicket]
  );

  const replyToSupportTicket = useCallback(
    async (ticketId, message) => {
      if (DEMO_MODE_ENABLED) {
        return replyToDemoSupportTicket(ticketId, message);
      }
      if (sessionKey === 'guest') {
        return { error: 'Please sign in to reply.' };
      }
      const check = buildSupportTicketReplyPayload(message);
      if (!check.valid) return { error: check.error };
      if (supportReplySubmitting) return { error: 'Reply submission already in progress.' };

      const capturedSession = activeSessionRef.current;
      setSupportReplySubmitting(true);

      try {
        const { data } = await mechanicApi.replyToSupportTicket(ticketId, check.payload);
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        const updated = normalizeSupportTicketPayload(data?.ticket);
        if (updated) {
          setSupportTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          setSelectedSupportTicket(updated);
        }
        return { success: true, ticket: updated };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        return { error: normalizeMechanicApiError(err, 'Unable to send reply.').message };
      } finally {
        if (activeSessionRef.current === capturedSession) {
          setSupportReplySubmitting(false);
        }
      }
    },
    [sessionKey, supportReplySubmitting, replyToDemoSupportTicket]
  );

  const closeSupportTicket = useCallback(
    async (ticketId) => {
      if (DEMO_MODE_ENABLED) {
        return closeDemoSupportTicket(ticketId);
      }
      if (sessionKey === 'guest') {
        return { error: 'Please sign in to close this ticket.' };
      }
      if (supportClosing) return { error: 'Closure already in progress.' };

      const capturedSession = activeSessionRef.current;
      setSupportClosing(true);

      try {
        const { data } = await mechanicApi.closeSupportTicket(ticketId);
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        const updated = normalizeSupportTicketPayload(data?.ticket);
        if (updated) {
          setSupportTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          setSelectedSupportTicket(updated);
        }
        try {
          const sumRes = await mechanicApi.getSupportTicketSummary();
          if (activeSessionRef.current === capturedSession) {
            setSupportSummary(normalizeSupportTicketSummaryResponse(sumRes.data?.summary));
          }
        } catch {
          // Non-fatal
        }
        return { success: true, ticket: updated };
      } catch (err) {
        if (activeSessionRef.current !== capturedSession) {
          return { error: 'Session changed.' };
        }
        return { error: normalizeMechanicApiError(err, 'Unable to close support ticket.').message };
      } finally {
        if (activeSessionRef.current === capturedSession) {
          setSupportClosing(false);
        }
      }
    },
    [sessionKey, supportClosing, closeDemoSupportTicket]
  );

  const refreshDashboardData = useCallback(
    async ({ signal } = {}) => {
      if (DEMO_MODE_ENABLED || sessionKey === 'guest') return;
      const capturedSession = activeSessionRef.current;
      const reqSeq = ++dashboardSeqRef.current;
      setDashboardLoading(true);
      setRecentActivitiesLoading(true);
      setDashboardError('');
      setRecentActivitiesError('');

      try {
        const [dashRes, actFeedRes] = await Promise.allSettled([
          mechanicApi.getDashboard({ signal }),
          mechanicApi.getDashboardRecentActivities({ limit: 8 }, { signal }),
        ]);
        if (
          activeSessionRef.current !== capturedSession ||
          dashboardSeqRef.current !== reqSeq ||
          signal?.aborted
        ) {
          return;
        }
        if (dashRes.status === 'fulfilled') {
          setDashboardSummary(normalizeMechanicDashboardResponse(dashRes.value?.data?.dashboard));
        } else if (dashRes.reason?.name !== 'CanceledError' && dashRes.reason?.code !== 'ERR_CANCELED') {
          setDashboardError(
            normalizeMechanicApiError(dashRes.reason, 'Unable to refresh dashboard summary.').message
          );
        }
        if (actFeedRes.status === 'fulfilled') {
          setDashboardRecentActivities(normalizeMechanicRecentActivitiesResponse(actFeedRes.value?.data));
        } else if (actFeedRes.reason?.name !== 'CanceledError' && actFeedRes.reason?.code !== 'ERR_CANCELED') {
          setRecentActivitiesError(
            normalizeMechanicApiError(actFeedRes.reason, 'Unable to refresh recent activities.').message
          );
        }
      } finally {
        if (
          activeSessionRef.current === capturedSession &&
          dashboardSeqRef.current === reqSeq &&
          !signal?.aborted
        ) {
          setDashboardLoading(false);
          setRecentActivitiesLoading(false);
        }
      }
    },
    [sessionKey]
  );

  const stats = useMemo(() => {
    if (!DEMO_MODE_ENABLED) {
      const dashActive = dashboardSummary?.active_jobs?.total_available
        ? dashboardSummary.active_jobs.active_jobs_count
        : null;
      const dashComp = dashboardSummary?.job_history?.total_available
        ? dashboardSummary.job_history.completed_jobs_count
        : null;
      const dashCanc = dashboardSummary?.job_history?.total_available
        ? dashboardSummary.job_history.cancelled_jobs_count
        : null;
      const dashRatingAvail = Boolean(dashboardSummary?.rating_summary?.total_available);

      return {
        newRequestsCount: null,
        highPriorityCount: null,
        acceptedTodayCount: null,
        rejectedTodayCount: null,
        activeJobsCount: dashActive !== null ? dashActive : (activeJobsError ? null : activeJobsMeta.active_jobs_count),
        completedJobsCount: dashComp !== null ? dashComp : (historySummary.total_available ? historySummary.completed_jobs_count : null),
        cancelledJobsCount: dashCanc !== null ? dashCanc : (historySummary.total_available ? historySummary.cancelled_jobs_count : null),
        ratingSummary: dashRatingAvail
          ? {
              average_rating: dashboardSummary.rating_summary.average_rating,
              review_count: dashboardSummary.rating_summary.total_reviews ?? 0,
              total_available: true,
            }
          : reviewSummary.total_available
            ? {
                average_rating: reviewSummary.average_rating,
                review_count: reviewSummary.total_reviews ?? 0,
                total_available: true,
              }
            : { average_rating: null, review_count: null, total_available: false },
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
    }, [assistanceRequests, activeJobs, completedJobs, cancelledJobs, reviews, activeJobsError, activeJobsMeta, historySummary, reviewSummary, dashboardSummary]);

  return (
    <MechanicContext.Provider
      value={{
        isDemonstrationMode: DEMO_MODE_ENABLED,
        availability,
        availabilityMeta,
        availabilityUpdating,
        requestsLoading,
        requestsError,
        requestsMeta,
        activeJobsLoading,
        activeJobsError,
        activeJobsMeta,
        refreshActivityData,
        historyLoading,
        historyError,
        historyJobs,
        historyMeta,
        historySummary,
        historyDetailsLoading,
        historyDetailsError,
        selectedHistoryJob,
        loadJobHistoryPage,
        loadJobHistoryDetails,
        clearSelectedHistoryJob,
        reviewsLoading,
        reviewsError,
        reviewsMeta,
        reviewSummary,
        replySubmittingId,
        loadReviewsPage,
        submitReviewReply,
        supportLoading,
        supportError,
        supportMeta,
        supportSummary,
        selectedSupportTicket,
        supportDetailsLoading,
        supportDetailsError,
        supportSubmitting,
        supportReplySubmitting,
        supportClosing,
        loadSupportTicketsPage,
        loadSupportTicketDetails,
        clearSelectedSupportTicket,
        createSupportTicket,
        replyToSupportTicket,
        closeSupportTicket,
        dashboardSummary,
        dashboardLoading,
        dashboardError,
        dashboardRecentActivities,
        recentActivitiesLoading,
        recentActivitiesError,
        refreshDashboardData,
        setDemoAvailability,
        updateAvailabilityStatus,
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
        preferencesLoading,
        preferencesError,
        preferencesConfigured,
        workingHoursConfigured,
        serviceAreaConfigured,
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
        saveSkillsAndVehicles,
        saveWorkingHours,
        saveServiceAreas,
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
