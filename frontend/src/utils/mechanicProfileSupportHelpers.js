import { isTimestampWithinColomboDateRange, validateDateRangeFilter } from './mechanicHistoryHelpers.js';

export const MECHANIC_SL_PHONE_REGEX = /^(?:\+94|0)[1-9][0-9]{8}$/;
export const MECHANIC_POSTAL_CODE_REGEX = /^\d{5}$/;
export const ALLOWED_PROFILE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PROFILE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export const MECHANIC_SKILL_CATEGORIES = [
  'Engine systems',
  'Electrical systems',
  'Battery and starting systems',
  'Brake systems',
  'Transmission systems',
  'Cooling systems',
  'Tyres and wheels',
  'General mechanical repairs',
  'Roadside assistance',
];

export const MECHANIC_VEHICLE_TYPE_OPTIONS = [
  'Car',
  'SUV',
  'Van',
  'Motorbike',
  'Three-Wheeler',
  'Heavy-Duty',
  'Electric-Hybrid',
];

export const MECHANIC_BREAKDOWN_CATEGORY_OPTIONS = [
  'Engine or starting problem',
  'Flat tyre or wheel problem',
  'Battery or electrical problem',
  'Overheating',
  'Fuel-related problem',
  'Brake or steering issue',
  'Transmission problem',
  'Other',
];

export const SRI_LANKAN_DISTRICTS = [
  'Colombo',
  'Gampaha',
  'Kalutara',
  'Kandy',
  'Matale',
  'Nuwara Eliya',
  'Galle',
  'Matara',
  'Hambantota',
  'Jaffna',
  'Kilinochchi',
  'Mannar',
  'Vavuniya',
  'Mullaitivu',
  'Batticaloa',
  'Ampara',
  'Trincomalee',
  'Kurunegala',
  'Puttalam',
  'Anuradhapura',
  'Polonnaruwa',
  'Badulla',
  'Moneragala',
  'Ratnapura',
  'Kegalle',
];

export const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const MECHANIC_SUPPORT_CATEGORIES = [
  'Account & Verification',
  'Technical Issue',
  'Assistance Requests',
  'Active Jobs',
  'Profile & Availability',
  'Reviews & Ratings',
  'Other',
];

export const MECHANIC_SUPPORT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export const MECHANIC_SUPPORT_STATUSES = [
  'open',
  'in_progress',
  'awaiting_response',
  'resolved',
  'closed',
];

export const MECHANIC_SUPPORT_STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In Progress',
  awaiting_response: 'Awaiting Response',
  resolved: 'Resolved',
  closed: 'Closed',
  unknown: 'Unknown',
};

export const MECHANIC_FAQ_CATEGORIES = [
  'Getting Started',
  'Account & Verification',
  'Assistance Requests',
  'Active Jobs',
  'Navigation',
  'Job History & Reviews',
  'Profile & Availability',
  'Security',
  'Help & Support',
];

