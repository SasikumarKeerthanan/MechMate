import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import { vehicleOwnerApi } from '../../api/services';
import {
  BOOKING_STATUSES,
  BOOKING_TERMINAL_STATUSES,
  DEMO_MECHANICS,
  DEMO_SERVICE_CENTRES,
  REVIEW_MODERATION_STATUSES,
} from '../../services/vehicleOwnerDemoData';
import BookingDetailsModal from '../../components/vehicle-owner/BookingDetailsModal';
import RescheduleBookingModal from '../../components/vehicle-owner/RescheduleBookingModal';
import ReviewFormModal from '../../components/vehicle-owner/ReviewFormModal';
import ProviderDetailsModal from '../../components/vehicle-owner/ProviderDetailsModal';
import {
  EMERGENCY_REQUEST_FLOW,
  hasReviewForActivity,
  isEmergencyRequestCancellable,
} from '../../utils/vehicleOwnerValidation';
import './VehicleOwnerPages.css';

const VALID_TABS = ['bookings', 'requests', 'reviews'];

const BOOKING_UPCOMING_STATUSES = ['Pending', 'Confirmed', 'In Progress', 'Rescheduling Requested'];
const BOOKING_CANCELLED_STATUSES = ['Cancelled', 'Rejected'];
const REQUEST_TERMINAL_STATUSES = ['Completed', 'Cancelled', 'Rejected'];

const REQUEST_STATUS_FLOW = EMERGENCY_REQUEST_FLOW;

function getBookingBadgeClass(status) {
  switch (status) {
    case 'Confirmed':
    case 'Completed':
      return 'vo-badge vo-badge--green';
    case 'In Progress':
    case 'Pending':
      return 'vo-badge vo-badge--blue';
    case 'Rescheduling Requested':
      return 'vo-badge vo-badge--amber';
    case 'Cancelled':
    case 'Rejected':
      return 'vo-badge vo-badge--red';
    default:
      return 'vo-badge vo-badge--slate';
  }
}

function getRequestBadgeClass(status) {
  switch (status) {
    case 'Completed':
      return 'vo-badge vo-badge--green';
    case 'Submitted':
    case 'Mechanic Assigned':
    case 'En Route':
    case 'In Progress':
      return 'vo-badge vo-badge--amber';
    case 'Cancelled':
    case 'Rejected':
      return 'vo-badge vo-badge--red';
    default:
      return 'vo-badge vo-badge--slate';
  }
}

function getReviewBadgeClass(status) {
  switch (status) {
    case 'published':
      return 'vo-badge vo-badge--green';
    case 'pending':
      return 'vo-badge vo-badge--amber';
    case 'hidden':
    case 'flagged':
      return 'vo-badge vo-badge--red';
    default:
      return 'vo-badge vo-badge--slate';
  }
}

function formatModerationLabel(status) {
  if (!status) return 'Pending Moderation';
  return String(status).charAt(0).toUpperCase() + String(status).slice(1);
}

function formatTargetType(type) {
  if (type === 'service_center') return 'Service Centre';
  if (type === 'mechanic') return 'Mechanic';
  if (type === 'shop') return 'Spare Part Shop';
  return 'Provider';
}

function renderStars(rating) {
  const count = Math.max(0, Math.min(5, Number(rating) || 0));
  return '★'.repeat(count) + '☆'.repeat(5 - count);
}

function formatSnapshotVehicleLabel(snap) {
  if (!snap) return 'Historical Vehicle';
  const base = [snap.brand, snap.model, snap.year].filter(Boolean).join(' ');
  return snap.nickname ? `${snap.nickname}${base ? ` (${base})` : ''}` : base || snap.vehicle_type || 'Historical Vehicle';
}

function normalizeLiveBooking(b) {
  return {
    ...b,
    status: b.status_label || b.status || 'Unknown',
    canonical_status: b.status,
    provider_name: b.provider_snapshot?.business_name || 'Service Centre',
    service_name: b.service_snapshot?.name || 'Service',
    vehicle_label: formatSnapshotVehicleLabel(b.vehicle_snapshot),
    estimated_price_lkr: b.estimated_price,
    final_price_lkr: b.final_price,
  };
}

function normalizeLiveRequest(r) {
  const loc = r.location;
  const locSummary = loc
    ? [loc.address, loc.city, loc.district].filter(Boolean).join(', ')
    : 'Location not recorded';
  return {
    ...r,
    status: r.status_label || r.status || 'Unknown',
    canonical_status: r.status,
    mechanic_name: r.mechanic_snapshot?.name || r.mechanic_snapshot?.business_name || 'Unassigned',
    vehicle_label: formatSnapshotVehicleLabel(r.vehicle_snapshot),
    location_summary: locSummary,
    description: r.breakdown_description || '',
    recorded_charge_lkr: r.final_price ?? r.estimated_price ?? null,
  };
}

