export const MECHANIC_JOB_STATUS_LABELS = {
  pending: 'Pending',
  accepted: 'Accepted',
  en_route: 'Mechanic En Route',
  arrived: 'Arrived',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  unknown: 'Unknown',
};

export const ACTIVE_JOB_STATUSES = ['accepted', 'en_route', 'arrived', 'in_progress'];
export const TERMINAL_JOB_STATUSES = ['completed', 'cancelled', 'rejected'];
export const CANCELLABLE_JOB_STATUSES = ['accepted', 'en_route'];

export const JOB_LIFECYCLE_STAGES = [
  { key: 'accepted', label: 'Accepted', timestampField: 'accepted_at' },
  { key: 'en_route', label: 'En Route', timestampField: 'en_route_at' },
  { key: 'arrived', label: 'Arrived', timestampField: 'arrived_at' },
  { key: 'in_progress', label: 'In Progress', timestampField: 'started_at' },
  { key: 'completed', label: 'Completed', timestampField: 'completed_at' },
];

export const ALLOWED_JOB_TRANSITIONS = {
  accepted: ['en_route', 'cancelled'],
  en_route: ['arrived', 'cancelled'],
  arrived: ['in_progress'],
  in_progress: ['completed'],
};

export const MECHANIC_JOB_CANCELLATION_REASONS = [
  'Unable to attend',
  'Vehicle outside supported service scope',
  'Mechanical issue beyond available skills',
  'Unexpected personal or equipment problem',
  'Other',
];

export const MAX_MONETARY_AMOUNT = 10000000;