export const MECHANIC_FAQ_ITEMS = [
  {
    id: 'faq-1',
    category: 'Getting Started',
    question: 'What is currently live versus demonstration-only in the Mechanic Portal?',
    answer:
      'Firebase Authentication, email verification, and Administrator provider approval checks are live. Assistance Requests, Active Jobs, Job History, Profile editing, and Support Tickets operate in development-only demonstration mode until Phase 08, 16, 17, and 18 backend APIs are connected.',
    link: '/mechanic/dashboard',
    linkLabel: 'Go to Dashboard',
  },
  {
    id: 'faq-2',
    category: 'Account & Verification',
    question: 'Why can I not edit my verified email or approval status in Profile Settings?',
    answer:
      'Verified email addresses and Administrator approval status are governed by Firebase Authentication and the provider onboarding workflow. Demonstration profile edits cannot alter genuine verification or approval fields.',
    link: '/mechanic/profile-settings?tab=security',
    linkLabel: 'View Account Security',
  },
  {
    id: 'faq-3',
    category: 'Assistance Requests',
    question: 'Why am I blocked from accepting a second assistance request?',
    answer:
      'The Mechanic Portal enforces a single-active-job policy. While you have an active job in Accepted, Mechanic En Route, Arrived, or In Progress state, you must complete or cancel it before accepting another request.',
    link: '/mechanic/assistance-requests',
    linkLabel: 'Open Assistance Requests',
  },
  {
    id: 'faq-4',
    category: 'Active Jobs',
    question: 'When can I cancel an active roadside job?',
    answer:
      'In demonstration mode, ordinary mechanic cancellation is permitted only before arrival (Accepted or Mechanic En Route). Once Arrived or In Progress, cancellation is locked and you should complete the repair or contact support.',
    link: '/mechanic/active-jobs',
    linkLabel: 'Open Active Jobs',
  },
  {
    id: 'faq-5',
    category: 'Navigation',
    question: 'Why is an interactive Google Map not shown on the Navigation tab?',
    answer:
      'Google Maps integration is scheduled for Phase 16 and live turn-by-turn GPS tracking is scheduled for Phase 17. The Navigation tab displays stored location summaries and preparation placeholders without requesting device GPS.',
    link: '/mechanic/active-jobs?tab=navigation',
    linkLabel: 'View Navigation Tab',
  },
  {
    id: 'faq-6',
    category: 'Job History & Reviews',
    question: 'Why are rejected requests not listed under Cancelled Jobs?',
    answer:
      'Rejected assistance requests are declined offers before a job begins, whereas Cancelled Jobs are accepted jobs that were later cancelled. Only published, non-flagged reviews are included in your rating average.',
    link: '/mechanic/job-history',
    linkLabel: 'Open Job History & Reviews',
  },
  {
    id: 'faq-7',
    category: 'Profile & Availability',
    question: 'How does Availability sync between the header, Dashboard, and Profile Settings?',
    answer:
      'All Mechanic pages read from the same shared MechanicContext availability state. Accepting a job switches Available to Busy, and completing or cancelling it restores Busy to Available without overriding an intentionally Offline state.',
    link: '/mechanic/profile-settings?tab=availability',
    linkLabel: 'Manage Availability',
  },
  {
    id: 'faq-8',
    category: 'Security',
    question: 'How do I change my account password?',
    answer:
      'You can update your password on the Security tab using your current password via Firebase Authentication reauthentication, or request a password reset email from the Provider Forgot Password page.',
    link: '/mechanic/profile-settings?tab=security',
    linkLabel: 'Open Security Settings',
  },
  {
    id: 'faq-9',
    category: 'Help & Support',
    question: 'Can I attach files or receive live support replies on tickets now?',
    answer:
      'Support tickets in Phase 07.5 are demonstration-only. File attachment uploads and persistent Administrator ticket responses will be integrated in Phase 08 and Phase 18.',
    link: '/mechanic/help-support?tab=tickets',
    linkLabel: 'View Support Tickets',
  },
];

export function validateMechanicPersonalProfile(values = {}) {
  const errors = {};
  const fullName = String(values.full_name ?? '').trim();
  if (fullName.length < 2 || fullName.length > 100) {
    errors.full_name = 'Full name must be between 2 and 100 characters.';
  }

  const cleanPhone = String(values.phone ?? '').trim().replace(/\s+/g, '');
  if (!cleanPhone || !MECHANIC_SL_PHONE_REGEX.test(cleanPhone)) {
    errors.phone = 'Enter a valid Sri Lankan phone number (e.g. 0771234567 or +94771234567).';
  }

  const address = String(values.address ?? '').trim();
  if (address.length > 250) {
    errors.address = 'Address cannot exceed 250 characters.';
  }

  const district = String(values.district ?? '').trim();
  if (district && !SRI_LANKAN_DISTRICTS.includes(district)) {
    errors.district = 'Please select a valid Sri Lankan district.';
  }

  const city = String(values.city ?? '').trim();
  if (city.length > 100) {
    errors.city = 'City cannot exceed 100 characters.';
  }

  const postalCode = String(values.postal_code ?? '').trim();
  if (postalCode && !MECHANIC_POSTAL_CODE_REGEX.test(postalCode)) {
    errors.postal_code = 'Postal code must be exactly 5 digits.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    cleaned: {
      full_name: fullName,
      phone: cleanPhone,
      address,
      district,
      city,
      postal_code: postalCode,
    },
  };
}

export function validateMechanicProfileImageFile(file) {
  if (!file || typeof file !== 'object') {
    return { valid: false, error: 'Please select an image file.' };
  }
  if (!ALLOWED_PROFILE_IMAGE_TYPES.includes(file.type)) {
    return { valid: false, error: 'Only JPEG, PNG, and WebP images are supported.' };
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_PROFILE_IMAGE_BYTES) {
    return { valid: false, error: 'Profile image must be under 2 MB.' };
  }
  return { valid: true, error: null };
}

export function validateMechanicProfessionalProfile(values = {}) {
  const errors = {};
  const title = String(values.professional_title ?? '').trim();
  if (title.length < 3 || title.length > 100) {
    errors.professional_title = 'Professional title must be between 3 and 100 characters.';
  }

  const expRaw = String(values.experience_years ?? '').trim();
  const expNum = Number(expRaw);
  if (expRaw === '' || !Number.isInteger(expNum) || expNum < 0 || expNum > 70) {
    errors.experience_years = 'Years of experience must be a whole number between 0 and 70.';
  }

  const bio = String(values.bio ?? '').trim();
  if (bio.length > 1000) {
    errors.bio = 'Professional description cannot exceed 1000 characters.';
  }

  const qualifications = String(values.qualifications ?? '').trim();
  if (qualifications.length > 500) {
    errors.qualifications = 'Qualifications summary cannot exceed 500 characters.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    cleaned: {
      professional_title: title,
      experience_years: expNum,
      bio,
      qualifications,
    },
  };
}