export default function MyActivitiesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    VALID_TABS.includes(initialTabParam) ? initialTabParam : 'bookings'
  );

  useEffect(() => {
    const param = searchParams.get('tab');
    if (param && VALID_TABS.includes(param) && param !== activeTab) {
      setActiveTab(param);
    }
  }, [searchParams, activeTab]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  const {
    isDemonstrationMode,
    vehicles,
    activeRequests,
    emergencyRequests,
    serviceBookings,
    reviews,
    rescheduleServiceBooking,
    cancelServiceBooking,
    cancelEmergencyRequest,
    submitReview,
    updateReview,
    removeReview,
  } = useVehicleOwner();

  const [liveBookings, setLiveBookings] = useState([]);
  const [liveBookingsCursor, setLiveBookingsCursor] = useState(null);
  const [liveBookingsLoading, setLiveBookingsLoading] = useState(false);
  const [liveBookingsError, setLiveBookingsError] = useState('');
  const [liveBookingsRetry, setLiveBookingsRetry] = useState(0);

  const [liveRequests, setLiveRequests] = useState([]);
  const [liveRequestsCursor, setLiveRequestsCursor] = useState(null);
  const [liveRequestsLoading, setLiveRequestsLoading] = useState(false);
  const [liveRequestsError, setLiveRequestsError] = useState('');
  const [liveRequestsRetry, setLiveRequestsRetry] = useState(0);

  const [liveReviews, setLiveReviews] = useState([]);
  const [liveReviewsLoading, setLiveReviewsLoading] = useState(false);
  const [liveReviewsError, setLiveReviewsError] = useState('');
  const [liveReviewsRetry, setLiveReviewsRetry] = useState(0);

  const effectiveBookings = isDemonstrationMode ? serviceBookings : liveBookings;
  const effectiveRequests = isDemonstrationMode ? emergencyRequests : liveRequests;
  const effectiveReviews = isDemonstrationMode ? reviews : liveReviews;

  const [toast, setToast] = useState('');
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  // --- Shared Modal State ---
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [cancelBookingTarget, setCancelBookingTarget] = useState(null);
  const [cancelBookingReason, setCancelBookingReason] = useState('');

  const [selectedRequest, setSelectedRequest] = useState(null);
  const [cancelRequestTarget, setCancelRequestTarget] = useState(null);
  const [cancelRequestReason, setCancelRequestReason] = useState('');

  const [reviewModal, setReviewModal] = useState({ isOpen: false, mode: 'create', target: null });
  const [removeReviewTarget, setRemoveReviewTarget] = useState(null);
  const [providerModal, setProviderModal] = useState(null);

  // --- Summary Counts (consistent with Dashboard) ---
  const upcomingBookingsCount = useMemo(
    () => effectiveBookings.filter((b) => BOOKING_UPCOMING_STATUSES.includes(b.status) || ['pending', 'confirmed', 'reschedule_pending'].includes(b.canonical_status)).length,
    [effectiveBookings]
  );
  const completedActivitiesCount = useMemo(() => {
    const completedBookings = effectiveBookings.filter((b) => b.status === 'Completed' || b.canonical_status === 'completed').length;
    const completedRequests = effectiveRequests.filter((r) => r.status === 'Completed' || r.canonical_status === 'completed').length;
    return completedBookings + completedRequests;
  }, [effectiveBookings, effectiveRequests]);

  // --- Reviewed Activity Lookup ---
  const reviewedActivityIds = useMemo(() => {
    const set = new Set();
    effectiveReviews.forEach((r) => {
      if (r.activity_id) set.add(r.activity_id);
    });
    return set;
  }, [effectiveReviews]);

  // --- Tab 1: Service Bookings Filters ---
  const [bkCategory, setBkCategory] = useState('all'); // all | upcoming | completed | cancelled
  const [bkSearch, setBkSearch] = useState('');
  const [bkStatus, setBkStatus] = useState('all');
  const [bkVehicle, setBkVehicle] = useState('all');
  const [bkDateFrom, setBkDateFrom] = useState('');
  const [bkDateTo, setBkDateTo] = useState('');
  const [bkSort, setBkSort] = useState('newest');

  const bkDateError =
    bkDateFrom && bkDateTo && bkDateFrom > bkDateTo
      ? 'Start date cannot be later than end date.'
      : '';

  const bookingVehicleOptions = useMemo(() => {
    const map = new Map();
    vehicles.forEach((v) => map.set(v.id, `${v.brand} ${v.model} (${v.year})`));
    serviceBookings.forEach((b) => {
      if (b.vehicle_id && b.vehicle_label && !map.has(b.vehicle_id)) {
        map.set(b.vehicle_id, b.vehicle_label);
      }
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [vehicles, serviceBookings]);

  const filteredBookings = useMemo(() => {
    if (!isDemonstrationMode) return liveBookings;
    const term = bkSearch.trim().toLowerCase();
    const list = serviceBookings.filter((b) => {
      if (bkCategory === 'upcoming' && !BOOKING_UPCOMING_STATUSES.includes(b.status)) return false;
      if (bkCategory === 'completed' && b.status !== 'Completed') return false;
      if (bkCategory === 'cancelled' && !BOOKING_CANCELLED_STATUSES.includes(b.status)) return false;

      if (bkStatus !== 'all' && b.status !== bkStatus) return false;
      if (bkVehicle !== 'all' && b.vehicle_id !== bkVehicle) return false;

      if (!bkDateError) {
        const apptDate = b.preferred_date || b.created_at || '';
        if (bkDateFrom && apptDate && apptDate < bkDateFrom) return false;
        if (bkDateTo && apptDate && apptDate > bkDateTo) return false;
      }

      if (!term) return true;
      return (
        (b.reference_no || b.id || '').toLowerCase().includes(term) ||
        (b.provider_name || '').toLowerCase().includes(term) ||
        (b.service_name || '').toLowerCase().includes(term) ||
        (b.vehicle_label || '').toLowerCase().includes(term)
      );
    });

    return [...list].sort((a, b) => {
      const da = a.created_at || a.preferred_date || '';
      const db = b.created_at || b.preferred_date || '';
      return bkSort === 'oldest' ? da.localeCompare(db) : db.localeCompare(da);
    });
  }, [isDemonstrationMode, liveBookings, serviceBookings, bkCategory, bkSearch, bkStatus, bkVehicle, bkDateFrom, bkDateTo, bkDateError, bkSort]);

  useEffect(() => {
    if (isDemonstrationMode || bkDateError) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLiveBookingsLoading(true);
      setLiveBookingsError('');
      const params = { sort: bkSort, limit: 20 };
      if (bkCategory !== 'all') params.group = bkCategory;
      if (bkStatus !== 'all') params.status = bkStatus.toLowerCase().replace(/\s+/g, '_');
      if (bkVehicle !== 'all') params.vehicle_id = bkVehicle;
      if (bkDateFrom) params.from_date = bkDateFrom;
      if (bkDateTo) params.to_date = bkDateTo;
      if (bkSearch.trim()) params.q = bkSearch.trim();

      vehicleOwnerApi
        .getServiceBookings(params, { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted) return;
          const payload = res.data?.data || res.data || {};
          setLiveBookings(Array.isArray(payload.items) ? payload.items.map(normalizeLiveBooking) : []);
          setLiveBookingsCursor(payload.next_cursor || null);
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
          setLiveBookings([]);
          setLiveBookingsError(err?.response?.data?.message || 'Unable to load service bookings.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLiveBookingsLoading(false);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isDemonstrationMode, bkCategory, bkStatus, bkVehicle, bkDateFrom, bkDateTo, bkDateError, bkSearch, bkSort, liveBookingsRetry]);

  const clearBookingFilters = () => {
    setBkCategory('all');
    setBkSearch('');
    setBkStatus('all');
    setBkVehicle('all');
    setBkDateFrom('');
    setBkDateTo('');
    setBkSort('newest');
  };

  // --- Tab 2: Mechanic Requests Filters ---
  const [rqCategory, setRqCategory] = useState('all'); // all | active | completed | cancelled | rejected
  const [rqSearch, setRqSearch] = useState('');
  const [rqStatus, setRqStatus] = useState('all');
  const [rqVehicle, setRqVehicle] = useState('all');
  const [rqDateFrom, setRqDateFrom] = useState('');
  const [rqDateTo, setRqDateTo] = useState('');
  const [rqSort, setRqSort] = useState('newest');

  const rqDateError =
    rqDateFrom && rqDateTo && rqDateFrom > rqDateTo
      ? 'Start date cannot be later than end date.'
      : '';

  const requestVehicleOptions = useMemo(() => {
    const map = new Map();
    vehicles.forEach((v) => map.set(v.id, `${v.brand} ${v.model} (${v.year})`));
    emergencyRequests.forEach((r) => {
      if (r.vehicle_id && r.vehicle_label && !map.has(r.vehicle_id)) {
        map.set(r.vehicle_id, r.vehicle_label);
      }
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [vehicles, emergencyRequests]);

  const filteredRequests = useMemo(() => {
    if (!isDemonstrationMode) return liveRequests;
    const term = rqSearch.trim().toLowerCase();
    const list = emergencyRequests.filter((r) => {
      if (rqCategory === 'active' && REQUEST_TERMINAL_STATUSES.includes(r.status)) return false;
      if (rqCategory === 'completed' && r.status !== 'Completed') return false;
      if (rqCategory === 'cancelled' && r.status !== 'Cancelled') return false;
      if (rqCategory === 'rejected' && r.status !== 'Rejected') return false;

      if (rqStatus !== 'all' && r.status !== rqStatus) return false;
      if (rqVehicle !== 'all' && r.vehicle_id !== rqVehicle) return false;

      if (!rqDateError) {
        const reqDate = (r.created_at || '').slice(0, 10);
        if (rqDateFrom && reqDate && reqDate < rqDateFrom) return false;
        if (rqDateTo && reqDate && reqDate > rqDateTo) return false;
      }

      if (!term) return true;
      return (
        (r.reference_no || r.id || '').toLowerCase().includes(term) ||
        (r.breakdown_category || '').toLowerCase().includes(term) ||
        (r.description || '').toLowerCase().includes(term) ||
        (r.location_summary || '').toLowerCase().includes(term) ||
        (r.vehicle_label || '').toLowerCase().includes(term) ||
        (r.mechanic_name || '').toLowerCase().includes(term)
      );
    });

    return [...list].sort((a, b) => {
      const da = a.created_at || '';
      const db = b.created_at || '';
      return rqSort === 'oldest' ? da.localeCompare(db) : db.localeCompare(da);
    });
  }, [isDemonstrationMode, liveRequests, emergencyRequests, rqCategory, rqSearch, rqStatus, rqVehicle, rqDateFrom, rqDateTo, rqDateError, rqSort]);

  useEffect(() => {
    if (isDemonstrationMode || rqDateError) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLiveRequestsLoading(true);
      setLiveRequestsError('');
      const params = { sort: rqSort, limit: 20 };
      if (rqCategory !== 'all') params.group = rqCategory;
      if (rqStatus !== 'all') params.status = rqStatus.toLowerCase().replace(/\s+/g, '_');
      if (rqVehicle !== 'all') params.vehicle_id = rqVehicle;
      if (rqDateFrom) params.from_date = rqDateFrom;
      if (rqDateTo) params.to_date = rqDateTo;
      if (rqSearch.trim()) params.q = rqSearch.trim();

      vehicleOwnerApi
        .getMechanicRequests(params, { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted) return;
          const payload = res.data?.data || res.data || {};
          setLiveRequests(Array.isArray(payload.items) ? payload.items.map(normalizeLiveRequest) : []);
          setLiveRequestsCursor(payload.next_cursor || null);
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
          setLiveRequests([]);
          setLiveRequestsError(err?.response?.data?.message || 'Unable to load mechanic requests.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLiveRequestsLoading(false);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isDemonstrationMode, rqCategory, rqStatus, rqVehicle, rqDateFrom, rqDateTo, rqDateError, rqSearch, rqSort, liveRequestsRetry]);

  const clearRequestFilters = () => {
    setRqCategory('all');
    setRqSearch('');
    setRqStatus('all');
    setRqVehicle('all');
    setRqDateFrom('');
    setRqDateTo('');
    setRqSort('newest');
  };

  // --- Tab 3: My Reviews Filters & Eligible Activities ---
  const [rvSearch, setRvSearch] = useState('');
  const [rvTargetType, setRvTargetType] = useState('all');
  const [rvRating, setRvRating] = useState('all');
  const [rvModeration, setRvModeration] = useState('all');
  const [rvSort, setRvSort] = useState('newest');

  const eligibleActivities = useMemo(() => {
    const items = [];
    effectiveBookings.forEach((b) => {
      const isEligible = isDemonstrationMode
        ? b.status === 'Completed' && !hasReviewForActivity(effectiveReviews, 'service_booking', b.id)
        : Boolean(b.review_eligibility?.eligible) && !hasReviewForActivity(effectiveReviews, 'service_booking', b.id);
      if (isEligible) {
        items.push({
          activity_id: b.id,
          activity_type: 'service_booking',
          activity_reference: b.reference_no || b.id,
          provider_id: b.provider_id,
          provider_name: b.provider_name,
          target_type: 'service_center',
          subtitle: `${b.service_name} • ${b.vehicle_label || b.vehicle_name || 'Vehicle'} • ${b.preferred_date || b.scheduled_date || ''}`,
        });
      }
    });
    effectiveRequests.forEach((r) => {
      const mechId = r.mechanic_id || r.mechanic?.id;
      const mechName = r.mechanic_name || r.mechanic?.name || 'Assigned Mechanic';
      const isEligible = isDemonstrationMode
        ? r.status === 'Completed' && mechId && !hasReviewForActivity(effectiveReviews, 'mechanic_request', r.id) && !hasReviewForActivity(effectiveReviews, 'assistance', r.id)
        : Boolean(r.review_eligibility?.eligible) && mechId && !hasReviewForActivity(effectiveReviews, 'mechanic_request', r.id);
      if (isEligible) {
        items.push({
          activity_id: r.id,
          activity_type: 'mechanic_request',
          activity_reference: r.reference_no || r.id,
          provider_id: mechId,
          provider_name: mechName,
          target_type: 'mechanic',
          subtitle: `${r.breakdown_category} • ${r.vehicle_label || r.vehicle_name || 'Vehicle'} • ${(r.created_at || '').slice(0, 10)}`,
        });
      }
    });
    return items;
  }, [isDemonstrationMode, effectiveBookings, effectiveRequests, effectiveReviews]);

  const filteredReviews = useMemo(() => {
    if (!isDemonstrationMode) return liveReviews;
    const term = rvSearch.trim().toLowerCase();
    const list = reviews.filter((r) => {
      if (rvTargetType !== 'all' && r.target_type !== rvTargetType) return false;
      if (rvRating !== 'all' && Number(r.rating) !== Number(rvRating)) return false;
      if (rvModeration !== 'all' && r.status !== rvModeration) return false;
      if (!term) return true;
      return (
        (r.provider_name || '').toLowerCase().includes(term) ||
        (r.title || '').toLowerCase().includes(term) ||
        (r.comment || '').toLowerCase().includes(term) ||
        (r.activity_reference || '').toLowerCase().includes(term)
      );
    });

    return [...list].sort((a, b) => {
      const da = a.created_at || '';
      const db = b.created_at || '';
      return rvSort === 'oldest' ? da.localeCompare(db) : db.localeCompare(da);
    });
  }, [isDemonstrationMode, liveReviews, reviews, rvSearch, rvTargetType, rvRating, rvModeration, rvSort]);

  useEffect(() => {
    if (isDemonstrationMode) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLiveReviewsLoading(true);
      setLiveReviewsError('');
      const params = {};
      if (rvTargetType !== 'all') params.target_type = rvTargetType;
      if (rvModeration !== 'all') params.status = rvModeration;
      if (rvSearch.trim()) params.q = rvSearch.trim();

      vehicleOwnerApi
        .getReviews(params, { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted) return;
          const payload = res.data?.data || res.data || {};
          const items = Array.isArray(payload.items) ? payload.items : [];
          setLiveReviews(items.map((r) => ({
            ...r,
            provider_name: r.target_name || 'Provider',
            activity_reference: r.activity_id,
          })));
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
          setLiveReviews([]);
          setLiveReviewsError(err?.response?.data?.message || 'Unable to load your reviews.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLiveReviewsLoading(false);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isDemonstrationMode, rvTargetType, rvModeration, rvSearch, liveReviewsRetry]);

  const clearReviewFilters = () => {
    setRvSearch('');
    setRvTargetType('all');
    setRvRating('all');
    setRvModeration('all');
    setRvSort('newest');
  };

  // --- Action Handlers ---
  const openServiceCentreDetails = (providerId) => {
    const found = DEMO_SERVICE_CENTRES.find((p) => p.id === providerId);
    if (found) {
      setProviderModal(found);
    } else {
      navigate('/vehicle-owner/service-providers?tab=centres');
    }
  };

  const openMechanicDetails = (mechanicId) => {
    const found = DEMO_MECHANICS.find((m) => m.id === mechanicId);
    if (found) {
      setProviderModal(found);
    } else {
      navigate('/vehicle-owner/service-providers?tab=mechanics');
    }
  };

  const openWriteReviewForBooking = (booking) => {
    setReviewModal({
      isOpen: true,
      mode: 'create',
      target: {
        activity_id: booking.id,
        activity_type: 'service_booking',
        activity_reference: booking.reference_no || booking.id,
        provider_id: booking.provider_id,
        provider_name: booking.provider_name,
        target_type: 'service_center',
      },
    });
  };

  const openWriteReviewForRequest = (req) => {
    setReviewModal({
      isOpen: true,
      mode: 'create',
      target: {
        activity_id: req.id,
        activity_type: 'mechanic_request',
        activity_reference: req.reference_no || req.id,
        provider_id: req.mechanic_id || 'mech-unknown',
        provider_name: req.mechanic_name || 'Assigned Mechanic',
        target_type: 'mechanic',
      },
    });
  };

  const handleRescheduleSubmit = (payload) => {
    if (!isDemonstrationMode) {
      showToast('Live booking rescheduling will be integrated in Phase 17.');
      setRescheduleTarget(null);
      return { error: 'Booking rescheduling is pending Phase 17.' };
    }
    if (!rescheduleTarget) return { error: 'No booking selected.' };
    const result = rescheduleServiceBooking(rescheduleTarget.id, payload);
    if (result?.success) {
      showToast(
        `Reschedule request recorded for ${rescheduleTarget.reference_no || rescheduleTarget.id} (demonstration mode).`
      );
      setRescheduleTarget(null);
      setSelectedBooking(null);
    }
    return result;
  };

  const handleConfirmCancelBooking = () => {
    if (!isDemonstrationMode) {
      showToast('Live booking cancellation will be integrated in Phase 17.');
      setCancelBookingTarget(null);
      setCancelBookingReason('');
      return;
    }
    if (!cancelBookingTarget) return;
    const result = cancelServiceBooking(cancelBookingTarget.id, cancelBookingReason);
    if (result?.success) {
      showToast(
        `Booking ${cancelBookingTarget.reference_no || cancelBookingTarget.id} cancelled in demonstration mode.`
      );
      setCancelBookingTarget(null);
      setCancelBookingReason('');
      setSelectedBooking(null);
    }
  };

  const handleConfirmCancelRequest = () => {
    if (!isDemonstrationMode) {
      showToast('Live mechanic request cancellation will be integrated in Phase 17.');
      setCancelRequestTarget(null);
      setCancelRequestReason('');
      return;
    }
    if (!cancelRequestTarget) return;
    cancelEmergencyRequest(cancelRequestTarget.id, cancelRequestReason);
    showToast(
      `Mechanic request ${cancelRequestTarget.reference_no || cancelRequestTarget.id} cancelled in demonstration mode.`
    );
    setCancelRequestTarget(null);
    setCancelRequestReason('');
    setSelectedRequest(null);
  };

  const handleReviewSubmit = async (payload) => {
    if (!isDemonstrationMode) {
      if (reviewModal.mode === 'edit' && reviewModal.target) {
        const res = await vehicleOwnerApi.updateReview(reviewModal.target.id, payload);
        showToast('Review updated and submitted for moderation.');
        setLiveReviewsRetry((t) => t + 1);
        return { success: true, review: res.data?.review };
      }
      const createPayload = {
        activity_type: reviewModal.target?.activity_type,
        activity_id: reviewModal.target?.activity_id,
        rating: payload.rating,
        title: payload.title,
        comment: payload.comment,
      };
      const res = await vehicleOwnerApi.createReview(createPayload);
      showToast('Review submitted (pending moderation).');
      setLiveReviewsRetry((t) => t + 1);
      setLiveBookingsRetry((t) => t + 1);
      setLiveRequestsRetry((t) => t + 1);
      return { success: true, review: res.data?.review };
    }
    if (reviewModal.mode === 'edit' && reviewModal.target) {
      updateReview(reviewModal.target.id, payload);
      showToast('Review updated in demonstration mode.');
      setReviewModal({ isOpen: false, mode: 'create', target: null });
      return { success: true };
    }
    const result = submitReview(payload);
    if (result?.review) {
      showToast('Review submitted (pending moderation) in demonstration mode.');
      setReviewModal({ isOpen: false, mode: 'create', target: null });
    }
    return result;
  };

  const handleConfirmRemoveReview = async () => {
    if (!removeReviewTarget) return;
    if (!isDemonstrationMode) {
      try {
        await vehicleOwnerApi.removeReview(removeReviewTarget.id);
        showToast('Review removed.');
        setRemoveReviewTarget(null);
        setLiveReviewsRetry((t) => t + 1);
        setLiveBookingsRetry((t) => t + 1);
        setLiveRequestsRetry((t) => t + 1);
      } catch (err) {
        showToast(err?.response?.data?.message || 'Unable to remove review.');
      }
      return;
    }
    removeReview(removeReviewTarget.id);
    showToast('Review removed from demonstration session.');
    setRemoveReviewTarget(null);
  };

  return (
    <div className="vo-page">
      {isDemonstrationMode && (
        <div className="vo-demo-banner" role="note">
          <span>
            <strong>My Activities Preview (Phase 05.4):</strong> Bookings, mechanic requests, and
            reviews shown here use isolated frontend demonstration state. Real persistence and
            provider workflows will be integrated in Phases 06 and 17.
          </span>
          <span className="vo-badge vo-badge--blue">Demonstration State</span>
        </div>
      )}

      {toast && (
        <div
          style={{
            background: '#0f172a',
            color: '#ffffff',
            padding: '10px 16px',
            borderRadius: '10px',
            fontSize: '0.86rem',
            fontWeight: 600,
          }}
          role="status"
        >
          {toast}
        </div>
      )}

      <div className="vo-page-header">
        <div>
          <h2 className="vo-page-heading">My Activities</h2>
          <p className="vo-page-desc">
            Track your service bookings, emergency mechanic requests, and provider reviews in one place.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link to="/vehicle-owner/service-providers" className="vo-btn vo-btn--secondary">
            Find Service Providers
          </Link>
          <Link to="/vehicle-owner/emergency-assistance" className="vo-btn vo-btn--danger">
            Emergency Assistance
          </Link>
        </div>
      </div>

      {/* 5. Activity Summary Cards */}
      <section className="vo-kpi-grid" aria-label="Activity summaries">
        <button
          type="button"
          className="vo-kpi-card"
          style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff', textAlign: 'left', cursor: 'pointer' }}
          onClick={() => switchTab('bookings')}
        >
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{upcomingBookingsCount}</div>
            <div className="vo-kpi-label">Upcoming Service Bookings</div>
          </div>
        </button>

        <button
          type="button"
          className="vo-kpi-card"
          style={{ '--kpi-accent': '#d97706', '--kpi-bg': '#fffbeb', textAlign: 'left', cursor: 'pointer' }}
          onClick={() => switchTab('requests')}
        >
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{activeRequests.length}</div>
            <div className="vo-kpi-label">Active Mechanic Requests</div>
          </div>
        </button>

        <button
          type="button"
          className="vo-kpi-card"
          style={{ '--kpi-accent': '#16a34a', '--kpi-bg': '#f0fdf4', textAlign: 'left', cursor: 'pointer' }}
          onClick={() => switchTab('reviews')}
        >
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{completedActivitiesCount}</div>
            <div className="vo-kpi-label">Completed Services &amp; Assistance</div>
          </div>
        </button>

        <button
          type="button"
          className="vo-kpi-card"
          style={{ '--kpi-accent': '#7c3aed', '--kpi-bg': '#f5f3ff', textAlign: 'left', cursor: 'pointer' }}
          onClick={() => switchTab('reviews')}
        >
          <span className="vo-kpi-bar" />
          <span className="vo-kpi-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </span>
          <div>
            <div className="vo-kpi-value">{reviews.length}</div>
            <div className="vo-kpi-label">My Reviews</div>
          </div>
        </button>
      </section>

      {/* Tabs */}
      <div className="vo-tabs" role="tablist" aria-label="My Activities Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bookings'}
          className={`vo-tab-btn ${activeTab === 'bookings' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('bookings')}
        >
          Service Bookings ({serviceBookings.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'requests'}
          className={`vo-tab-btn ${activeTab === 'requests' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('requests')}
        >
          Mechanic Requests ({effectiveRequests.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reviews'}
          className={`vo-tab-btn ${activeTab === 'reviews' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('reviews')}
        >
          My Reviews ({effectiveReviews.length})
        </button>
      </div>

      {/* ================= TAB 1: SERVICE BOOKINGS ================= */}
      {activeTab === 'bookings' && (
        <div className="vo-page" style={{ gap: '16px', margin: 0, maxWidth: 'none' }}>
          <div className="vo-card vo-card--padded">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              {[
                { key: 'all', label: 'All Bookings' },
                { key: 'upcoming', label: 'Upcoming' },
                { key: 'completed', label: 'Completed' },
                { key: 'cancelled', label: 'Cancelled' },
              ].map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  className={
                    bkCategory === cat.key ? 'vo-btn vo-btn--primary vo-btn--sm' : 'vo-btn vo-btn--secondary vo-btn--sm'
                  }
                  onClick={() => setBkCategory(cat.key)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="vo-form-grid" style={{ gap: '10px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="bk-search">Search Bookings</label>
                <input
                  id="bk-search"
                  className="vo-input"
                  placeholder="Reference, service centre, vehicle, or service..."
                  value={bkSearch}
                  onChange={(e) => setBkSearch(e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="bk-status">Status</label>
                <select
                  id="bk-status"
                  className="vo-select"
                  value={bkStatus}
                  onChange={(e) => setBkStatus(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  {BOOKING_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="bk-vehicle">Vehicle</label>
                <select
                  id="bk-vehicle"
                  className="vo-select"
                  value={bkVehicle}
                  onChange={(e) => setBkVehicle(e.target.value)}
                >
                  <option value="all">All Vehicles</option>
                  {bookingVehicleOptions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="bk-sort">Sort By</label>
                <select
                  id="bk-sort"
                  className="vo-select"
                  value={bkSort}
                  onChange={(e) => setBkSort(e.target.value)}
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="bk-date-from">Appointment From</label>
                <input
                  id="bk-date-from"
                  type="date"
                  className="vo-input"
                  value={bkDateFrom}
                  onChange={(e) => setBkDateFrom(e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="bk-date-to">Appointment To</label>
                <input
                  id="bk-date-to"
                  type="date"
                  className="vo-input"
                  value={bkDateTo}
                  onChange={(e) => setBkDateTo(e.target.value)}
                />
              </div>
            </div>

            {bkDateError && <span className="vo-error-text" style={{ marginTop: '8px', display: 'block' }}>{bkDateError}</span>}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.84rem', color: '#64748b' }}>
                Showing <strong>{filteredBookings.length}</strong> of {serviceBookings.length} booking(s)
              </span>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearBookingFilters}>
                Clear Filters
              </button>
            </div>
          </div>

          {!isDemonstrationMode && liveBookingsError && (
            <div className="vo-empty" role="alert">
              <p style={{ margin: '0 0 10px', color: '#b91c1c' }}>{liveBookingsError}</p>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={() => setLiveBookingsRetry((t) => t + 1)}>
                Retry
              </button>
            </div>
          )}

          {!isDemonstrationMode && liveBookingsLoading ? (
            <div className="vo-empty">Loading service bookings from Firestore...</div>
          ) : effectiveBookings.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: '0 0 10px' }}>
                {isDemonstrationMode
                  ? 'You have no service bookings in this session yet.'
                  : 'You have no recorded service bookings yet. Live booking creation will be integrated in Phase 17.'}
              </p>
              <Link to="/vehicle-owner/service-providers" className="vo-btn vo-btn--primary vo-btn--sm">
                Browse Service Centres
              </Link>
            </div>
          ) : filteredBookings.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: '0 0 10px' }}>No bookings match your current search or filters.</p>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearBookingFilters}>
                Clear Filters
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {filteredBookings.map((b) => {
                const isTerminal = BOOKING_TERMINAL_STATUSES.includes(b.status);
                const canModify = !isTerminal && b.status !== 'In Progress';
                const hasReview = hasReviewForActivity(reviews, 'service_booking', b.id);
                const canReview = b.status === 'Completed' && !hasReview;

                return (
                  <article key={b.id} className="vo-card vo-card--padded">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '1rem', color: '#0f172a' }}>{b.provider_name}</strong>
                          <span className={getBookingBadgeClass(b.status)}>{b.status}</span>
                          {b.is_preferred_only && (
                            <span className="vo-badge vo-badge--amber">Preferred Appointment (Unconfirmed)</span>
                          )}
                          {b.is_demo && <span className="vo-badge vo-badge--slate">Demo Record</span>}
                        </div>
                        <div style={{ fontSize: '0.84rem', color: '#64748b', marginTop: '4px' }}>
                          Ref: <strong>{b.reference_no || b.id}</strong> &bull; Created: {b.created_at}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                          {(b.estimated_price_lkr ?? b.estimated_price)
                            ? `LKR ${Number(b.estimated_price_lkr ?? b.estimated_price).toLocaleString()}`
                            : 'Estimate pending'}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Estimated Service Charge</div>
                      </div>
                    </div>

                    <div className="vo-vehicle-specs" style={{ marginTop: '12px' }}>
                      <div>
                        <span className="vo-spec-label">Service</span>
                        <span className="vo-spec-value">{b.service_name || 'Not specified'}</span>
                      </div>
                      <div>
                        <span className="vo-spec-label">Vehicle</span>
                        <span className="vo-spec-value">{b.vehicle_label || b.vehicle_name || 'Not specified'}</span>
                      </div>
                      <div>
                        <span className="vo-spec-label">
                          {b.is_preferred_only ? 'Preferred Date & Time' : 'Appointment Date & Time'}
                        </span>
                        <span className="vo-spec-value">
                          {b.preferred_date || b.scheduled_date || 'Date pending'} at {b.preferred_time || 'Time pending'}
                        </span>
                      </div>
                    </div>

                    {b.reschedule_request && (
                      <div
                        style={{
                          marginTop: '10px',
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          borderRadius: '8px',
                          padding: '8px 12px',
                          fontSize: '0.82rem',
                          color: '#92400e',
                        }}
                      >
                        Reschedule Requested: <strong>{b.reschedule_request.requested_date}</strong> at{' '}
                        <strong>{b.reschedule_request.requested_time}</strong> (Pending provider review)
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
                      <button
                        type="button"
                        className="vo-btn vo-btn--primary vo-btn--sm"
                        onClick={() => setSelectedBooking(b)}
                      >
                        View Details
                      </button>
                      {canModify && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--secondary vo-btn--sm"
                          onClick={() => setRescheduleTarget(b)}
                        >
                          Request Rescheduling
                        </button>
                      )}
                      {canModify && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--danger vo-btn--sm"
                          onClick={() => {
                            setCancelBookingTarget(b);
                            setCancelBookingReason('');
                          }}
                        >
                          Cancel Booking
                        </button>
                      )}
                      {canReview && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--secondary vo-btn--sm"
                          onClick={() => openWriteReviewForBooking(b)}
                        >
                          Write Review
                        </button>
                      )}
                      {hasReview && (
                        <span className="vo-badge vo-badge--green" style={{ alignSelf: 'center' }}>
                          Reviewed
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2: MECHANIC REQUESTS ================= */}
      {activeTab === 'requests' && (
        <div className="vo-page" style={{ gap: '16px', margin: 0, maxWidth: 'none' }}>
          <div className="vo-card vo-card--padded">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              {[
                { key: 'all', label: 'All Requests' },
                { key: 'active', label: 'Active' },
                { key: 'completed', label: 'Completed' },
                { key: 'cancelled', label: 'Cancelled' },
                { key: 'rejected', label: 'Rejected' },
              ].map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  className={
                    rqCategory === cat.key ? 'vo-btn vo-btn--primary vo-btn--sm' : 'vo-btn vo-btn--secondary vo-btn--sm'
                  }
                  onClick={() => setRqCategory(cat.key)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="vo-form-grid" style={{ gap: '10px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="rq-search">Search Requests</label>
                <input
                  id="rq-search"
                  className="vo-input"
                  placeholder="Reference, category, location, vehicle, or mechanic..."
                  value={rqSearch}
                  onChange={(e) => setRqSearch(e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rq-status">Status</label>
                <select
                  id="rq-status"
                  className="vo-select"
                  value={rqStatus}
                  onChange={(e) => setRqStatus(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  {['Submitted', 'Mechanic Assigned', 'En Route', 'In Progress', 'Completed', 'Cancelled', 'Rejected'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rq-vehicle">Vehicle</label>
                <select
                  id="rq-vehicle"
                  className="vo-select"
                  value={rqVehicle}
                  onChange={(e) => setRqVehicle(e.target.value)}
                >
                  <option value="all">All Vehicles</option>
                  {requestVehicleOptions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rq-sort">Sort By</label>
                <select
                  id="rq-sort"
                  className="vo-select"
                  value={rqSort}
                  onChange={(e) => setRqSort(e.target.value)}
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rq-date-from">Created From</label>
                <input
                  id="rq-date-from"
                  type="date"
                  className="vo-input"
                  value={rqDateFrom}
                  onChange={(e) => setRqDateFrom(e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rq-date-to">Created To</label>
                <input
                  id="rq-date-to"
                  type="date"
                  className="vo-input"
                  value={rqDateTo}
                  onChange={(e) => setRqDateTo(e.target.value)}
                />
              </div>
            </div>

            {rqDateError && <span className="vo-error-text" style={{ marginTop: '8px', display: 'block' }}>{rqDateError}</span>}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.84rem', color: '#64748b' }}>
                Showing <strong>{filteredRequests.length}</strong> of {emergencyRequests.length} request(s)
              </span>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearRequestFilters}>
                Clear Filters
              </button>
            </div>
          </div>

          {!isDemonstrationMode && liveRequestsError && (
            <div className="vo-empty" role="alert">
              <p style={{ margin: '0 0 10px', color: '#b91c1c' }}>{liveRequestsError}</p>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={() => setLiveRequestsRetry((t) => t + 1)}>
                Retry
              </button>
            </div>
          )}

          {!isDemonstrationMode && liveRequestsLoading ? (
            <div className="vo-empty">Loading mechanic assistance history from Firestore...</div>
          ) : effectiveRequests.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: '0 0 10px' }}>
                {isDemonstrationMode
                  ? 'No emergency mechanic requests recorded in this session.'
                  : 'No mechanic assistance requests recorded yet. Emergency dispatch will be integrated in Phase 17.'}
              </p>
              <Link to="/vehicle-owner/emergency-assistance" className="vo-btn vo-btn--danger vo-btn--sm">
                Request Emergency Assistance
              </Link>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: '0 0 10px' }}>No mechanic requests match your current search or filters.</p>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearRequestFilters}>
                Clear Filters
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {filteredRequests.map((r) => {
                const isActive = isEmergencyRequestCancellable(r.status);
                const hasReview = hasReviewForActivity(reviews, 'mechanic_request', r.id);
                const canReview = r.status === 'Completed' && Boolean(r.mechanic_id) && !hasReview;

                return (
                  <article key={r.id} className="vo-card vo-card--padded">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '1rem', color: '#0f172a' }}>{r.breakdown_category}</strong>
                          <span className={getRequestBadgeClass(r.status)}>{r.status}</span>
                          {r.is_demo && <span className="vo-badge vo-badge--slate">Demo Record</span>}
                        </div>
                        <div style={{ fontSize: '0.84rem', color: '#64748b', marginTop: '4px' }}>
                          Ref: <strong>{r.reference_no || r.id}</strong> &bull; Created: {(r.created_at || '').slice(0, 10)}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                          {r.recorded_charge_lkr
                            ? `LKR ${Number(r.recorded_charge_lkr).toLocaleString()}`
                            : 'Charges not recorded'}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Service Charge</div>
                      </div>
                    </div>

                    <p style={{ margin: '10px 0 0', fontSize: '0.88rem', color: '#334155' }}>
                      {r.description}
                    </p>

                    <div className="vo-vehicle-specs" style={{ marginTop: '12px' }}>
                      <div>
                        <span className="vo-spec-label">Vehicle</span>
                        <span className="vo-spec-value">{r.vehicle_label || r.vehicle_name || 'Not specified'}</span>
                      </div>
                      <div>
                        <span className="vo-spec-label">Breakdown Area</span>
                        <span className="vo-spec-value">{r.location_summary || r.location?.address || 'Not specified'}</span>
                      </div>
                      <div>
                        <span className="vo-spec-label">Mechanic</span>
                        <span className="vo-spec-value">{r.mechanic_name || r.mechanic?.name || 'Awaiting assignment'}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
                      <button
                        type="button"
                        className="vo-btn vo-btn--primary vo-btn--sm"
                        onClick={() => setSelectedRequest(r)}
                      >
                        View Details
                      </button>
                      {isActive && (
                        <Link
                          to={`/vehicle-owner/emergency-assistance?tab=tracking&requestId=${encodeURIComponent(r.id)}`}
                          className="vo-btn vo-btn--secondary vo-btn--sm"
                        >
                          View Live Tracking
                        </Link>
                      )}
                      {isActive && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--danger vo-btn--sm"
                          onClick={() => {
                            setCancelRequestTarget(r);
                            setCancelRequestReason('');
                          }}
                        >
                          Cancel Request
                        </button>
                      )}
                      {canReview && (
                        <button
                          type="button"
                          className="vo-btn vo-btn--secondary vo-btn--sm"
                          onClick={() => openWriteReviewForRequest(r)}
                        >
                          Write Review
                        </button>
                      )}
                      {hasReview && (
                        <span className="vo-badge vo-badge--green" style={{ alignSelf: 'center' }}>
                          Reviewed
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3: MY REVIEWS ================= */}
      {activeTab === 'reviews' && (
        <div className="vo-page" style={{ gap: '16px', margin: 0, maxWidth: 'none' }}>
          {/* Eligible Completed Activities */}
          <div className="vo-card vo-card--padded">
            <h3 style={{ margin: '0 0 6px', fontSize: '1rem', color: '#0f172a' }}>
              Eligible Completed Activities ({eligibleActivities.length})
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: '#64748b' }}>
              Completed service bookings and mechanic assistance requests that have not been reviewed yet.
            </p>
            {eligibleActivities.length === 0 ? (
              <div style={{ fontSize: '0.86rem', color: '#64748b' }}>
                All completed activities in this session have already been reviewed, or no completed activities exist yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {eligibleActivities.map((item) => (
                  <div
                    key={item.activity_id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      flexWrap: 'wrap',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>{item.provider_name}</strong>
                        <span className="vo-badge vo-badge--blue">{formatTargetType(item.target_type)}</span>
                        <span className="vo-badge vo-badge--slate">{item.activity_reference}</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '4px' }}>
                        {item.subtitle}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="vo-btn vo-btn--primary vo-btn--sm"
                      onClick={() =>
                        setReviewModal({
                          isOpen: true,
                          mode: 'create',
                          target: item,
                        })
                      }
                    >
                      Write Review
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Review Filters */}
          <div className="vo-card vo-card--padded">
            <div className="vo-form-grid" style={{ gap: '10px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="rv-search">Search Reviews</label>
                <input
                  id="rv-search"
                  className="vo-input"
                  placeholder="Provider name, title, comment, or reference..."
                  value={rvSearch}
                  onChange={(e) => setRvSearch(e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rv-type">Provider Category</label>
                <select
                  id="rv-type"
                  className="vo-select"
                  value={rvTargetType}
                  onChange={(e) => setRvTargetType(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  <option value="service_center">Service Centres</option>
                  <option value="mechanic">Mechanics</option>
                  <option value="shop">Spare Part Shops</option>
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rv-rating">Star Rating</label>
                <select
                  id="rv-rating"
                  className="vo-select"
                  value={rvRating}
                  onChange={(e) => setRvRating(e.target.value)}
                >
                  <option value="all">All Ratings</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} Star{n > 1 ? 's' : ''}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rv-status">Moderation Status</label>
                <select
                  id="rv-status"
                  className="vo-select"
                  value={rvModeration}
                  onChange={(e) => setRvModeration(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  {REVIEW_MODERATION_STATUSES.map((s) => (
                    <option key={s} value={s}>{formatModerationLabel(s)}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="rv-sort">Sort By</label>
                <select
                  id="rv-sort"
                  className="vo-select"
                  value={rvSort}
                  onChange={(e) => setRvSort(e.target.value)}
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.84rem', color: '#64748b' }}>
                Showing <strong>{filteredReviews.length}</strong> of {effectiveReviews.length} review(s)
              </span>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearReviewFilters}>
                Clear Filters
              </button>
            </div>
          </div>

          {!isDemonstrationMode && liveReviewsError && (
            <div className="vo-empty" role="alert">
              <p style={{ margin: '0 0 10px', color: '#b91c1c' }}>{liveReviewsError}</p>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={() => setLiveReviewsRetry((t) => t + 1)}>
                Retry
              </button>
            </div>
          )}

          {!isDemonstrationMode && liveReviewsLoading ? (
            <div className="vo-empty">Loading your reviews from Firestore...</div>
          ) : effectiveReviews.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: 0 }}>
                {isDemonstrationMode
                  ? 'You have not submitted any reviews in this session yet.'
                  : 'You have not submitted any reviews yet.'}
              </p>
            </div>
          ) : filteredReviews.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: '0 0 10px' }}>No reviews match your current search or filters.</p>
              <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={clearReviewFilters}>
                Clear Filters
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {filteredReviews.map((rv) => (
                <article key={rv.id} className="vo-card vo-card--padded">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1rem', color: '#0f172a' }}>{rv.provider_name}</strong>
                        <span className="vo-badge vo-badge--blue">{formatTargetType(rv.target_type)}</span>
                        <span className={getReviewBadgeClass(rv.status)}>{formatModerationLabel(rv.status)}</span>
                        {rv.is_demo && <span className="vo-badge vo-badge--slate">Demo Record</span>}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '4px' }}>
                        Activity Ref: <strong>{rv.activity_reference}</strong> &bull; Created: {rv.created_at}
                        {rv.updated_at && rv.updated_at !== rv.created_at ? ` • Edited: ${rv.updated_at}` : ''}
                      </div>
                    </div>

                    <div style={{ color: '#d97706', fontSize: '1.05rem', fontWeight: 700 }} aria-label={`${rv.rating} out of 5 stars`}>
                      {renderStars(rv.rating)} <span style={{ fontSize: '0.84rem', color: '#475569' }}>({rv.rating}/5)</span>
                    </div>
                  </div>

                  <h4 style={{ margin: '10px 0 4px', fontSize: '0.96rem', color: '#0f172a' }}>{rv.title}</h4>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155', lineHeight: 1.5 }}>{rv.comment}</p>

                  {rv.provider_reply && (
                    <div
                      style={{
                        marginTop: '12px',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: '#f8fafc',
                        borderLeft: '3px solid #2563eb',
                      }}
                    >
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e40af', marginBottom: '4px' }}>
                        Provider Reply (Read-only
                        {(rv.provider_reply?.replied_at || rv.provider_reply_at)
                          ? ` • ${rv.provider_reply?.replied_at || rv.provider_reply_at}`
                          : ''}
                        )
                      </div>
                      <div style={{ fontSize: '0.85rem', color: '#334155' }}>
                        {typeof rv.provider_reply === 'string'
                          ? rv.provider_reply
                          : rv.provider_reply?.text || ''}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vo-btn vo-btn--secondary vo-btn--sm"
                      onClick={() => setReviewModal({ isOpen: true, mode: 'edit', target: rv })}
                    >
                      Edit Review
                    </button>
                    <button
                      type="button"
                      className="vo-btn vo-btn--danger vo-btn--sm"
                      onClick={() => setRemoveReviewTarget(rv)}
                    >
                      Remove Review
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= MODALS ================= */}
      <BookingDetailsModal
        booking={selectedBooking}
        hasReview={selectedBooking ? hasReviewForActivity(reviews, 'service_booking', selectedBooking.id) : false}
        onClose={() => setSelectedBooking(null)}
        onViewServiceCentre={openServiceCentreDetails}
        onReschedule={(b) => setRescheduleTarget(b)}
        onCancel={(b) => {
          setCancelBookingTarget(b);
          setCancelBookingReason('');
        }}
        onWriteReview={openWriteReviewForBooking}
      />

      <RescheduleBookingModal
        booking={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onSubmit={handleRescheduleSubmit}
      />

      {/* Cancel Booking Confirmation Modal */}
      {cancelBookingTarget && (
        <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cancel-bk-title">
          <div className="vo-modal" style={{ maxWidth: '480px' }}>
            <div className="vo-modal-head">
              <h2 id="cancel-bk-title" className="vo-modal-title">Cancel Service Booking</h2>
              <button
                type="button"
                className="vo-modal-close"
                onClick={() => setCancelBookingTarget(null)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155' }}>
                Are you sure you want to cancel booking{' '}
                <strong>{cancelBookingTarget.reference_no || cancelBookingTarget.id}</strong> at{' '}
                <strong>{cancelBookingTarget.provider_name}</strong> ({cancelBookingTarget.preferred_date} at{' '}
                {cancelBookingTarget.preferred_time})?
              </p>
              <div className="vo-field">
                <label className="vo-label" htmlFor="cancel-bk-reason">Cancellation Reason (Optional)</label>
                <textarea
                  id="cancel-bk-reason"
                  className="vo-textarea"
                  rows={3}
                  placeholder="Share why you are cancelling this appointment..."
                  value={cancelBookingReason}
                  onChange={(e) => setCancelBookingReason(e.target.value)}
                />
              </div>
              <div className="vo-modal-foot" style={{ padding: 0, borderTop: 'none' }}>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary"
                  onClick={() => setCancelBookingTarget(null)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="vo-btn vo-btn--danger"
                  onClick={handleConfirmCancelBooking}
                >
                  Confirm Cancellation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mechanic Request Details Modal */}
      {selectedRequest && (
        <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rq-details-title">
          <div className="vo-modal" style={{ maxWidth: '640px' }}>
            <div className="vo-modal-head">
              <div>
                <h2 id="rq-details-title" className="vo-modal-title">
                  Mechanic Request — {selectedRequest.reference_no || selectedRequest.id}
                </h2>
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Created: {selectedRequest.created_at}
                </span>
              </div>
              <button
                type="button"
                className="vo-modal-close"
                onClick={() => setSelectedRequest(null)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <span className={getRequestBadgeClass(selectedRequest.status)}>{selectedRequest.status}</span>
                {selectedRequest.is_demo && <span className="vo-badge vo-badge--slate">Demonstration Record</span>}
              </div>

              <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                <div>
                  <span className="vo-spec-label">Vehicle</span>
                  <span className="vo-spec-value">{selectedRequest.vehicle_label}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Breakdown Category</span>
                  <span className="vo-spec-value">{selectedRequest.breakdown_category}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Breakdown Area</span>
                  <span className="vo-spec-value">{selectedRequest.location_summary || 'Not specified'}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Assigned Mechanic</span>
                  <span className="vo-spec-value">{selectedRequest.mechanic_name || 'Awaiting assignment'}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Recorded / Estimated Charge</span>
                  <span className="vo-spec-value">
                    {selectedRequest.recorded_charge_lkr
                      ? `LKR ${Number(selectedRequest.recorded_charge_lkr).toLocaleString()}`
                      : 'Not recorded'}
                  </span>
                </div>
                {selectedRequest.completed_at && (
                  <div>
                    <span className="vo-spec-label">Completed At</span>
                    <span className="vo-spec-value">{selectedRequest.completed_at}</span>
                  </div>
                )}
              </div>

              <div>
                <span className="vo-spec-label" style={{ display: 'block', marginBottom: '4px' }}>
                  Breakdown Description
                </span>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155', lineHeight: 1.5 }}>
                  {selectedRequest.description}
                </p>
              </div>

              {/* Status Progress Timeline */}
              <div>
                <span className="vo-spec-label" style={{ display: 'block', marginBottom: '6px' }}>
                  Status Progress
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {REQUEST_STATUS_FLOW.map((step) => {
                    const currentIdx = REQUEST_STATUS_FLOW.indexOf(selectedRequest.status);
                    const stepIdx = REQUEST_STATUS_FLOW.indexOf(step);
                    const reached = currentIdx >= stepIdx && currentIdx !== -1;
                    return (
                      <span
                        key={step}
                        className={reached ? 'vo-badge vo-badge--green' : 'vo-badge vo-badge--slate'}
                      >
                        {step}
                      </span>
                    );
                  })}
                </div>
              </div>

              {selectedRequest.cancellation_reason && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: '8px',
                    padding: '10px 12px',
                    fontSize: '0.84rem',
                    color: '#991b1b',
                  }}
                >
                  <strong>Cancellation Reason:</strong> {selectedRequest.cancellation_reason}
                </div>
              )}

              <div className="vo-modal-foot" style={{ padding: 0, borderTop: 'none', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {selectedRequest.mechanic_id && (
                    <button
                      type="button"
                      className="vo-btn vo-btn--secondary vo-btn--sm"
                      onClick={() => openMechanicDetails(selectedRequest.mechanic_id)}
                    >
                      View Mechanic Profile
                    </button>
                  )}
                  {isEmergencyRequestCancellable(selectedRequest.status) && (
                    <Link
                      to={`/vehicle-owner/emergency-assistance?tab=tracking&requestId=${encodeURIComponent(selectedRequest.id)}`}
                      className="vo-btn vo-btn--secondary vo-btn--sm"
                    >
                      View Live Tracking
                    </Link>
                  )}
                  {isEmergencyRequestCancellable(selectedRequest.status) && (
                    <button
                      type="button"
                      className="vo-btn vo-btn--danger vo-btn--sm"
                      onClick={() => {
                        setCancelRequestTarget(selectedRequest);
                        setCancelRequestReason('');
                      }}
                    >
                      Cancel Request
                    </button>
                  )}
                  {selectedRequest.status === 'Completed' &&
                    selectedRequest.mechanic_id &&
                    !hasReviewForActivity(reviews, 'mechanic_request', selectedRequest.id) && (
                      <button
                        type="button"
                        className="vo-btn vo-btn--primary vo-btn--sm"
                        onClick={() => openWriteReviewForRequest(selectedRequest)}
                      >
                        Write Review
                      </button>
                    )}
                </div>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary"
                  onClick={() => setSelectedRequest(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Request Confirmation Modal */}
      {cancelRequestTarget && (
        <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cancel-rq-title">
          <div className="vo-modal" style={{ maxWidth: '480px' }}>
            <div className="vo-modal-head">
              <h2 id="cancel-rq-title" className="vo-modal-title">Cancel Mechanic Request</h2>
              <button
                type="button"
                className="vo-modal-close"
                onClick={() => setCancelRequestTarget(null)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155' }}>
                Are you sure you want to cancel mechanic request{' '}
                <strong>{cancelRequestTarget.reference_no || cancelRequestTarget.id}</strong> (
                {cancelRequestTarget.breakdown_category})?
              </p>
              <div className="vo-field">
                <label className="vo-label" htmlFor="cancel-rq-reason">Cancellation Reason (Optional)</label>
                <textarea
                  id="cancel-rq-reason"
                  className="vo-textarea"
                  rows={3}
                  placeholder="Share why you are cancelling this request..."
                  value={cancelRequestReason}
                  onChange={(e) => setCancelRequestReason(e.target.value)}
                />
              </div>
              <div className="vo-modal-foot" style={{ padding: 0, borderTop: 'none' }}>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary"
                  onClick={() => setCancelRequestTarget(null)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="vo-btn vo-btn--danger"
                  onClick={handleConfirmCancelRequest}
                >
                  Confirm Cancellation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Write / Edit Review Modal */}
      <ReviewFormModal
        isOpen={reviewModal.isOpen}
        mode={reviewModal.mode}
        target={reviewModal.target}
        onClose={() => setReviewModal({ isOpen: false, mode: 'create', target: null })}
        onSubmit={handleReviewSubmit}
      />

      {/* Remove Review Confirmation Modal */}
      {removeReviewTarget && (
        <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="remove-rv-title">
          <div className="vo-modal" style={{ maxWidth: '440px' }}>
            <div className="vo-modal-head">
              <h2 id="remove-rv-title" className="vo-modal-title">Remove Review</h2>
              <button
                type="button"
                className="vo-modal-close"
                onClick={() => setRemoveReviewTarget(null)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155' }}>
                Are you sure you want to remove your review for{' '}
                <strong>{removeReviewTarget.provider_name}</strong>?
              </p>
              <div className="vo-modal-foot" style={{ padding: 0, borderTop: 'none' }}>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary"
                  onClick={() => setRemoveReviewTarget(null)}
                >
                  Keep Review
                </button>
                <button
                  type="button"
                  className="vo-btn vo-btn--danger"
                  onClick={handleConfirmRemoveReview}
                >
                  Remove Review
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Provider / Mechanic Details Modal */}
      <ProviderDetailsModal
        provider={providerModal}
        onClose={() => setProviderModal(null)}
        onBookService={() => {
          setProviderModal(null);
          navigate('/vehicle-owner/service-providers');
        }}
        onViewLocation={() => {
          setProviderModal(null);
          navigate('/vehicle-owner/service-providers?tab=map');
        }}
      />
    </div>
  );
}
