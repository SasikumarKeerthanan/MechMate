import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from './AuthContext';
import { vehicleOwnerApi } from '../api/services';
import {
  createInitialDemoVehicles,
  VEHICLE_TYPES,
  VEHICLE_BRANDS_BY_TYPE,
  VEHICLE_MODELS_BY_BRAND,
  FUEL_TYPES,
  TRANSMISSION_TYPES,
  BOOKING_TERMINAL_STATUSES,
  DEMO_SERVICE_BOOKINGS,
  DEMO_COMPLETED_MECHANIC_REQUESTS,
  DEMO_REVIEWS,
  DEMO_DIAGNOSIS_RECORDS,
  DEMO_RECOMMENDATIONS,
  DEMO_NOTIFICATIONS,
  DEMO_PROVIDER_INQUIRIES,
  DEMO_SUPPORT_TICKETS,
  DEFAULT_NOTIFICATION_PREFERENCES,
} from '../services/vehicleOwnerDemoData';
import {
  hasReviewForActivity,
  isDemoModeEnabled,
  isEmergencyRequestCancellable,
  resolveVehiclesAfterRemoval,
} from '../utils/vehicleOwnerValidation';

const VehicleOwnerContext = createContext(null);

const MAX_COMPARISON_ITEMS = 4;
const DEMO_MODE_ENABLED = isDemoModeEnabled(
  import.meta.env.DEV,
  import.meta.env.VITE_ENABLE_VO_DEMO
);