export function validateMechanicSkillsAndVehicles({
  skills = [],
  vehicleTypes = [],
  breakdownCategories = [],
} = {}) {
  const cleanSkills = Array.from(
    new Set((Array.isArray(skills) ? skills : []).map((s) => String(s).trim()))
  ).filter((s) => MECHANIC_SKILL_CATEGORIES.includes(s));

  const cleanVehicles = Array.from(
    new Set((Array.isArray(vehicleTypes) ? vehicleTypes : []).map((v) => String(v).trim()))
  ).filter((v) => MECHANIC_VEHICLE_TYPE_OPTIONS.includes(v));

  const cleanCategories = Array.from(
    new Set(
      (Array.isArray(breakdownCategories) ? breakdownCategories : []).map((c) => String(c).trim())
    )
  ).filter((c) => MECHANIC_BREAKDOWN_CATEGORY_OPTIONS.includes(c));

  if (cleanSkills.length === 0) {
    return { valid: false, error: 'Please select at least one mechanical skill.' };
  }
  if (cleanVehicles.length === 0) {
    return { valid: false, error: 'Please select at least one supported vehicle type.' };
  }

  return {
    valid: true,
    error: null,
    cleaned: {
      skills: cleanSkills,
      vehicleTypes: cleanVehicles,
      breakdownCategories: cleanCategories,
    },
  };
}

const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateWorkingHoursSchedule(schedule = []) {
  if (!Array.isArray(schedule) || schedule.length !== 7) {
    return { valid: false, error: 'Weekly schedule must include all 7 days (Monday to Sunday).' };
  }

  const cleaned = [];
  for (const day of DAYS_OF_WEEK) {
    const entry = schedule.find((s) => s?.day === day);
    if (!entry) {
      return { valid: false, error: `Missing schedule entry for ${day}.` };
    }
    if (!entry.enabled) {
      cleaned.push({ day, enabled: false, open_time: '', close_time: '' });
      continue;
    }
    const open = String(entry.open_time || '').trim();
    const close = String(entry.close_time || '').trim();
    if (!TIME_24H_REGEX.test(open) || !TIME_24H_REGEX.test(close)) {
      return {
        valid: false,
        error: `${day}: opening and closing times must use valid 24-hour HH:MM format.`,
      };
    }
    if (close <= open) {
      return {
        valid: false,
        error: `${day}: closing time must be later than opening time (overnight schedules are not supported).`,
      };
    }
    cleaned.push({ day, enabled: true, open_time: open, close_time: close });
  }

  return { valid: true, error: null, cleaned };
}

export function validateServiceAreaConfig({
  primary_district = '',
  primary_city = '',
  additional_areas = [],
  service_radius_km = 15,
} = {}) {
  const district = String(primary_district).trim();
  if (!SRI_LANKAN_DISTRICTS.includes(district)) {
    return { valid: false, error: 'Please select a valid primary Sri Lankan district.' };
  }

  const city = String(primary_city).trim();
  if (city.length < 2 || city.length > 100) {
    return { valid: false, error: 'Primary city must be between 2 and 100 characters.' };
  }

  const radiusNum = Number(service_radius_km);
  if (!Number.isFinite(radiusNum) || radiusNum < 1 || radiusNum > 200) {
    return { valid: false, error: 'Service radius must be between 1 and 200 km.' };
  }

  const seenLower = new Set();
  const dedupedAreas = [];
  for (const raw of Array.isArray(additional_areas) ? additional_areas : []) {
    const clean = String(raw ?? '').trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seenLower.has(lower)) {
      return { valid: false, error: `Duplicate additional service area: "${clean}".` };
    }
    seenLower.add(lower);
    dedupedAreas.push(clean);
  }

  if (dedupedAreas.length > 15) {
    return { valid: false, error: 'You can list up to 15 additional service areas.' };
  }

  return {
    valid: true,
    error: null,
    cleaned: {
      primary_district: district,
      primary_city: city,
      additional_areas: dedupedAreas,
      service_radius_km: Math.round(radiusNum),
    },
  };
}