export function normalizeJobStatus(rawStatus) {
  const key = String(rawStatus || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  switch (key) {
    case 'pending':
    case 'submitted':
      return 'pending';
    case 'accepted':
    case 'mechanic_assigned':
    case 'assigned':
      return 'accepted';
    case 'en_route':
    case 'mechanic_en_route':
    case 'on_the_way':
      return 'en_route';
    case 'arrived':
      return 'arrived';
    case 'in_progress':
    case 'ongoing':
      return 'in_progress';
    case 'completed':
    case 'done':
      return 'completed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'rejected':
    case 'declined':
      return 'rejected';
    default:
      return 'unknown';
  }
}

export function formatAsiaColomboDateTime(input) {
  if (!input) return 'Not recorded';
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return 'Not recorded';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

export function validateJobStatusTransition(currentStatus, nextStatus) {
  const from = normalizeJobStatus(currentStatus);
  const to = normalizeJobStatus(nextStatus);

  if (from === 'unknown') {
    return { valid: false, error: 'Current job status is unknown and cannot be progressed.' };
  }
  if (TERMINAL_JOB_STATUSES.includes(from)) {
    return {
      valid: false,
      error: `Job is already in terminal status (${MECHANIC_JOB_STATUS_LABELS[from] || from}) and cannot be modified.`,
    };
  }
  if (to === 'unknown') {
    return { valid: false, error: 'Target job status is invalid.' };
  }
  const allowed = ALLOWED_JOB_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    if (to === 'cancelled' && (from === 'arrived' || from === 'in_progress')) {
      return {
        valid: false,
        error:
          'Cancellation is only permitted before arrival (Accepted or Mechanic En Route). Contact support if an on-site job cannot proceed.',
      };
    }
    return {
      valid: false,
      error: `Invalid status transition from ${MECHANIC_JOB_STATUS_LABELS[from] || from} to ${MECHANIC_JOB_STATUS_LABELS[to] || to}.`,
    };
  }

  return { valid: true, from, to };
}

export function validateRepairNote(rawNote) {
  const value = String(rawNote ?? '').trim();
  if (value.length < 5) {
    return { valid: false, value, error: 'Repair note must be at least 5 characters.' };
  }
  if (value.length > 1000) {
    return { valid: false, value, error: 'Repair note cannot exceed 1000 characters.' };
  }
  return { valid: true, value, error: null };
}

export function toCents(amount) {
  if (amount === null || amount === undefined || amount === '') return null;
  const num = typeof amount === 'number' ? amount : Number(String(amount).trim());
  if (!Number.isFinite(num) || Number.isNaN(num)) return NaN;
  return Math.round(num * 100);
}

export function fromCents(cents) {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return null;
  return Math.round(cents) / 100;
}

export function formatLkr(amount) {
  if (amount === null || amount === undefined || amount === '') return 'Unavailable';
  const num = Number(amount);
  if (!Number.isFinite(num) || Number.isNaN(num)) return 'Unavailable';
  return `LKR ${new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)}`;
}

export function validateRepairMaterial({ name, quantity, unit_price, description = '' }) {
  const cleanName = String(name ?? '').trim();
  if (cleanName.length < 2) {
    return { valid: false, error: 'Part or material name must be at least 2 characters.' };
  }
  if (cleanName.length > 120) {
    return { valid: false, error: 'Part or material name cannot exceed 120 characters.' };
  }

  const qtyNum = typeof quantity === 'number' ? quantity : Number(String(quantity ?? '').trim());
  if (!Number.isFinite(qtyNum) || Number.isNaN(qtyNum) || qtyNum <= 0 || qtyNum > 1000) {
    return { valid: false, error: 'Quantity must be a positive number between 1 and 1000.' };
  }

  const unitCents = toCents(unit_price);
  if (unitCents === null || Number.isNaN(unitCents) || unitCents < 0 || fromCents(unitCents) > MAX_MONETARY_AMOUNT) {
    return {
      valid: false,
      error: `Unit price must be a valid non-negative LKR amount up to ${MAX_MONETARY_AMOUNT.toLocaleString()}.`,
    };
  }

  const cleanDesc = String(description ?? '').trim();
  if (cleanDesc.length > 300) {
    return { valid: false, error: 'Material description cannot exceed 300 characters.' };
  }

  const lineCents = Math.round(qtyNum * unitCents);
  return {
    valid: true,
    material: {
      name: cleanName,
      quantity: Math.round(qtyNum * 100) / 100,
      unit_price: fromCents(unitCents),
      line_total: fromCents(lineCents),
      description: cleanDesc,
    },
  };
}

export function validateMonetaryInput(rawValue, label = 'Amount') {
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
    return { valid: true, value: null, cents: null };
  }
  const cents = toCents(rawValue);
  if (Number.isNaN(cents) || cents < 0 || fromCents(cents) > MAX_MONETARY_AMOUNT) {
    return {
      valid: false,
      error: `${label} must be a valid non-negative LKR amount up to ${MAX_MONETARY_AMOUNT.toLocaleString()}.`,
    };
  }
  return { valid: true, value: fromCents(cents), cents };
}

export function computeRepairCostSummary({
  materials = [],
  labourCharge = null,
  otherCharges = null,
  finalPrice = null,
} = {}) {
  const list = Array.isArray(materials) ? materials : [];
  let materialsCents = 0;
  list.forEach((m) => {
    const qty = Number(m?.quantity);
    const unitCents = toCents(m?.unit_price);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(unitCents) && unitCents >= 0) {
      materialsCents += Math.round(qty * unitCents);
    }
  });

  const labourCents = toCents(labourCharge);
  const otherCents = toCents(otherCharges);
  const hasLabour = labourCents !== null && Number.isFinite(labourCents) && labourCents >= 0;
  const hasOther = otherCents !== null && Number.isFinite(otherCents) && otherCents >= 0;
  const hasMaterials = list.length > 0;

  const hasAnyEstimateInput = hasMaterials || hasLabour || hasOther;
  const estimatedCents = hasAnyEstimateInput
    ? materialsCents + (hasLabour ? labourCents : 0) + (hasOther ? otherCents : 0)
    : null;

  const finalCents = toCents(finalPrice);
  const hasFinal = finalCents !== null && Number.isFinite(finalCents) && finalCents >= 0;

  return {
    materialsSubtotal: hasMaterials ? fromCents(materialsCents) : 0,
    labourCharge: hasLabour ? fromCents(labourCents) : null,
    otherCharges: hasOther ? fromCents(otherCents) : null,
    estimatedCost: estimatedCents !== null ? fromCents(estimatedCents) : null,
    finalCost: hasFinal ? fromCents(finalCents) : null,
  };
}