export function VehicleOwnerProvider({ children }) {
  const { user } = useAuth();
  const sessionKey = user?.id || user?.firebase_uid || 'guest';

  const [vehicles, setVehicles] = useState(() =>
    DEMO_MODE_ENABLED ? createInitialDemoVehicles() : []
  );
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [vehiclesError, setVehiclesError] = useState('');
  const [vehicleReferenceData, setVehicleReferenceData] = useState(() =>
    DEMO_MODE_ENABLED
      ? {
          vehicle_types: VEHICLE_TYPES,
          brands_by_type: VEHICLE_BRANDS_BY_TYPE,
          models_by_brand: VEHICLE_MODELS_BY_BRAND,
          fuel_types: FUEL_TYPES,
          transmission_types: TRANSMISSION_TYPES,
          year_min: 1950,
          year_max: new Date().getFullYear() + 1,
        }
      : {
          vehicle_types: [],
          brands_by_type: {},
          models_by_brand: {},
          fuel_types: [],
          transmission_types: [],
          year_min: 1950,
          year_max: new Date().getFullYear() + 1,
        }
  );
  const [diagnosisRecords, setDiagnosisRecords] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_DIAGNOSIS_RECORDS : []
  );
  const [comparisonParts, setComparisonParts] = useState([]);
  const [serviceBookings, setServiceBookings] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_SERVICE_BOOKINGS : []
  );
  const [emergencyRequests, setEmergencyRequests] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_COMPLETED_MECHANIC_REQUESTS : []
  );
  const [reviews, setReviews] = useState(() => (DEMO_MODE_ENABLED ? DEMO_REVIEWS : []));
  const [recentActivities, setRecentActivities] = useState(() =>
    DEMO_MODE_ENABLED
      ? [
          {
            id: 'act-init-1',
            type: 'vehicle_added',
            title: 'Demonstration garage loaded',
            detail: 'Sample vehicles initialised for Phase 05.1 preview.',
            date: '2026-12-12',
            status: 'Demo',
          },
          {
            id: 'act-init-2',
            type: 'diagnosis',
            title: 'Sample diagnosis record',
            detail: 'Daily Commuter — Brake inspection note (Demo).',
            date: '2026-12-08',
            status: 'Demo',
          },
        ]
      : []
  );
  const [dashboardVersion, setDashboardVersion] = useState(0);
  const invalidateDashboard = useCallback(() => {
    setDashboardVersion((v) => v + 1);
  }, []);
  const [notifications, setNotifications] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_NOTIFICATIONS : []
  );
  const [inquiries, setInquiries] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_PROVIDER_INQUIRIES : []
  );
  const [supportTickets, setSupportTickets] = useState(() =>
    DEMO_MODE_ENABLED ? DEMO_SUPPORT_TICKETS : []
  );
  const [profilePreview, setProfilePreview] = useState({
    name: '',
    phone: '',
    city: '',
    district: '',
    address: '',
    postal_code: '',
    avatar_url: '',
  });
  const [preferences, setPreferences] = useState(DEFAULT_NOTIFICATION_PREFERENCES);
  const [avatarUrl, setAvatarUrl] = useState('');

  const objectUrlsRef = useRef(new Set());
  const activeSessionRef = useRef(sessionKey);

  const revokeObjectUrl = useCallback((url) => {
    if (url && typeof url === 'string' && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      objectUrlsRef.current.delete(url);
    }
  }, []);

  // Reset isolated demonstration state when authenticated user changes
  useEffect(() => {
    activeSessionRef.current = sessionKey;
    setVehicles(DEMO_MODE_ENABLED ? createInitialDemoVehicles() : []);
    setDiagnosisRecords(DEMO_MODE_ENABLED ? DEMO_DIAGNOSIS_RECORDS : []);
    setComparisonParts([]);
    setServiceBookings(DEMO_MODE_ENABLED ? DEMO_SERVICE_BOOKINGS : []);
    setEmergencyRequests(DEMO_MODE_ENABLED ? DEMO_COMPLETED_MECHANIC_REQUESTS : []);
    setReviews(DEMO_MODE_ENABLED ? DEMO_REVIEWS : []);
    setNotifications(DEMO_MODE_ENABLED ? DEMO_NOTIFICATIONS : []);
    setInquiries(DEMO_MODE_ENABLED ? DEMO_PROVIDER_INQUIRIES : []);
    setSupportTickets(DEMO_MODE_ENABLED ? DEMO_SUPPORT_TICKETS : []);
    setAvatarUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
        objectUrlsRef.current.delete(prev);
      }
      return '';
    });
    setProfilePreview((prev) => {
      if (prev.avatar_url && prev.avatar_url.startsWith('blob:')) {
        URL.revokeObjectURL(prev.avatar_url);
      }
      return {
        name: '',
        phone: '',
        city: '',
        district: '',
        address: '',
        postal_code: '',
        avatar_url: '',
      };
    });
    setPreferences(DEFAULT_NOTIFICATION_PREFERENCES);
    setRecentActivities(DEMO_MODE_ENABLED ? [
      {
        id: 'act-init-1',
        type: 'vehicle_added',
        title: 'Demonstration garage loaded',
        detail: 'Sample vehicles initialised for Phase 05.1 preview.',
        date: '2026-12-12',
        status: 'Demo',
      },
    ] : []);
    setDashboardVersion(0);
  }, [sessionKey]);

  // Clean up any temporary object URLs on unmount
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const trackObjectUrl = useCallback((url) => {
    if (url && typeof url === 'string' && url.startsWith('blob:')) {
      objectUrlsRef.current.add(url);
    }
  }, []);

  const hydrateVehicleImage = useCallback(
    async (vehicle, capturedSession) => {
      if (!vehicle?.has_image || !vehicle?.id) return vehicle;
      try {
        const { data: blob } = await vehicleOwnerApi.getVehicleImage(vehicle.id);
        if (activeSessionRef.current !== capturedSession) return vehicle;
        if (blob && blob.size > 0) {
          const url = URL.createObjectURL(blob);
          trackObjectUrl(url);
          return { ...vehicle, image_url: url };
        }
      } catch {
        // Missing local file renders fallback icon gracefully
      }
      return { ...vehicle, image_url: null };
    },
    [trackObjectUrl]
  );

  const loadVehiclesAndReference = useCallback(async () => {
    if (DEMO_MODE_ENABLED || !user || user.role !== 'Vehicle Owner' || !user.email_verified) {
      return;
    }
    const capturedSession = activeSessionRef.current;
    setVehiclesLoading(true);
    setVehiclesError('');
    try {
      const [vehRes, refRes] = await Promise.all([
        vehicleOwnerApi.getVehicles(),
        vehicleOwnerApi.getVehicleReferenceData(),
      ]);
      if (activeSessionRef.current !== capturedSession) return;
      if (refRes?.data?.reference_data) {
        setVehicleReferenceData(refRes.data.reference_data);
      }
      const rawList = Array.isArray(vehRes?.data?.vehicles) ? vehRes.data.vehicles : [];
      const hydrated = await Promise.all(
        rawList.map((v) => hydrateVehicleImage(v, capturedSession))
      );
      if (activeSessionRef.current !== capturedSession) return;
      setVehicles((prev) => {
        prev.forEach((old) => {
          if (old.image_url) revokeObjectUrl(old.image_url);
        });
        return hydrated;
      });
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      setVehiclesError(
        err?.response?.data?.message || 'Unable to load your vehicles from the server.'
      );
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setVehiclesLoading(false);
      }
    }
  }, [user, hydrateVehicleImage, revokeObjectUrl]);

  useEffect(() => {
    loadVehiclesAndReference();
  }, [sessionKey, loadVehiclesAndReference]);

  const pushActivity = useCallback((type, title, detail, status = 'Updated') => {
    setRecentActivities((prev) => [
      {
        id: `act-${Date.now()}`,
        type,
        title,
        detail,
        date: new Date().toISOString().slice(0, 10),
        status,
      },
      ...prev.slice(0, 9),
    ]);
  }, []);

  const addVehicle = useCallback(
    async (vehicleInput) => {
      if (!DEMO_MODE_ENABLED) {
        const capturedSession = activeSessionRef.current;
        const { image_url: _unusedUrl, imageFile, removeImage: _unusedRemove, ...apiPayload } = vehicleInput;
        const { data } = await vehicleOwnerApi.createVehicle(apiPayload);
        if (activeSessionRef.current !== capturedSession) return { vehicle: data?.vehicle };
        let created = data?.vehicle;
        let imageError = '';

        if (created?.id && imageFile) {
          try {
            const fd = new FormData();
            fd.append('image', imageFile);
            const imgRes = await vehicleOwnerApi.uploadVehicleImage(created.id, fd);
            if (activeSessionRef.current === capturedSession && imgRes?.data?.vehicle) {
              created = await hydrateVehicleImage(imgRes.data.vehicle, capturedSession);
            }
          } catch (err) {
            imageError =
              err?.response?.data?.message ||
              'Vehicle was saved, but the image upload failed. You can retry from Edit Vehicle.';
          }
        }

        if (activeSessionRef.current === capturedSession && created) {
          setVehicles((prev) => {
            const normalized = created.is_default
              ? prev.map((v) => ({ ...v, is_default: false }))
              : prev;
            return [created, ...normalized];
          });
        }

        return { vehicle: created, imageError };
      }

      const id = `demo-veh-${Date.now()}`;
      if (vehicleInput.image_url) {
        trackObjectUrl(vehicleInput.image_url);
      }

      setVehicles((prev) => {
        const shouldBeDefault = Boolean(vehicleInput.is_default) || prev.length === 0;
        const normalized = prev.map((v) =>
          shouldBeDefault ? { ...v, is_default: false } : v
        );
        const nextVehicle = {
          ...vehicleInput,
          id,
          is_default: shouldBeDefault,
          created_at: new Date().toISOString().slice(0, 10),
        };
        return [nextVehicle, ...normalized];
      });

      const label = vehicleInput.nickname?.trim() || `${vehicleInput.brand} ${vehicleInput.model}`;
      pushActivity('vehicle_added', 'Vehicle added (Demo)', `${label} (${vehicleInput.year})`, 'Saved');
      return { id };
    },
    [pushActivity, trackObjectUrl, hydrateVehicleImage]
  );

  const updateVehicle = useCallback(
    async (id, updates) => {
      if (!DEMO_MODE_ENABLED) {
        const capturedSession = activeSessionRef.current;
        const { image_url: _unusedUrl, imageFile, removeImage, ...apiPayload } = updates;
        const { data } = await vehicleOwnerApi.updateVehicle(id, apiPayload);
        if (activeSessionRef.current !== capturedSession) return { vehicle: data?.vehicle };
        let updated = data?.vehicle;
        let imageError = '';

        if (imageFile) {
          try {
            const fd = new FormData();
            fd.append('image', imageFile);
            const imgRes = await vehicleOwnerApi.uploadVehicleImage(id, fd);
            if (activeSessionRef.current === capturedSession && imgRes?.data?.vehicle) {
              updated = await hydrateVehicleImage(imgRes.data.vehicle, capturedSession);
            }
          } catch (err) {
            imageError =
              err?.response?.data?.message ||
              'Vehicle details were updated, but the image upload failed.';
          }
        } else if (removeImage) {
          try {
            const imgRes = await vehicleOwnerApi.removeVehicleImage(id);
            if (activeSessionRef.current === capturedSession && imgRes?.data?.vehicle) {
              updated = { ...imgRes.data.vehicle, image_url: null };
            }
          } catch (err) {
            imageError =
              err?.response?.data?.message ||
              'Vehicle details were updated, but removing the image failed.';
          }
        } else if (updated?.has_image) {
          updated = await hydrateVehicleImage(updated, capturedSession);
        }

        if (activeSessionRef.current === capturedSession && updated) {
          setVehicles((prev) =>
            prev.map((v) => {
              if (v.id === id) {
                if (v.image_url && v.image_url !== updated.image_url) {
                  revokeObjectUrl(v.image_url);
                }
                return updated;
              }
              return updated.is_default ? { ...v, is_default: false } : v;
            })
          );
        }

        return { vehicle: updated, imageError };
      }

      if (updates.image_url) {
        trackObjectUrl(updates.image_url);
      }

      setVehicles((prev) => {
        const existing = prev.find((v) => v.id === id);
        if (existing?.image_url && existing.image_url !== updates.image_url) {
          revokeObjectUrl(existing.image_url);
        }

        const shouldBeDefault = Boolean(updates.is_default);
        const mapped = prev.map((v) => {
          if (v.id === id) {
            return { ...v, ...updates, is_default: shouldBeDefault || v.is_default };
          }
          return shouldBeDefault ? { ...v, is_default: false } : v;
        });

        // Ensure at least one vehicle remains default if any exist
        if (mapped.length > 0 && !mapped.some((v) => v.is_default)) {
          mapped[0] = { ...mapped[0], is_default: true };
        }
        return mapped;
      });

      const label = updates.nickname?.trim() || `${updates.brand} ${updates.model}`;
      pushActivity('vehicle_updated', 'Vehicle updated (Demo)', label, 'Updated');
      return { success: true };
    },
    [pushActivity, revokeObjectUrl, trackObjectUrl, hydrateVehicleImage]
  );

  const removeVehicle = useCallback(
    async (id) => {
      if (!DEMO_MODE_ENABLED) {
        const capturedSession = activeSessionRef.current;
        const { data } = await vehicleOwnerApi.removeVehicle(id);
        if (activeSessionRef.current !== capturedSession) return data;
        const replacementId = data?.replacement_default_id || null;
        setVehicles((prev) => {
          const target = prev.find((v) => v.id === id);
          if (target?.image_url) {
            revokeObjectUrl(target.image_url);
          }
          return prev
            .filter((v) => v.id !== id)
            .map((v) => ({
              ...v,
              is_default: replacementId ? v.id === replacementId : Boolean(v.is_default),
            }));
        });
        return data;
      }

      let removedLabel = 'Vehicle';
      setVehicles((prev) => {
        const target = prev.find((v) => v.id === id);
        if (target) {
          removedLabel = target.nickname?.trim() || `${target.brand} ${target.model}`;
          if (target.image_url) {
            revokeObjectUrl(target.image_url);
          }
        }

        return resolveVehiclesAfterRemoval(prev, id);
      });

      pushActivity('vehicle_removed', 'Vehicle removed (Demo)', removedLabel, 'Removed');
      return { deleted: true };
    },
    [pushActivity, revokeObjectUrl]
  );

  const setDefaultVehicle = useCallback(
    async (id) => {
      if (!DEMO_MODE_ENABLED) {
        const capturedSession = activeSessionRef.current;
        const { data } = await vehicleOwnerApi.setDefaultVehicle(id);
        if (activeSessionRef.current !== capturedSession) return data;
        if (data?.vehicle) {
          setVehicles((prev) =>
            prev.map((v) => ({
              ...v,
              is_default: v.id === id,
            }))
          );
        }
        return data;
      }

      let selectedLabel = 'Vehicle';
      setVehicles((prev) =>
        prev.map((v) => {
          if (v.id === id) {
            selectedLabel = v.nickname?.trim() || `${v.brand} ${v.model}`;
            return { ...v, is_default: true };
          }
          return { ...v, is_default: false };
        })
      );
      pushActivity('default_vehicle', 'Default vehicle changed (Demo)', selectedLabel, 'Default');
      return { success: true };
    },
    [pushActivity]
  );

  const addToComparison = useCallback((part) => {
    let outcome = 'added';
    setComparisonParts((prev) => {
      if (prev.some((p) => p.id === part.id)) {
        outcome = 'duplicate';
        return prev;
      }
      if (prev.length >= MAX_COMPARISON_ITEMS) {
        outcome = 'limit';
        return prev;
      }
      return [...prev, part];
    });
    return outcome;
  }, []);

  const removeFromComparison = useCallback((partId) => {
    setComparisonParts((prev) => prev.filter((p) => p.id !== partId));
  }, []);

  const clearComparison = useCallback(() => {
    setComparisonParts([]);
  }, []);

  const addServiceBooking = useCallback(
    (bookingInput) => {
      const booking = {
        id: `demo-book-${Date.now()}`,
        reference_no: `BK-DEMO-${String(Date.now()).slice(-5)}`,
        ...bookingInput,
        status: 'Pending',
        is_preferred_only: true,
        created_at: new Date().toISOString().slice(0, 10),
      };
      setServiceBookings((prev) => [booking, ...prev]);
      pushActivity(
        'booking_created',
        'Service booking preview created (Demo)',
        `${booking.service_name} at ${booking.provider_name}`,
        'Demo'
      );
      return booking;
    },
    [pushActivity]
  );

  const createEmergencyRequest = useCallback(
    (reqInput) => {
      const hasActive = emergencyRequests.some(
        (r) => !['Completed', 'Cancelled', 'Rejected'].includes(r.status)
      );
      if (hasActive) {
        return { error: 'An active demonstration emergency request already exists. Cancel or complete it before creating another.' };
      }

      const created = {
        id: `demo-emg-${Date.now()}`,
        reference_no: `EMG-DEMO-${String(Date.now()).slice(-5)}`,
        ...reqInput,
        status: 'Pending',
        created_at: new Date().toLocaleString(),
      };
      setEmergencyRequests((prev) => [created, ...prev]);
      pushActivity(
        'emergency_requested',
        'Emergency assistance preview created (Demo)',
        `${created.breakdown_category} — ${created.vehicle_name}`,
        'Pending'
      );
      return { request: created };
    },
    [emergencyRequests, pushActivity]
  );

  const cancelEmergencyRequest = useCallback(
    (reqId, reason = '') => {
      let cancelledTitle = 'Emergency request';
      setEmergencyRequests((prev) =>
        prev.map((r) => {
          if (r.id === reqId && isEmergencyRequestCancellable(r.status)) {
            cancelledTitle = r.reference_no || r.id;
            return { ...r, status: 'Cancelled', cancellation_reason: reason };
          }
          return r;
        })
      );
      pushActivity(
        'emergency_cancelled',
        'Emergency request cancelled (Demo)',
        cancelledTitle,
        'Cancelled'
      );
    },
    [pushActivity]
  );

  const previewEmergencyStatus = useCallback((reqId, nextStatus) => {
    setEmergencyRequests((prev) =>
      prev.map((r) => (r.id === reqId ? { ...r, status: nextStatus } : r))
    );
  }, []);

  const rescheduleServiceBooking = useCallback(
    (bookingId, { new_date, new_time, reason = '' }) => {
      let updatedRef = '';
      let blocked = false;
      setServiceBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId) return b;
          if (BOOKING_TERMINAL_STATUSES.includes(b.status)) {
            blocked = true;
            return b;
          }
          updatedRef = b.reference_no || b.id;
          return {
            ...b,
            status: 'Rescheduling Requested',
            reschedule_request: {
              requested_date: new_date,
              requested_time: new_time,
              reason: reason.trim(),
              requested_at: new Date().toLocaleString(),
            },
          };
        })
      );
      if (blocked) return { error: 'This booking cannot be rescheduled.' };
      pushActivity(
        'booking_rescheduled',
        'Booking reschedule requested (Demo)',
        `${updatedRef} -> ${new_date} at ${new_time}`,
        'Rescheduling Requested'
      );
      return { success: true };
    },
    [pushActivity]
  );

  const cancelServiceBooking = useCallback(
    (bookingId, reason = '') => {
      let cancelledRef = '';
      let blocked = false;
      setServiceBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId) return b;
          if (BOOKING_TERMINAL_STATUSES.includes(b.status)) {
            blocked = true;
            return b;
          }
          cancelledRef = b.reference_no || b.id;
          return {
            ...b,
            status: 'Cancelled',
            cancellation_reason: reason.trim(),
            cancelled_at: new Date().toLocaleString(),
          };
        })
      );
      if (blocked) return { error: 'Completed, cancelled, or rejected bookings cannot be cancelled.' };
      pushActivity(
        'booking_cancelled',
        'Service booking cancelled (Demo)',
        cancelledRef,
        'Cancelled'
      );
      return { success: true };
    },
    [pushActivity]
  );

  const submitReview = useCallback(
    ({
      activity_id,
      activity_type,
      activity_reference,
      provider_id,
      provider_name,
      target_type,
      rating,
      title,
      comment,
    }) => {
      if (hasReviewForActivity(reviews, activity_type, activity_id)) {
        return { error: 'A review has already been submitted for this activity.' };
      }

      const newReview = {
        id: `demo-rev-${Date.now()}`,
        activity_id,
        activity_type,
        activity_reference,
        provider_id,
        provider_name,
        target_type,
        rating: Number(rating),
        title: title.trim(),
        comment: comment.trim(),
        status: 'pending',
        created_at: new Date().toISOString().slice(0, 10),
        updated_at: null,
        is_demo: true,
        provider_reply: null,
      };
      setReviews((prev) => [newReview, ...prev]);
      pushActivity(
        'review_submitted',
        'Review submitted (Demo)',
        `${provider_name} — ${rating}/5 stars`,
        'Pending'
      );
      return { review: newReview };
    },
    [reviews, pushActivity]
  );

  const updateReview = useCallback(
    (reviewId, { rating, title, comment }) => {
      setReviews((prev) =>
        prev.map((r) =>
          r.id === reviewId
            ? {
                ...r,
                rating: Number(rating),
                title: title.trim(),
                comment: comment.trim(),
                status: 'pending',
                updated_at: new Date().toISOString().slice(0, 10),
              }
            : r
        )
      );
      pushActivity('review_updated', 'Review updated (Demo)', title.trim(), 'Pending');
    },
    [pushActivity]
  );

  const removeReview = useCallback(
    (reviewId) => {
      let removedName = 'Review';
      setReviews((prev) => {
        const target = prev.find((r) => r.id === reviewId);
        if (target) removedName = target.provider_name;
        return prev.filter((r) => r.id !== reviewId);
      });
      pushActivity('review_removed', 'Review removed (Demo)', removedName, 'Removed');
    },
    [pushActivity]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const markNotificationRead = useCallback((notifId) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
    );
  }, []);

  const createInquiry = useCallback(
    (payload) => {
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const newInquiry = {
        id: `demo-inq-${Date.now()}`,
        reference_no: `INQ-DEMO-${String(Math.floor(1000 + Math.random() * 9000))}`,
        provider_id: payload.provider_id,
        provider_name: payload.provider_name,
        provider_type: payload.provider_type,
        subject: payload.subject.trim(),
        related_type: payload.related_type || null,
        related_id: payload.related_id || null,
        related_label: payload.related_label || '',
        vehicle_id: payload.vehicle_id || null,
        vehicle_label: payload.vehicle_label || '',
        status: 'Pending',
        unread_reply: false,
        created_at: now,
        updated_at: now,
        is_demo: true,
        messages: [
          {
            id: `inq-msg-${Date.now()}`,
            sender_role: 'vehicle_owner',
            sender_name: 'You',
            text: payload.message.trim(),
            attachment: payload.attachment || null,
            created_at: now,
          },
        ],
      };
      setInquiries((prev) => [newInquiry, ...prev]);
      pushActivity('inquiry_sent', 'Provider inquiry created (Demo)', `${payload.provider_name}: ${payload.subject.trim()}`, 'Pending');
      return { inquiry: newInquiry };
    },
    [pushActivity]
  );

  const replyToInquiry = useCallback(
    (inquiryId, message, attachment = null) => {
      const text = (message || '').trim();
      if (!text) return { error: 'Reply message cannot be empty.' };
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      let blocked = false;
      setInquiries((prev) =>
        prev.map((inq) => {
          if (inq.id !== inquiryId) return inq;
          if (inq.status === 'Closed') {
            blocked = true;
            return inq;
          }
          return {
            ...inq,
            status: inq.status === 'Resolved' ? 'Open' : 'Pending',
            unread_reply: false,
            updated_at: now,
            messages: [
              ...(inq.messages || []),
              {
                id: `inq-msg-${Date.now()}`,
                sender_role: 'vehicle_owner',
                sender_name: 'You',
                text,
                attachment,
                created_at: now,
              },
            ],
          };
        })
      );
      if (blocked) return { error: 'Closed inquiries cannot receive additional replies.' };
      pushActivity('inquiry_reply', 'Inquiry reply added (Demo)', inquiryId, 'Updated');
      return { success: true };
    },
    [pushActivity]
  );

  const closeInquiry = useCallback(
    (inquiryId) => {
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setInquiries((prev) =>
        prev.map((inq) =>
          inq.id === inquiryId
            ? { ...inq, status: 'Closed', unread_reply: false, updated_at: now }
            : inq
        )
      );
      pushActivity('inquiry_closed', 'Inquiry closed (Demo)', inquiryId, 'Closed');
    },
    [pushActivity]
  );

  const markInquiryRead = useCallback((inquiryId) => {
    setInquiries((prev) =>
      prev.map((inq) => (inq.id === inquiryId ? { ...inq, unread_reply: false } : inq))
    );
  }, []);

  const createSupportTicket = useCallback(
    (payload) => {
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const newTicket = {
        id: `demo-tkt-${Date.now()}`,
        reference_no: `TKT-DEMO-${String(Math.floor(1000 + Math.random() * 9000))}`,
        subject: payload.subject.trim(),
        category: payload.category,
        priority: payload.priority || 'Medium',
        status: 'Open',
        related_reference: payload.related_reference?.trim() || '',
        unread_reply: false,
        created_at: now,
        updated_at: now,
        is_demo: true,
        description: payload.description.trim(),
        messages: [
          {
            id: `tkt-msg-${Date.now()}`,
            sender_role: 'vehicle_owner',
            sender_name: 'You',
            text: payload.description.trim(),
            attachment: payload.attachment || null,
            created_at: now,
          },
        ],
      };
      setSupportTickets((prev) => [newTicket, ...prev]);
      pushActivity('ticket_created', 'Support ticket created (Demo)', payload.subject.trim(), 'Open');
      return { ticket: newTicket };
    },
    [pushActivity]
  );

  const replyToSupportTicket = useCallback(
    (ticketId, message, attachment = null) => {
      const text = (message || '').trim();
      if (!text) return { error: 'Reply message cannot be empty.' };
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      let blocked = false;
      setSupportTickets((prev) =>
        prev.map((tkt) => {
          if (tkt.id !== ticketId) return tkt;
          if (tkt.status === 'Closed') {
            blocked = true;
            return tkt;
          }
          return {
            ...tkt,
            unread_reply: false,
            updated_at: now,
            messages: [
              ...(tkt.messages || []),
              {
                id: `tkt-msg-${Date.now()}`,
                sender_role: 'vehicle_owner',
                sender_name: 'You',
                text,
                attachment,
                created_at: now,
              },
            ],
          };
        })
      );
      if (blocked) return { error: 'Closed support tickets cannot receive additional replies.' };
      pushActivity('ticket_reply', 'Support ticket reply added (Demo)', ticketId, 'Updated');
      return { success: true };
    },
    [pushActivity]
  );

  const closeSupportTicket = useCallback(
    (ticketId) => {
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setSupportTickets((prev) =>
        prev.map((tkt) =>
          tkt.id === ticketId
            ? { ...tkt, status: 'Closed', unread_reply: false, updated_at: now }
            : tkt
        )
      );
      pushActivity('ticket_closed', 'Support ticket closed (Demo)', ticketId, 'Closed');
    },
    [pushActivity]
  );

  const markTicketRead = useCallback((ticketId) => {
    setSupportTickets((prev) =>
      prev.map((tkt) => (tkt.id === ticketId ? { ...tkt, unread_reply: false } : tkt))
    );
  }, []);

  const updateProfilePreview = useCallback(
    (updates) => {
      if (updates.avatar_url) {
        trackObjectUrl(updates.avatar_url);
      }
      setProfilePreview((prev) => {
        if (updates.avatar_url && prev.avatar_url && prev.avatar_url !== updates.avatar_url) {
          revokeObjectUrl(prev.avatar_url);
        }
        return { ...prev, ...updates };
      });
    },
    [trackObjectUrl, revokeObjectUrl]
  );

  const removeProfileAvatar = useCallback(() => {
    setProfilePreview((prev) => {
      if (prev.avatar_url) revokeObjectUrl(prev.avatar_url);
      return { ...prev, avatar_url: '' };
    });
  }, [revokeObjectUrl]);

  const updatePreferences = useCallback((updates) => {
    setPreferences((prev) => ({ ...prev, ...updates }));
  }, []);

  const resetPreferences = useCallback(() => {
    setPreferences(DEFAULT_NOTIFICATION_PREFERENCES);
  }, []);

  const setAvatarFromBlob = useCallback(
    (blob) => {
      if (!blob) return;
      const nextUrl = URL.createObjectURL(blob);
      trackObjectUrl(nextUrl);
      setAvatarUrl((prev) => {
        if (prev && prev !== nextUrl) revokeObjectUrl(prev);
        return nextUrl;
      });
    },
    [trackObjectUrl, revokeObjectUrl]
  );

  const clearAvatarUrl = useCallback(() => {
    setAvatarUrl((prev) => {
      if (prev) revokeObjectUrl(prev);
      return '';
    });
  }, [revokeObjectUrl]);

  const loadAuthenticatedAvatar = useCallback(
    async (hasAvatar) => {
      if (!hasAvatar || !user) {
        clearAvatarUrl();
        return;
      }
      const capturedSession = activeSessionRef.current;
      try {
        const { data: blob } = await vehicleOwnerApi.getAvatar();
        if (activeSessionRef.current !== capturedSession) return;
        if (blob && blob.size > 0) {
          setAvatarFromBlob(blob);
        } else {
          clearAvatarUrl();
        }
      } catch {
        if (activeSessionRef.current === capturedSession) {
          clearAvatarUrl();
        }
      }
    },
    [user, setAvatarFromBlob, clearAvatarUrl]
  );

  const activeRequests = emergencyRequests.filter(
    (r) => !['Completed', 'Cancelled', 'Rejected'].includes(r.status)
  );
  const defaultVehicle = vehicles.find((v) => v.is_default) || vehicles[0] || null;

  return (
    <VehicleOwnerContext.Provider
      value={{
        isDemonstrationMode: DEMO_MODE_ENABLED,
        vehicles,
        vehiclesLoading,
        vehiclesError,
        reloadVehicles: loadVehiclesAndReference,
        vehicleReferenceData,
        defaultVehicle,
        activeRequests,
        emergencyRequests,
        serviceBookings,
        reviews,
        diagnosisRecords,
        comparisonParts,
        maxComparisonItems: MAX_COMPARISON_ITEMS,
        recommendations: DEMO_RECOMMENDATIONS,
        recentActivities,
        notifications,
        inquiries,
        supportTickets,
        profilePreview,
        avatarUrl,
        preferences,
        addVehicle,
        updateVehicle,
        removeVehicle,
        setDefaultVehicle,
        addToComparison,
        removeFromComparison,
        clearComparison,
        addServiceBooking,
        rescheduleServiceBooking,
        cancelServiceBooking,
        createEmergencyRequest,
        cancelEmergencyRequest,
        previewEmergencyStatus,
        submitReview,
        updateReview,
        removeReview,
        markAllNotificationsRead,
        markNotificationRead,
        createInquiry,
        replyToInquiry,
        closeInquiry,
        markInquiryRead,
        createSupportTicket,
        replyToSupportTicket,
        closeSupportTicket,
        markTicketRead,
        updateProfilePreview,
        removeProfileAvatar,
        setAvatarFromBlob,
        clearAvatarUrl,
        loadAuthenticatedAvatar,
        updatePreferences,
        resetPreferences,
        dashboardVersion,
        invalidateDashboard,
      }}
    >
      {children}
    </VehicleOwnerContext.Provider>
  );
}

export function useVehicleOwner() {
  const ctx = useContext(VehicleOwnerContext);
  if (!ctx) {
    throw new Error('useVehicleOwner must be used inside <VehicleOwnerProvider>');
  }
  return ctx;
}