export function validatePasswordChangeInputs({
  currentPassword = '',
  newPassword = '',
  confirmPassword = '',
} = {}) {
  const errors = {};
  if (!currentPassword) {
    errors.currentPassword = 'Current password is required.';
  }
  if (!newPassword || newPassword.length < 8) {
    errors.newPassword = 'New password must be at least 8 characters long.';
  } else if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    errors.newPassword = 'New password must include at least one letter and one number.';
  } else if (currentPassword && newPassword === currentPassword) {
    errors.newPassword = 'New password must differ from your current password.';
  }
  if (confirmPassword !== newPassword) {
    errors.confirmPassword = 'Password confirmation does not match.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function normalizeSupportTicketStatus(rawStatus) {
  const key = String(rawStatus || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (MECHANIC_SUPPORT_STATUSES.includes(key)) return key;
  return 'unknown';
}

export function getSupportTicketStatusLabel(rawStatus) {
  const st = normalizeSupportTicketStatus(rawStatus);
  return MECHANIC_SUPPORT_STATUS_LABELS[st] || 'Unknown';
}

export function computeSupportTicketSummary(tickets = []) {
  const list = Array.isArray(tickets) ? tickets : [];
  let open = 0;
  let inProgress = 0;
  let resolved = 0;
  let closed = 0;

  list.forEach((t) => {
    const st = normalizeSupportTicketStatus(t?.status);
    if (st === 'open') open += 1;
    else if (st === 'in_progress' || st === 'awaiting_response') inProgress += 1;
    else if (st === 'resolved') resolved += 1;
    else if (st === 'closed') closed += 1;
  });

  return {
    total: list.length,
    open,
    inProgress,
    resolved,
    closed,
  };
}

export function validateSupportTicketCreate({ subject, category, priority, description } = {}) {
  const cleanSubject = String(subject ?? '').trim();
  if (cleanSubject.length < 5 || cleanSubject.length > 150) {
    return { valid: false, error: 'Subject must be between 5 and 150 characters.' };
  }
  if (!MECHANIC_SUPPORT_CATEGORIES.includes(category)) {
    return { valid: false, error: 'Please select a valid support category.' };
  }
  if (!MECHANIC_SUPPORT_PRIORITIES.includes(priority)) {
    return { valid: false, error: 'Please select a valid priority level.' };
  }
  const cleanDesc = String(description ?? '').trim();
  if (cleanDesc.length < 10 || cleanDesc.length > 2000) {
    return { valid: false, error: 'Description must be between 10 and 2000 characters.' };
  }

  return {
    valid: true,
    error: null,
    cleaned: {
      subject: cleanSubject,
      category,
      priority,
      description: cleanDesc,
    },
  };
}

export function validateTicketReplyPayload(rawMessage) {
  const text = String(rawMessage ?? '').trim();
  if (text.length < 5 || text.length > 2000) {
    return { valid: false, text, error: 'Reply message must be between 5 and 2000 characters.' };
  }
  return { valid: true, text, error: null };
}

export function filterAndSortSupportTickets(tickets = [], options = {}) {
  const {
    q = '',
    category = 'all',
    status = 'all',
    priority = 'all',
    fromDate = '',
    toDate = '',
    sort = 'newest',
  } = options;

  const rangeCheck = validateDateRangeFilter(fromDate, toDate);
  if (!rangeCheck.valid) return [];

  const term = String(q || '').trim().toLowerCase();
  const filtered = (Array.isArray(tickets) ? tickets : []).filter((t) => {
    if (category !== 'all' && t?.category !== category) return false;
    if (status !== 'all' && normalizeSupportTicketStatus(t?.status) !== status) return false;
    if (priority !== 'all' && t?.priority !== priority) return false;
    if (rangeCheck.from || rangeCheck.to) {
      if (!isTimestampWithinColomboDateRange(t?.created_at, rangeCheck.from, rangeCheck.to)) {
        return false;
      }
    }
    if (!term) return true;
    const hay = [t?.reference_no, t?.id, t?.subject, t?.category, t?.message]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(term);
  });

  const toMs = (ts) => {
    if (!ts) return null;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? null : ms;
  };

  return [...filtered].sort((a, b) => {
    const idTie = String(a?.id || '').localeCompare(String(b?.id || ''));
    if (sort === 'oldest') {
      const ma = toMs(a?.created_at);
      const mb = toMs(b?.created_at);
      if (ma === null && mb === null) return idTie;
      if (ma === null) return 1;
      if (mb === null) return -1;
      return ma - mb || idTie;
    }
    if (sort === 'updated_desc') {
      const ma = toMs(a?.updated_at || a?.created_at);
      const mb = toMs(b?.updated_at || b?.created_at);
      if (ma === null && mb === null) return idTie;
      if (ma === null) return 1;
      if (mb === null) return -1;
      return mb - ma || idTie;
    }
    const ma = toMs(a?.created_at);
    const mb = toMs(b?.created_at);
    if (ma === null && mb === null) return idTie;
    if (ma === null) return 1;
    if (mb === null) return -1;
    return mb - ma || idTie;
  });
}

export function executeSupportTicketMutation(
  tickets = [],
  action,
  sessionKey = 'guest',
  nowIso = new Date().toISOString()
) {
  const list = Array.isArray(tickets) ? tickets : [];

  switch (action?.type) {
    case 'CREATE_TICKET': {
      const check = validateSupportTicketCreate(action.payload);
      if (!check.valid) return { tickets: list, result: { error: check.error } };

      const duplicate = list.some(
        (t) =>
          t.owner_session_key === sessionKey &&
          t.subject === check.cleaned.subject &&
          t.message === check.cleaned.description &&
          normalizeSupportTicketStatus(t.status) !== 'closed'
      );
      if (duplicate) {
        return {
          tickets: list,
          result: { error: 'An identical open support ticket already exists in this session.' },
        };
      }

      const ticketId = action.ticketId || `demo-mtkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const refNo = action.referenceNo || `MC-TKT-${String(list.length + 101)}`;
      const newTicket = {
        id: ticketId,
        reference_no: refNo,
        owner_session_key: sessionKey,
        subject: check.cleaned.subject,
        category: check.cleaned.category,
        priority: check.cleaned.priority,
        message: check.cleaned.description,
        status: 'open',
        messages: [],
        created_at: nowIso,
        updated_at: nowIso,
        closed_at: null,
      };
      return { tickets: [newTicket, ...list], result: { success: true, ticket: newTicket } };
    }

    case 'REPLY_TICKET': {
      const idx = list.findIndex((t) => t.id === action.ticketId);
      if (idx === -1) {
        return { tickets: list, result: { error: 'Support ticket not found.' } };
      }
      const ticket = list[idx];
      if (ticket.owner_session_key && ticket.owner_session_key !== sessionKey) {
        return { tickets: list, result: { error: 'You are not authorised to reply to this ticket.' } };
      }
      const st = normalizeSupportTicketStatus(ticket.status);
      if (st === 'closed' || st === 'unknown') {
        return { tickets: list, result: { error: 'Closed support tickets cannot receive replies.' } };
      }
      const check = validateTicketReplyPayload(action.message);
      if (!check.valid) return { tickets: list, result: { error: check.error } };

      const replyItem = {
        id: action.messageId || `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender_role: 'Mechanic',
        message: check.text,
        created_at: nowIso,
      };

      const nextStatus = st === 'resolved' ? 'open' : st;
      const updated = {
        ...ticket,
        status: nextStatus,
        messages: [...(Array.isArray(ticket.messages) ? ticket.messages : []), replyItem],
        updated_at: nowIso,
      };
      return {
        tickets: list.map((t, i) => (i === idx ? updated : t)),
        result: { success: true, ticket: updated, message: replyItem },
      };
    }

    case 'CLOSE_TICKET': {
      const idx = list.findIndex((t) => t.id === action.ticketId);
      if (idx === -1) {
        return { tickets: list, result: { error: 'Support ticket not found.' } };
      }
      const ticket = list[idx];
      if (ticket.owner_session_key && ticket.owner_session_key !== sessionKey) {
        return { tickets: list, result: { error: 'You are not authorised to close this ticket.' } };
      }
      const st = normalizeSupportTicketStatus(ticket.status);
      if (st === 'closed') {
        return { tickets: list, result: { error: 'This support ticket is already closed.' } };
      }
      if (st === 'unknown') {
        return { tickets: list, result: { error: 'Ticket status is invalid.' } };
      }
      const updated = {
        ...ticket,
        status: 'closed',
        closed_at: nowIso,
        updated_at: nowIso,
      };
      return {
        tickets: list.map((t, i) => (i === idx ? updated : t)),
        result: { success: true, ticket: updated },
      };
    }

    default:
      return { tickets: list, result: { error: 'Unsupported support ticket action.' } };
  }
}