export function validateJobCompletionPayload({ finalSummary, finalCost }) {
  const cleanSummary = String(finalSummary ?? '').trim();
  if (cleanSummary.length < 10) {
    return { valid: false, error: 'Final repair summary must be at least 10 characters.' };
  }
  if (cleanSummary.length > 1000) {
    return { valid: false, error: 'Final repair summary cannot exceed 1000 characters.' };
  }

  const parsedCost = validateMonetaryInput(finalCost, 'Final repair cost');
  if (!parsedCost.valid || parsedCost.value === null) {
    return {
      valid: false,
      error: parsedCost.error || 'Please enter a valid non-negative final repair cost (0 or higher).',
    };
  }

  return {
    valid: true,
    finalSummary: cleanSummary,
    finalCost: parsedCost.value,
  };
}

export function validateJobCancellationPayload({ reason, otherText = '' }) {
  const cleanReason = String(reason ?? '').trim();
  if (!MECHANIC_JOB_CANCELLATION_REASONS.includes(cleanReason)) {
    return { valid: false, error: 'Please select a valid cancellation reason.' };
  }
  if (cleanReason === 'Other') {
    const cleanOther = String(otherText ?? '').trim();
    if (cleanOther.length < 5) {
      return { valid: false, error: 'Please provide at least 5 characters explaining the reason.' };
    }
    if (cleanOther.length > 500) {
      return { valid: false, error: 'Explanation cannot exceed 500 characters.' };
    }
    return { valid: true, finalReason: `Other: ${cleanOther}` };
  }
  return { valid: true, finalReason: cleanReason };
}

export function resolveJobByIdentifier(jobs = [], identifier = '') {
  const cleanId = String(identifier ?? '').trim();
  if (!cleanId || !Array.isArray(jobs)) return null;
  const byRequestId = jobs.filter((j) => j?.request_id === cleanId);
  if (byRequestId.length === 1) return byRequestId[0];
  if (byRequestId.length > 1) return null;
  const byId = jobs.filter((j) => j?.id === cleanId);
  if (byId.length === 1) return byId[0];
  return null;
}

export function syncAvailabilityAfterJobChange(currentAvailability, remainingActiveJobs = []) {
  const hasActive = remainingActiveJobs.some((j) =>
    ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(j?.status))
  );
  if (hasActive) {
    return currentAvailability === 'offline' ? 'offline' : 'busy';
  }
  if (currentAvailability === 'offline') {
    return 'offline';
  }
  if (currentAvailability === 'busy') {
    return 'available';
  }
  return currentAvailability || 'available';
}

function findActiveJobIndex(activeJobs, jobOrRequestId) {
  return activeJobs.findIndex((j) => j.id === jobOrRequestId || j.request_id === jobOrRequestId);
}

/**
 * Pure deterministic reducer/executor for Mechanic demonstration job state.
 * Validates against the latest state to prevent duplicate actions and stale mutations.
 */