export function filterMechanicFaqs(faqs = MECHANIC_FAQ_ITEMS, { q = '', category = 'all' } = {}) {
  const term = String(q || '').trim().toLowerCase();
  return (Array.isArray(faqs) ? faqs : []).filter((item) => {
    if (category !== 'all' && item?.category !== category) return false;
    if (!term) return true;
    const hay = [item?.question, item?.answer, item?.category]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(term);
  });
}

export function buildPersonalProfilePatchPayload(values = {}) {
  const fullName = String(values.full_name ?? '').trim();
  const cleanPhone = String(values.phone ?? '').trim().replace(/\s+/g, '');
  const address = String(values.address ?? '').trim();
  const district = String(values.district ?? '').trim();
  const city = String(values.city ?? '').trim();
  const postalCode = String(values.postal_code ?? '').trim();

  return {
    full_name: fullName,
    phone: cleanPhone,
    address: address || null,
    district: district || null,
    city: city || null,
    postal_code: postalCode || null,
  };
}

export function buildProfessionalProfilePatchPayload(values = {}) {
  const title = String(values.professional_title ?? '').trim();
  const expRaw = String(values.experience_years ?? '').trim();
  const expNum = Number(expRaw);
  const bio = String(values.bio ?? '').trim();
  const qualifications = String(values.qualifications ?? '').trim();

  return {
    professional_title: title,
    experience_years: Number.isInteger(expNum) ? expNum : expRaw,
    bio: bio || null,
    qualifications: qualifications || null,
  };
}

export function normalizeMechanicProfileResponse(apiProfile, fallbackUser = null) {
  if (!apiProfile || typeof apiProfile !== 'object') return null;
  return {
    provider_id: apiProfile.provider_id || null,
    full_name: apiProfile.full_name || fallbackUser?.name || '',
    email: apiProfile.email || fallbackUser?.email || '',
    phone: apiProfile.phone || '',
    address: apiProfile.address || '',
    district: apiProfile.district || '',
    city: apiProfile.city || '',
    postal_code: apiProfile.postal_code || '',
    has_avatar: Boolean(apiProfile.has_avatar),
    avatar_updated_at: apiProfile.avatar_updated_at || null,
    updated_at: apiProfile.updated_at || null,
  };
}

export function normalizeMechanicProfessionalResponse(apiProf) {
  if (!apiProf || typeof apiProf !== 'object') return null;
  return {
    professional_title: apiProf.professional_title || '',
    experience_years:
      apiProf.experience_years !== null && apiProf.experience_years !== undefined
        ? apiProf.experience_years
        : '',
    bio: apiProf.bio || '',
    qualifications: apiProf.qualifications || '',
    is_self_declared: true,
    professional_updated_at: apiProf.professional_updated_at || null,
  };
}

export function normalizeMechanicApiError(err, fallbackMessage = 'Request failed.') {
  const data = err?.response?.data;
  const fieldErrors = {};
  if (data?.errors && typeof data.errors === 'object') {
    for (const [key, val] of Object.entries(data.errors)) {
      if (Array.isArray(val) && val.length > 0) {
        fieldErrors[key] = String(val[0]);
      } else if (typeof val === 'string') {
        fieldErrors[key] = val;
      }
    }
  }
  return {
    message: data?.message || err?.message || fallbackMessage,
    fieldErrors,
    status: err?.response?.status || null,
  };
}

export function normalizeMechanicPreferencesResponse(apiPrefs) {
  if (!apiPrefs || typeof apiPrefs !== 'object') {
    return {
      skills: [],
      supported_vehicle_types: [],
      supported_breakdown_categories: [],
      is_configured: false,
      preferences_updated_at: null,
    };
  }
  return {
    skills: Array.isArray(apiPrefs.skills) ? apiPrefs.skills : [],
    supported_vehicle_types: Array.isArray(apiPrefs.supported_vehicle_types)
      ? apiPrefs.supported_vehicle_types
      : [],
    supported_breakdown_categories: Array.isArray(apiPrefs.supported_breakdown_categories)
      ? apiPrefs.supported_breakdown_categories
      : [],
    is_configured: Boolean(apiPrefs.is_configured),
    preferences_updated_at: apiPrefs.preferences_updated_at || null,
  };
}

export function normalizeMechanicWorkingHoursResponse(apiHours) {
  const list = Array.isArray(apiHours?.working_hours) ? apiHours.working_hours : [];
  return {
    working_hours: list.length === 7 ? list : [],
    timezone: apiHours?.timezone || 'Asia/Colombo',
    is_configured: Boolean(apiHours?.is_configured && list.length === 7),
    working_hours_updated_at: apiHours?.working_hours_updated_at || null,
  };
}

export function normalizeMechanicServiceAreasResponse(apiArea) {
  if (!apiArea || typeof apiArea !== 'object') {
    return {
      primary_district: '',
      primary_city: '',
      additional_areas: [],
      service_radius_km: 15,
      is_configured: false,
      service_areas_updated_at: null,
    };
  }
  return {
    primary_district: apiArea.primary_district || '',
    primary_city: apiArea.primary_city || '',
    additional_areas: Array.isArray(apiArea.additional_areas) ? apiArea.additional_areas : [],
    service_radius_km:
      apiArea.service_radius_km !== null && apiArea.service_radius_km !== undefined
        ? Number(apiArea.service_radius_km)
        : 15,
    is_configured: Boolean(apiArea.is_configured),
    service_areas_updated_at: apiArea.service_areas_updated_at || null,
  };
}

export function normalizeMechanicAvailabilityResponse(apiAvail) {
  if (!apiAvail || typeof apiAvail !== 'object') {
    return {
      availability: null,
      is_configured: false,
      availability_updated_at: null,
      active_job_check_known: false,
      has_active_job: false,
      can_set_available: false,
      restriction_reason: null,
    };
  }
  return {
    availability: apiAvail.availability || null,
    is_configured: Boolean(apiAvail.is_configured),
    availability_updated_at: apiAvail.availability_updated_at || null,
    active_job_check_known: Boolean(apiAvail.active_job_check_known),
    has_active_job: Boolean(apiAvail.has_active_job),
    can_set_available: Boolean(apiAvail.can_set_available),
    restriction_reason: apiAvail.restriction_reason || null,
  };
}