export function executeMechanicJobMutation(state, action, nowIso = new Date().toISOString()) {
  const {
    availability = 'available',
    assistanceRequests = [],
    activeJobs = [],
    completedJobs = [],
    cancelledJobs = [],
  } = state;

  switch (action.type) {
    case 'SET_AVAILABILITY': {
      const next = action.availability;
      if (!['available', 'busy', 'offline'].includes(next)) {
        return { state, result: { error: 'Invalid availability option.' } };
      }
      const hasActive = activeJobs.some((j) =>
        ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(j.status))
      );
      if (hasActive && next === 'available') {
        return {
          state,
          result: {
            error:
              'Single-active-job demonstration policy: availability cannot be set to Available while an active job is in progress.',
          },
        };
      }
      return { state: { ...state, availability: next }, result: { success: true } };
    }

    case 'ACCEPT_REQUEST': {
      const target = assistanceRequests.find((r) => r.id === action.requestId);
      if (!target) {
        return { state, result: { error: 'Assistance request not found in this demonstration session.' } };
      }
      if (normalizeJobStatus(target.status) !== 'pending') {
        return { state, result: { error: 'Only pending requests can be accepted.' } };
      }
      const hasExistingActive = activeJobs.some((j) =>
        ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(j.status))
      );
      if (hasExistingActive) {
        return {
          state,
          result: {
            error:
              'Single-active-job demonstration policy: you already have an active job in progress. Complete or manage it on Active Jobs first.',
            activeJobConflict: true,
          },
        };
      }
      if (activeJobs.some((j) => j.request_id === target.id)) {
        return { state, result: { error: 'An active job already exists for this request.' } };
      }

      const nextHistory = [
        ...(Array.isArray(target.status_history) ? target.status_history : []),
        {
          status: 'accepted',
          previous_status: 'pending',
          timestamp: nowIso,
          actor_role: 'Mechanic',
        },
      ];

      const updatedRequest = {
        ...target,
        status: 'accepted',
        accepted_at: nowIso,
        updated_at: nowIso,
        status_history: nextHistory,
      };

      const derivedJob = {
        id: `demo-job-${target.id}`,
        request_id: target.id,
        reference_no: target.reference_no || target.id,
        customer_display_name: target.owner_display_name,
        contact_phone: target.contact_phone || null,
        vehicle_snapshot: target.vehicle_snapshot,
        vehicle_condition: target.vehicle_condition || null,
        urgency: target.urgency || null,
        breakdown_category: target.breakdown_category,
        breakdown_description: target.breakdown_description,
        breakdown_image: target.breakdown_image || null,
        location_summary: target.location_summary,
        location_details: target.location_details || null,
        status: 'accepted',
        accepted_at: nowIso,
        status_history: nextHistory,
        repair_notes: [],
        materials: [],
        labour_charge: null,
        other_charges: null,
        estimated_price: null,
        final_price: null,
        currency: 'LKR',
        created_at: target.created_at || nowIso,
        updated_at: nowIso,
      };

      const nextActiveJobs = [derivedJob, ...activeJobs];
      const nextAvailability = syncAvailabilityAfterJobChange(availability, nextActiveJobs);

      return {
        state: {
          ...state,
          availability: nextAvailability,
          assistanceRequests: assistanceRequests.map((r) => (r.id === target.id ? updatedRequest : r)),
          activeJobs: nextActiveJobs,
        },
        result: { success: true, request: updatedRequest, job: derivedJob },
      };
    }

    case 'PROGRESS_JOB_STATUS': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      const check = validateJobStatusTransition(job.status, action.nextStatus);
      if (!check.valid) {
        return { state, result: { error: check.error } };
      }
      if (check.to === 'completed' || check.to === 'cancelled') {
        return { state, result: { error: 'Use the dedicated completion or cancellation confirmation flow.' } };
      }

      const stageTimestampField =
        check.to === 'en_route'
          ? 'en_route_at'
          : check.to === 'arrived'
            ? 'arrived_at'
            : check.to === 'in_progress'
              ? 'started_at'
              : null;

      const nextHistory = [
        ...(Array.isArray(job.status_history) ? job.status_history : []),
        {
          status: check.to,
          previous_status: check.from,
          timestamp: nowIso,
          actor_role: 'Mechanic',
          ...(action.note ? { note: String(action.note).trim() } : {}),
        },
      ];

      const updatedJob = {
        ...job,
        status: check.to,
        ...(stageTimestampField ? { [stageTimestampField]: nowIso } : {}),
        updated_at: nowIso,
        status_history: nextHistory,
      };

      const nextActiveJobs = activeJobs.map((j, i) => (i === idx ? updatedJob : j));
      const nextRequests = assistanceRequests.map((r) =>
        r.id === job.request_id
          ? {
              ...r,
              status: check.to,
              ...(stageTimestampField ? { [stageTimestampField]: nowIso } : {}),
              updated_at: nowIso,
              status_history: nextHistory,
            }
          : r
      );

      return {
        state: {
          ...state,
          activeJobs: nextActiveJobs,
          assistanceRequests: nextRequests,
        },
        result: { success: true, job: updatedJob },
      };
    }

    case 'ADD_REPAIR_NOTE': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      if (!ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(job.status))) {
        return { state, result: { error: 'Repair notes cannot be added to a terminal or unknown-status job.' } };
      }
      const check = validateRepairNote(action.note);
      if (!check.valid) {
        return { state, result: { error: check.error } };
      }
      const noteItem = {
        id: action.noteId || `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        request_id: job.request_id,
        note: check.value,
        created_at: nowIso,
        updated_at: nowIso,
      };
      const updatedJob = {
        ...job,
        repair_notes: [...(Array.isArray(job.repair_notes) ? job.repair_notes : []), noteItem],
        updated_at: nowIso,
      };
      return {
        state: { ...state, activeJobs: activeJobs.map((j, i) => (i === idx ? updatedJob : j)) },
        result: { success: true, note: noteItem, job: updatedJob },
      };
    }

    case 'UPDATE_REPAIR_NOTE': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      if (!ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(job.status))) {
        return { state, result: { error: 'Repair notes cannot be edited on a terminal job.' } };
      }
      const check = validateRepairNote(action.note);
      if (!check.valid) {
        return { state, result: { error: check.error } };
      }
      const existingNotes = Array.isArray(job.repair_notes) ? job.repair_notes : [];
      if (!existingNotes.some((n) => n.id === action.noteId)) {
        return { state, result: { error: 'Repair note not found.' } };
      }
      const updatedJob = {
        ...job,
        repair_notes: existingNotes.map((n) =>
          n.id === action.noteId ? { ...n, note: check.value, updated_at: nowIso } : n
        ),
        updated_at: nowIso,
      };
      return {
        state: { ...state, activeJobs: activeJobs.map((j, i) => (i === idx ? updatedJob : j)) },
        result: { success: true, job: updatedJob },
      };
    }

    case 'REMOVE_REPAIR_NOTE': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      if (!ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(job.status))) {
        return { state, result: { error: 'Repair notes cannot be removed on a terminal job.' } };
      }
      const updatedJob = {
        ...job,
        repair_notes: (Array.isArray(job.repair_notes) ? job.repair_notes : []).filter(
          (n) => n.id !== action.noteId
        ),
        updated_at: nowIso,
      };
      return {
        state: { ...state, activeJobs: activeJobs.map((j, i) => (i === idx ? updatedJob : j)) },
        result: { success: true, job: updatedJob },
      };
    }

    case 'UPSERT_MATERIAL': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      if (!ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(job.status))) {
        return { state, result: { error: 'Materials cannot be modified on a terminal job.' } };
      }
      const check = validateRepairMaterial(action.material || {});
      if (!check.valid) {
        return { state, result: { error: check.error } };
      }
      const currentMaterials = Array.isArray(job.materials) ? job.materials : [];
      const matId =
        action.materialId || `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const exists = Boolean(action.materialId) && currentMaterials.some((m) => m.id === action.materialId);
      const nextMaterials = exists
        ? currentMaterials.map((m) => (m.id === action.materialId ? { id: matId, ...check.material } : m))
        : [...currentMaterials, { id: matId, ...check.material }];

      const costSummary = computeRepairCostSummary({
        materials: nextMaterials,
        labourCharge: job.labour_charge,
        otherCharges: job.other_charges,
        finalPrice: job.final_price,
      });

      const updatedJob = {
        ...job,
        materials: nextMaterials,
        estimated_price: costSummary.estimatedCost,
        updated_at: nowIso,
      };
      return {
        state: { ...state, activeJobs: activeJobs.map((j, i) => (i === idx ? updatedJob : j)) },
        result: { success: true, job: updatedJob },
      };
    }

    case 'REMOVE_MATERIAL': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      if (!ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(job.status))) {
        return { state, result: { error: 'Materials cannot be removed on a terminal job.' } };
      }
      const nextMaterials = (Array.isArray(job.materials) ? job.materials : []).filter(
        (m) => m.id !== action.materialId
      );
      const costSummary = computeRepairCostSummary({
        materials: nextMaterials,
        labourCharge: job.labour_charge,
        otherCharges: job.other_charges,
        finalPrice: job.final_price,
      });
      const updatedJob = {
        ...job,
        materials: nextMaterials,
        estimated_price: costSummary.estimatedCost,
        updated_at: nowIso,
      };
      return {
        state: { ...state, activeJobs: activeJobs.map((j, i) => (i === idx ? updatedJob : j)) },
        result: { success: true, job: updatedJob },
      };
    }

    case 'UPDATE_COST_CHARGES': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      if (!ACTIVE_JOB_STATUSES.includes(normalizeJobStatus(job.status))) {
        return { state, result: { error: 'Cost charges cannot be modified on a terminal job.' } };
      }
      const labourCheck = validateMonetaryInput(action.labourCharge, 'Labour charge');
      if (!labourCheck.valid) return { state, result: { error: labourCheck.error } };
      const otherCheck = validateMonetaryInput(action.otherCharges, 'Other charges');
      if (!otherCheck.valid) return { state, result: { error: otherCheck.error } };
      const finalCheck = validateMonetaryInput(action.finalPrice, 'Final repair cost');
      if (!finalCheck.valid) return { state, result: { error: finalCheck.error } };

      const costSummary = computeRepairCostSummary({
        materials: job.materials,
        labourCharge: labourCheck.value,
        otherCharges: otherCheck.value,
        finalPrice: finalCheck.value,
      });

      const updatedJob = {
        ...job,
        labour_charge: labourCheck.value,
        other_charges: otherCheck.value,
        estimated_price: costSummary.estimatedCost,
        final_price: finalCheck.value,
        updated_at: nowIso,
      };
      return {
        state: { ...state, activeJobs: activeJobs.map((j, i) => (i === idx ? updatedJob : j)) },
        result: { success: true, job: updatedJob },
      };
    }

    case 'COMPLETE_JOB': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already completed.' } };
      }
      const job = activeJobs[idx];
      const check = validateJobStatusTransition(job.status, 'completed');
      if (!check.valid) {
        return { state, result: { error: check.error } };
      }
      if (completedJobs.some((c) => c.request_id === job.request_id || c.id === job.id)) {
        return { state, result: { error: 'This job has already been completed.' } };
      }
      const payloadCheck = validateJobCompletionPayload(action.payload || {});
      if (!payloadCheck.valid) {
        return { state, result: { error: payloadCheck.error } };
      }

      const nextHistory = [
        ...(Array.isArray(job.status_history) ? job.status_history : []),
        {
          status: 'completed',
          previous_status: 'in_progress',
          timestamp: nowIso,
          actor_role: 'Mechanic',
          note: payloadCheck.finalSummary,
        },
      ];

      const completedRecord = {
        ...job,
        status: 'completed',
        completed_at: nowIso,
        updated_at: nowIso,
        final_summary: payloadCheck.finalSummary,
        final_price: payloadCheck.finalCost,
        status_history: nextHistory,
      };

      const nextActiveJobs = activeJobs.filter((_, i) => i !== idx);
      const nextAvailability = syncAvailabilityAfterJobChange(availability, nextActiveJobs);
      const nextRequests = assistanceRequests.map((r) =>
        r.id === job.request_id
          ? { ...r, status: 'completed', completed_at: nowIso, updated_at: nowIso, status_history: nextHistory }
          : r
      );

      return {
        state: {
          ...state,
          availability: nextAvailability,
          activeJobs: nextActiveJobs,
          completedJobs: [completedRecord, ...completedJobs],
          assistanceRequests: nextRequests,
        },
        result: { success: true, job: completedRecord },
      };
    }

    case 'CANCEL_JOB': {
      const idx = findActiveJobIndex(activeJobs, action.jobId);
      if (idx === -1) {
        return { state, result: { error: 'Active job not found or already closed.' } };
      }
      const job = activeJobs[idx];
      const check = validateJobStatusTransition(job.status, 'cancelled');
      if (!check.valid) {
        return { state, result: { error: check.error } };
      }
      if (cancelledJobs.some((c) => c.request_id === job.request_id || c.id === job.id)) {
        return { state, result: { error: 'This job has already been cancelled.' } };
      }
      const payloadCheck = validateJobCancellationPayload(action.payload || {});
      if (!payloadCheck.valid) {
        return { state, result: { error: payloadCheck.error } };
      }

      const nextHistory = [
        ...(Array.isArray(job.status_history) ? job.status_history : []),
        {
          status: 'cancelled',
          previous_status: check.from,
          timestamp: nowIso,
          actor_role: 'Mechanic',
          reason: payloadCheck.finalReason,
        },
      ];

      const cancelledRecord = {
        ...job,
        status: 'cancelled',
        cancelled_from_status: check.from,
        cancelled_at: nowIso,
        updated_at: nowIso,
        cancellation_reason: payloadCheck.finalReason,
        status_history: nextHistory,
      };

      const nextActiveJobs = activeJobs.filter((_, i) => i !== idx);
      const nextAvailability = syncAvailabilityAfterJobChange(availability, nextActiveJobs);
      const nextRequests = assistanceRequests.map((r) =>
        r.id === job.request_id
          ? {
              ...r,
              status: 'cancelled',
              cancelled_at: nowIso,
              cancellation_reason: payloadCheck.finalReason,
              updated_at: nowIso,
              status_history: nextHistory,
            }
          : r
      );

      return {
        state: {
          ...state,
          availability: nextAvailability,
          activeJobs: nextActiveJobs,
          cancelledJobs: [cancelledRecord, ...cancelledJobs],
          assistanceRequests: nextRequests,
        },
        result: { success: true, job: cancelledRecord },
      };
    }

    default:
      return { state, result: { error: 'Unsupported job action.' } };
  }
}