export function normalizeSupportTicketMessage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const message = String(raw.message ?? raw.text ?? '').trim();
  if (!id || !message) return null;
  return {
    id,
    sender_role: String(raw.sender_role || 'Mechanic'),
    sender_name: String(raw.sender_name || raw.sender_role || 'Mechanic'),
    message,
    created_at: raw.created_at || null,
    updated_at: raw.updated_at || null,
  };
}

export function normalizeSupportTicketPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || raw.doc_id || '').trim();
  if (!id) return null;
  const status = normalizeSupportTicketStatus(raw.status);
  const messages = Array.isArray(raw.messages)
    ? raw.messages.map(normalizeSupportTicketMessage).filter(Boolean)
    : [];
  const description = String(raw.description ?? raw.message ?? '');

  return {
    ...raw,
    id,
    reference_no: String(raw.reference_no || raw.ticket_reference || id),
    subject: String(raw.subject || ''),
    category: String(raw.category || 'Other'),
    priority: String(raw.priority || 'Medium'),
    description,
    message: description,
    status,
    can_reply: typeof raw.can_reply === 'boolean'
      ? raw.can_reply
      : ['open', 'in_progress', 'awaiting_response'].includes(status),
    can_close: typeof raw.can_close === 'boolean'
      ? raw.can_close
      : ['open', 'in_progress', 'awaiting_response', 'resolved'].includes(status),
    messages,
    messages_has_more: Boolean(raw.messages_has_more),
    created_at: raw.created_at || null,
    updated_at: raw.updated_at || null,
    resolved_at: raw.resolved_at || null,
    closed_at: raw.closed_at || null,
  };
}

export function normalizeSupportTicketSummaryResponse(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      total_tickets: null,
      open_tickets: null,
      in_progress_tickets: null,
      awaiting_response_tickets: null,
      in_progress_grouped: null,
      resolved_tickets: null,
      closed_tickets: null,
      total_available: false,
      is_truncated: false,
    };
  }
  const isTruncated = Boolean(raw.is_truncated);
  const totalAvailable = Boolean(raw.total_available) && !isTruncated;
  if (!totalAvailable) {
    return {
      total_tickets: null,
      open_tickets: null,
      in_progress_tickets: null,
      awaiting_response_tickets: null,
      in_progress_grouped: null,
      resolved_tickets: null,
      closed_tickets: null,
      total_available: false,
      is_truncated: isTruncated,
    };
  }
  const inProgress = typeof raw.in_progress_tickets === 'number' ? raw.in_progress_tickets : 0;
  const awaiting = typeof raw.awaiting_response_tickets === 'number' ? raw.awaiting_response_tickets : 0;
  return {
    total_tickets: typeof raw.total_tickets === 'number' ? raw.total_tickets : 0,
    open_tickets: typeof raw.open_tickets === 'number' ? raw.open_tickets : 0,
    in_progress_tickets: inProgress,
    awaiting_response_tickets: awaiting,
    in_progress_grouped: typeof raw.in_progress_grouped === 'number' ? raw.in_progress_grouped : inProgress + awaiting,
    resolved_tickets: typeof raw.resolved_tickets === 'number' ? raw.resolved_tickets : 0,
    closed_tickets: typeof raw.closed_tickets === 'number' ? raw.closed_tickets : 0,
    total_available: true,
    is_truncated: false,
  };
}

export function normalizeSupportTicketsApiResponse(data) {
  if (!data || typeof data !== 'object') {
    return {
      tickets: [],
      total: null,
      total_available: false,
      is_truncated: false,
      has_more: false,
      next_cursor: null,
      summary: normalizeSupportTicketSummaryResponse(null),
    };
  }
  const tickets = Array.isArray(data.tickets)
    ? data.tickets.map(normalizeSupportTicketPayload).filter(Boolean)
    : [];
  const summary = normalizeSupportTicketSummaryResponse(data.summary);
  const isTruncated = Boolean(data.is_truncated) || summary.is_truncated;
  const totalAvailable = Boolean(data.total_available) && !isTruncated;

  return {
    tickets,
    total: totalAvailable && typeof data.total === 'number' ? data.total : null,
    total_available: totalAvailable,
    is_truncated: isTruncated,
    has_more: Boolean(data.has_more),
    next_cursor: data.next_cursor || null,
    summary,
  };
}

export function buildSupportTicketCreatePayload(input = {}) {
  const check = validateSupportTicketCreate(input);
  if (!check.valid) {
    return { valid: false, payload: null, error: check.error };
  }
  return { valid: true, payload: check.cleaned, error: null };
}