export function normalizeAssignedJobPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const status = normalizeJobStatus(raw.status);
  return {
    ...raw,
    id: String(raw.id || raw.request_id || ''),
    request_id: String(raw.request_id || raw.id || ''),
    reference_no: String(raw.reference_no || raw.id || ''),
    status,
    repair_notes: Array.isArray(raw.repair_notes) ? raw.repair_notes : [],
    materials: Array.isArray(raw.materials) ? raw.materials : [],
    status_history: Array.isArray(raw.status_history) ? raw.status_history : [],
    estimated_price:
      raw.estimated_price !== null && raw.estimated_price !== undefined && raw.estimated_price !== '' && Number.isFinite(Number(raw.estimated_price))
        ? Number(raw.estimated_price)
        : null,
    final_price:
      raw.final_price !== null && raw.final_price !== undefined && raw.final_price !== '' && Number.isFinite(Number(raw.final_price))
        ? Number(raw.final_price)
        : null,
  };
}

export function normalizeAssistanceRequestsApiResponse(data) {
  if (!data || typeof data !== 'object') {
    return {
      requests: [],
      visibility_available: false,
      visibility_reason: 'Assistance request visibility is unavailable.',
      total_available: false,
    };
  }
  const visibilityAvailable = Boolean(data.visibility_available);
  return {
    requests: visibilityAvailable && Array.isArray(data.requests) ? data.requests : [],
    visibility_available: visibilityAvailable,
    visibility_reason: data.visibility_reason || null,
    total_available: Boolean(data.total_available),
  };
}

export function normalizeActiveJobsApiResponse(data) {
  if (!data || typeof data !== 'object') {
    return {
      active_jobs: [],
      active_jobs_count: null,
      has_multiple_active_jobs: false,
      is_truncated: false,
    };
  }
  const list = Array.isArray(data.active_jobs)
    ? data.active_jobs.map(normalizeAssignedJobPayload).filter(Boolean)
    : [];
  return {
    active_jobs: list,
    active_jobs_count:
      typeof data.active_jobs_count === 'number' ? data.active_jobs_count : list.length,
    has_multiple_active_jobs: Boolean(data.has_multiple_active_jobs),
    is_truncated: Boolean(data.is_truncated),
  };
}