export function buildSupportTicketReplyPayload(message) {
  const check = validateTicketReplyPayload(message);
  if (!check.valid) {
    return { valid: false, payload: null, error: check.error };
  }
  return { valid: true, payload: { message: check.text }, error: null };
}

export function normalizeMechanicDashboardResponse(rawDashboard) {
  if (!rawDashboard || typeof rawDashboard !== 'object') {
    return null;
  }
  const active = rawDashboard.active_jobs || {};
  const history = rawDashboard.job_history || {};
  const rating = rawDashboard.rating_summary || {};
  const support = rawDashboard.support_summary || {};
  const reqs = rawDashboard.assistance_requests || {};

  const activeTotalAvailable = Boolean(active.total_available) && !active.is_truncated;
  const historyTotalAvailable = Boolean(history.total_available) && !history.is_truncated;
  const ratingTotalAvailable = Boolean(rating.total_available) && !rating.is_truncated;
  const supportTotalAvailable = Boolean(support.total_available) && !support.is_truncated;

  return {
    profile: rawDashboard.profile || { available: false },
    availability: rawDashboard.availability || { available: false, status: null, is_configured: false },
    assistance_requests: {
      available: Boolean(reqs.available),
      visibility_available: Boolean(reqs.visibility_available),
      new_requests_count: reqs.visibility_available && typeof reqs.new_requests_count === 'number'
        ? reqs.new_requests_count
        : null,
      reason: reqs.reason || 'Pending request discovery is scheduled for Phase 17.',
    },
    active_jobs: {
      available: Boolean(active.available),
      active_jobs_count: activeTotalAvailable && typeof active.active_jobs_count === 'number'
        ? active.active_jobs_count
        : null,
      total_available: activeTotalAvailable,
      has_multiple_active_jobs: Boolean(active.has_multiple_active_jobs),
      is_truncated: Boolean(active.is_truncated),
      preview: Array.isArray(active.preview) ? active.preview : [],
    },
    job_history: {
      available: Boolean(history.available),
      completed_jobs_count: historyTotalAvailable && typeof history.completed_jobs_count === 'number'
        ? history.completed_jobs_count
        : null,
      cancelled_jobs_count: historyTotalAvailable && typeof history.cancelled_jobs_count === 'number'
        ? history.cancelled_jobs_count
        : null,
      total_available: historyTotalAvailable,
      is_truncated: Boolean(history.is_truncated),
    },
    rating_summary: {
      available: Boolean(rating.available),
      total_reviews: ratingTotalAvailable && typeof rating.total_reviews === 'number'
        ? rating.total_reviews
        : null,
      average_rating: ratingTotalAvailable && typeof rating.average_rating === 'number'
        ? Math.round(rating.average_rating * 10) / 10
        : null,
      rating_distribution: ratingTotalAvailable ? rating.rating_distribution || null : null,
      total_available: ratingTotalAvailable,
      is_truncated: Boolean(rating.is_truncated),
    },
    support_summary: {
      available: Boolean(support.available),
      total_tickets: supportTotalAvailable && typeof support.total_tickets === 'number'
        ? support.total_tickets
        : null,
      open_tickets: supportTotalAvailable && typeof support.open_tickets === 'number'
        ? support.open_tickets
        : null,
      total_available: supportTotalAvailable,
      is_truncated: Boolean(support.is_truncated),
    },
    capabilities: rawDashboard.capabilities || {
      pending_requests_dispatch: false,
      live_tracking: false,
      maps_integration: false,
      notifications: false,
    },
  };
}

export function normalizeMechanicRecentActivitiesResponse(data) {
  if (!data || typeof data !== 'object') {
    return {
      activities: [],
      total_returned: 0,
      is_complete: false,
      incomplete_sources: ['dashboard'],
    };
  }
  const activities = Array.isArray(data.activities)
    ? data.activities
        .filter((a) => a && typeof a === 'object' && a.event_id && a.occurred_at)
        .map((a) => ({
          event_id: String(a.event_id),
          event_type: String(a.event_type || 'activity'),
          title: String(a.title || 'Mechanic Activity'),
          description: String(a.description || ''),
          status: String(a.status || ''),
          occurred_at: String(a.occurred_at),
          resource_type: String(a.resource_type || ''),
          resource_id: String(a.resource_id || ''),
          target_path: typeof a.target_path === 'string' && a.target_path.startsWith('/mechanic/')
            ? a.target_path
            : '/mechanic/dashboard',
        }))
    : [];

  return {
    activities,
    total_returned: activities.length,
    is_complete: Boolean(data.is_complete),
    incomplete_sources: Array.isArray(data.incomplete_sources) ? data.incomplete_sources : [],
  };
}
