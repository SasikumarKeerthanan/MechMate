import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canEvaluateMechanicRouteAccess,
  computeMechanicRatingSummary,
  filterAndSortAssistanceRequests,
  getMechanicStatusLabel,
  isMechanicDemoModeEnabled,
  isSameAsiaColomboDay,
  MECHANIC_ACTIVE_STATUSES,
  MECHANIC_TERMINAL_STATUSES,
  normalizeMechanicStatus,
  validateRejectionPayload,
  validateJobStatusTransition,
  validateRepairNote,
  validateRepairMaterial,
  computeRepairCostSummary,
  formatLkr,
  validateJobCompletionPayload,
  validateJobCancellationPayload,
  resolveJobByIdentifier,
  syncAvailabilityAfterJobChange,
  executeMechanicJobMutation,
  getCanonicalCompletedJobs,
  getCanonicalCancelledJobs,
  filterAndSortHistoricalJobs,
  validateDateRangeFilter,
  isTimestampWithinColomboDateRange,
  computeMechanicRatingDistribution,
  filterAndSortMechanicReviews,
  normalizeProviderReply,
  validateProviderReplyPayload,
  applyMechanicReviewReply,
  validateMechanicPersonalProfile,
  validateMechanicProfileImageFile,
  validateMechanicProfessionalProfile,
  validateMechanicSkillsAndVehicles,
  validateWorkingHoursSchedule,
  validateServiceAreaConfig,
  validatePasswordChangeInputs,
  computeSupportTicketSummary,
  validateSupportTicketCreate,
  filterAndSortSupportTickets,
  executeSupportTicketMutation,
  filterMechanicFaqs,
  DAYS_OF_WEEK,
  buildPersonalProfilePatchPayload,
  buildProfessionalProfilePatchPayload,
  normalizeMechanicProfileResponse,
  normalizeMechanicProfessionalResponse,
  normalizeMechanicApiError,
  normalizeMechanicPreferencesResponse,
  normalizeMechanicWorkingHoursResponse,
  normalizeMechanicServiceAreasResponse,
  normalizeMechanicAvailabilityResponse,
  normalizeAssignedJobPayload,
  normalizeAssistanceRequestsApiResponse,
  normalizeActiveJobsApiResponse,
  normalizeHistoricalJobPayload,
  normalizeJobHistoryApiResponse,
  normalizeMechanicReviewPayload,
  normalizeMechanicReviewSummaryResponse,
  normalizeMechanicReviewsApiResponse,
  buildMechanicReviewReplyPayload,
  normalizeSupportTicketPayload,
  normalizeSupportTicketSummaryResponse,
  normalizeSupportTicketsApiResponse,
  buildSupportTicketCreatePayload,
  buildSupportTicketReplyPayload,
  normalizeMechanicDashboardResponse,
  normalizeMechanicRecentActivitiesResponse,
} from '../mechanicValidation.js';

test('Phase 07.1: Mechanic demonstration mode requires both DEV and VITE_ENABLE_MECHANIC_DEMO=true', () => {
  assert.equal(isMechanicDemoModeEnabled(true, 'true'), true);
  assert.equal(isMechanicDemoModeEnabled(false, 'true'), false);
  assert.equal(isMechanicDemoModeEnabled(true, 'false'), false);
  assert.equal(isMechanicDemoModeEnabled(true, undefined), false);
});

test('Phase 07.1: Mechanic request status normalization and labels match Vehicle Owner contract', () => {
  assert.equal(normalizeMechanicStatus('Submitted'), 'pending');
  assert.equal(normalizeMechanicStatus('Mechanic Assigned'), 'accepted');
  assert.equal(normalizeMechanicStatus('Mechanic En Route'), 'en_route');
  assert.equal(normalizeMechanicStatus('arrived'), 'arrived');
  assert.equal(normalizeMechanicStatus('In Progress'), 'in_progress');
  assert.equal(normalizeMechanicStatus('Completed'), 'completed');
  assert.equal(normalizeMechanicStatus('Cancelled'), 'cancelled');
  assert.equal(normalizeMechanicStatus('Rejected'), 'rejected');
  assert.equal(normalizeMechanicStatus('unmapped_value'), 'unknown');

  assert.equal(getMechanicStatusLabel('en_route'), 'Mechanic En Route');
  assert.equal(getMechanicStatusLabel('weird'), 'Unknown');
});

test('Phase 07.1: Active vs terminal job classification excludes completed/cancelled/rejected from active', () => {
  assert.equal(MECHANIC_ACTIVE_STATUSES.includes('en_route'), true);
  assert.equal(MECHANIC_ACTIVE_STATUSES.includes('completed'), false);
  assert.equal(MECHANIC_TERMINAL_STATUSES.includes('completed'), true);
  assert.equal(MECHANIC_TERMINAL_STATUSES.includes('cancelled'), true);
  assert.equal(MECHANIC_TERMINAL_STATUSES.includes('rejected'), true);
});

test('Phase 07.1: Customer rating summary excludes unpublished/flagged reviews and never returns zero stars', () => {
  assert.deepEqual(computeMechanicRatingSummary([]), { average_rating: null, review_count: 0 });
  assert.deepEqual(
    computeMechanicRatingSummary([
      { status: 'pending', rating: 5, flagged: false },
      { status: 'published', rating: 5, flagged: true },
      { status: 'published', rating: 0, flagged: false },
    ]),
    { average_rating: null, review_count: 0 }
  );

  assert.deepEqual(
    computeMechanicRatingSummary([
      { status: 'published', rating: 5, flagged: false },
      { status: 'published', rating: 4, flagged: false },
      { status: 'pending', rating: 1, flagged: false },
    ]),
    { average_rating: 4.5, review_count: 2 }
  );
});

test('Phase 07.2 / MC-14: Mechanic route protection allows only approved email-verified Mechanic role', () => {
  assert.deepEqual(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'approved',
      approvalStatus: 'approved',
    }),
    { allowed: true, redirect: null }
  );

  assert.deepEqual(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'approved',
      approvalStatus: '',
    }),
    { allowed: true, redirect: null }
  );

  // Administrator must be denied Mechanic operational portal
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Administrator',
      emailVerified: true,
      status: 'active',
      approvalStatus: 'active',
    }).allowed,
    false
  );

  // Unverified, pending, rejected, suspended denied
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: false,
      status: 'approved',
      approvalStatus: 'approved',
    }).redirect,
    '/verify-email'
  );
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'pending',
      approvalStatus: 'pending',
    }).redirect,
    '/provider/status'
  );
  assert.equal(
    canEvaluateMechanicRouteAccess({
      isAuthenticated: true,
      role: 'Mechanic',
      emailVerified: true,
      status: 'suspended',
      approvalStatus: 'approved',
    }).redirect,
    '/provider/status'
  );
});

test('Phase 07.2: Assistance request filtering, search, sorting, and missing-field safety', () => {
  const sample = [
    {
      id: 'r1',
      reference_no: 'MR-1',
      vehicle_snapshot: { vehicle_type: 'Car', brand: 'Toyota', model: 'Axio' },
      breakdown_category: 'Battery or electrical problem',
      breakdown_description: 'Dead battery',
      urgency: 'High',
      location_summary: 'Nugegoda',
      status: 'pending',
      created_at: '2026-12-12T08:00:00+05:30',
    },
    {
      id: 'r2',
      reference_no: 'MR-2',
      vehicle_snapshot: { vehicle_type: 'Three-Wheeler', brand: 'Bajaj', model: 'RE' },
      breakdown_category: 'Engine or starting problem',
      urgency: 'Normal',
      status: 'pending',
      created_at: '2026-12-12T09:00:00+05:30',
    },
    {
      id: 'r3',
      status: 'accepted',
      urgency: 'High',
      created_at: '2026-12-12T10:00:00+05:30',
    },
  ];

  // Accepted requests excluded from New Requests listing
  assert.equal(filterAndSortAssistanceRequests(sample, {}).length, 2);
  // Urgency + search
  const highOnly = filterAndSortAssistanceRequests(sample, { urgency: 'high', q: '  nugegoda  ' });
  assert.equal(highOnly.length, 1);
  assert.equal(highOnly[0].id, 'r1');
  // Sort by urgency desc
  const byUrg = filterAndSortAssistanceRequests(sample, { sort: 'urgency_desc' });
  assert.equal(byUrg[0].id, 'r1');
});

test('Phase 07.2: Rejection reason validation and Asia/Colombo today boundary', () => {
  assert.equal(validateRejectionPayload({ reason: 'InvalidReason' }).valid, false);
  assert.equal(validateRejectionPayload({ reason: 'Other', otherText: '   no ' }).valid, false);
  assert.equal(validateRejectionPayload({ reason: 'Other', otherText: 'Too far from workshop' }).valid, true);
  assert.equal(validateRejectionPayload({ reason: 'Outside service area' }).valid, true);

  assert.equal(
    isSameAsiaColomboDay('2026-12-12T23:45:00+05:30', new Date('2026-12-12T12:00:00+05:30')),
    true
  );
  assert.equal(
    isSameAsiaColomboDay('2026-12-12T23:45:00+05:30', new Date('2026-12-13T00:05:00+05:30')),
    false
  );
  assert.equal(isSameAsiaColomboDay(null, new Date()), false);
});

test('Phase 07.3: Status transition rules enforce canonical progression and block skipping/reversing/terminal/unknown', () => {
  assert.equal(validateJobStatusTransition('accepted', 'en_route').valid, true);
  assert.equal(validateJobStatusTransition('en_route', 'arrived').valid, true);
  assert.equal(validateJobStatusTransition('arrived', 'in_progress').valid, true);
  assert.equal(validateJobStatusTransition('in_progress', 'completed').valid, true);
  assert.equal(validateJobStatusTransition('accepted', 'cancelled').valid, true);
  assert.equal(validateJobStatusTransition('en_route', 'cancelled').valid, true);

  // Disallowed skipping, reversing, post-arrival cancellation, terminal, unknown
  assert.equal(validateJobStatusTransition('accepted', 'arrived').valid, false);
  assert.equal(validateJobStatusTransition('accepted', 'completed').valid, false);
  assert.equal(validateJobStatusTransition('in_progress', 'arrived').valid, false);
  assert.equal(validateJobStatusTransition('arrived', 'cancelled').valid, false);
  assert.equal(validateJobStatusTransition('in_progress', 'cancelled').valid, false);
  assert.equal(validateJobStatusTransition('completed', 'in_progress').valid, false);
  assert.equal(validateJobStatusTransition('cancelled', 'accepted').valid, false);
  assert.equal(validateJobStatusTransition('unknown', 'en_route').valid, false);
});

test('Phase 07.3: Repair notes validation enforces trimmed 5-1000 characters', () => {
  assert.equal(validateRepairNote('   abc ').valid, false);
  assert.equal(validateRepairNote('a'.repeat(1001)).valid, false);
  const ok = validateRepairNote('  Checked radiator hose clamp.  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.value, 'Checked radiator hose clamp.');
});

test('Phase 07.3: Materials validation, integer minor-unit rounding, and estimated vs final cost distinction', () => {
  assert.equal(validateRepairMaterial({ name: 'A', quantity: 1, unit_price: 100 }).valid, false);
  assert.equal(validateRepairMaterial({ name: 'Clamp', quantity: 0, unit_price: 100 }).valid, false);
  assert.equal(validateRepairMaterial({ name: 'Clamp', quantity: 1, unit_price: -5 }).valid, false);
  assert.equal(validateRepairMaterial({ name: 'Clamp', quantity: 'NaN', unit_price: 10 }).valid, false);

  const m1 = validateRepairMaterial({ name: 'Washer', quantity: 3, unit_price: 0.1 });
  const m2 = validateRepairMaterial({ name: 'Sealant', quantity: 1, unit_price: 0.2 });
  assert.equal(m1.valid, true);
  assert.equal(m1.material.line_total, 0.3);

  const emptyCost = computeRepairCostSummary({});
  assert.equal(emptyCost.estimatedCost, null);
  assert.equal(emptyCost.finalCost, null);
  assert.equal(formatLkr(emptyCost.estimatedCost), 'Unavailable');
  assert.equal(formatLkr(0), 'LKR 0.00');

  const summary = computeRepairCostSummary({
    materials: [m1.material, m2.material],
    labourCharge: 1500,
    otherCharges: 250,
    finalPrice: 1700,
  });
  assert.equal(summary.materialsSubtotal, 0.5);
  assert.equal(summary.estimatedCost, 1750.5);
  assert.equal(summary.finalCost, 1700);
});

test('Phase 07.3: Completion and cancellation payload validation', () => {
  assert.equal(validateJobCompletionPayload({ finalSummary: 'Too short', finalCost: 1000 }).valid, false);
  assert.equal(validateJobCompletionPayload({ finalSummary: 'Replaced hose and tested cooling.', finalCost: -1 }).valid, false);
  const comp = validateJobCompletionPayload({ finalSummary: 'Replaced hose and tested cooling.', finalCost: 0 });
  assert.equal(comp.valid, true);
  assert.equal(comp.finalCost, 0);

  assert.equal(validateJobCancellationPayload({ reason: 'NotAReason' }).valid, false);
  assert.equal(validateJobCancellationPayload({ reason: 'Other', otherText: 'no' }).valid, false);
  assert.equal(validateJobCancellationPayload({ reason: 'Unable to attend' }).valid, true);
});

test('Phase 07.3: Shared state reducer enforces lifecycle, duplicate prevention, availability sync, and canonical IDs', () => {
  const baseState = {
    availability: 'available',
    assistanceRequests: [
      {
        id: 'req-1',
        reference_no: 'MR-1',
        owner_display_name: 'Demo Owner',
        vehicle_snapshot: { vehicle_type: 'Car', brand: 'Toyota', model: 'Axio', year: 2016 },
        breakdown_category: 'Battery',
        breakdown_description: 'Dead battery',
        location_summary: 'Nugegoda',
        status: 'pending',
        status_history: [{ status: 'pending', timestamp: '2026-12-12T08:00:00+05:30' }],
        created_at: '2026-12-12T08:00:00+05:30',
      },
      {
        id: 'req-2',
        reference_no: 'MR-2',
        status: 'pending',
        status_history: [],
      },
    ],
    activeJobs: [],
    completedJobs: [],
    cancelledJobs: [],
  };

  // Accept req-1 -> creates active job & switches availability to busy
  let step = executeMechanicJobMutation(baseState, { type: 'ACCEPT_REQUEST', requestId: 'req-1' }, '2026-12-12T08:05:00+05:30');
  assert.equal(step.result.success, true);
  assert.equal(step.state.activeJobs.length, 1);
  assert.equal(step.state.availability, 'busy');
  assert.equal(resolveJobByIdentifier(step.state.activeJobs, 'req-1')?.request_id, 'req-1');

  // Single-active-job blocks accepting req-2 and blocks switching availability to available
  const secondAccept = executeMechanicJobMutation(step.state, { type: 'ACCEPT_REQUEST', requestId: 'req-2' });
  assert.equal(Boolean(secondAccept.result.error), true);
  assert.equal(secondAccept.result.activeJobConflict, true);

  const availBlock = executeMechanicJobMutation(step.state, { type: 'SET_AVAILABILITY', availability: 'available' });
  assert.equal(Boolean(availBlock.result.error), true);

  // Progress accepted -> en_route -> arrived -> in_progress
  step = executeMechanicJobMutation(step.state, { type: 'PROGRESS_JOB_STATUS', jobId: 'req-1', nextStatus: 'en_route' }, '2026-12-12T08:10:00+05:30');
  assert.equal(step.result.success, true);
  step = executeMechanicJobMutation(step.state, { type: 'PROGRESS_JOB_STATUS', jobId: 'req-1', nextStatus: 'arrived' }, '2026-12-12T08:20:00+05:30');
  assert.equal(step.result.success, true);
  step = executeMechanicJobMutation(step.state, { type: 'PROGRESS_JOB_STATUS', jobId: 'req-1', nextStatus: 'in_progress' }, '2026-12-12T08:25:00+05:30');
  assert.equal(step.result.success, true);

  // Add note & material
  step = executeMechanicJobMutation(step.state, { type: 'ADD_REPAIR_NOTE', jobId: 'req-1', note: 'Jump started and checked alternator.', noteId: 'n1' }, '2026-12-12T08:30:00+05:30');
  assert.equal(step.result.success, true);
  step = executeMechanicJobMutation(step.state, { type: 'UPSERT_MATERIAL', jobId: 'req-1', material: { name: 'Battery Terminal', quantity: 2, unit_price: 500 }, materialId: 'm1' });
  assert.equal(step.result.success, true);
  assert.equal(step.state.activeJobs[0].estimated_price, 1000);

  // Complete job -> moves to completedJobs, clears activeJobs, restores busy -> available
  const completedStep = executeMechanicJobMutation(
    step.state,
    {
      type: 'COMPLETE_JOB',
      jobId: 'req-1',
      payload: { finalSummary: 'Replaced terminals and verified alternator charging.', finalCost: 2500 },
    },
    '2026-12-12T08:45:00+05:30'
  );
  assert.equal(completedStep.result.success, true);
  assert.equal(completedStep.state.activeJobs.length, 0);
  assert.equal(completedStep.state.completedJobs.length, 1);
  assert.equal(completedStep.state.completedJobs[0].final_price, 2500);
  assert.equal(completedStep.state.completedJobs[0].repair_notes.length, 1);
  assert.equal(completedStep.state.availability, 'available');

  // Duplicate completion prevented
  const dupComplete = executeMechanicJobMutation(completedStep.state, {
    type: 'COMPLETE_JOB',
    jobId: 'req-1',
    payload: { finalSummary: 'Duplicate attempt', finalCost: 2500 },
  });
  assert.equal(Boolean(dupComplete.result.error), true);

  // Intentionally Offline state is preserved after cancellation
  let offlineState = executeMechanicJobMutation(baseState, { type: 'ACCEPT_REQUEST', requestId: 'req-1' }).state;
  offlineState = executeMechanicJobMutation(offlineState, { type: 'SET_AVAILABILITY', availability: 'offline' }).state;
  const cancelledStep = executeMechanicJobMutation(
    offlineState,
    { type: 'CANCEL_JOB', jobId: 'req-1', payload: { reason: 'Unexpected personal or equipment problem' } },
    '2026-12-12T08:12:00+05:30'
  );
  assert.equal(cancelledStep.result.success, true);
  assert.equal(cancelledStep.state.cancelledJobs.length, 1);
  assert.equal(cancelledStep.state.activeJobs.length, 0);
  assert.equal(cancelledStep.state.availability, 'offline');
  assert.equal(syncAvailabilityAfterJobChange('offline', []), 'offline');
});

test('Phase 07.4: Historical job classification excludes rejected/active/unknown and deduplicates IDs', () => {
  const mixedCompleted = [
    { id: 'c1', request_id: 'req-c1', status: 'completed' },
    { id: 'c1-dup', request_id: 'req-c1', status: 'completed' },
    { id: 'a1', request_id: 'req-a1', status: 'in_progress' },
    { id: 'u1', request_id: 'req-u1', status: 'weird' },
  ];
  assert.equal(getCanonicalCompletedJobs(mixedCompleted).length, 1);

  const mixedCancelled = [
    { id: 'x1', request_id: 'req-x1', status: 'cancelled' },
    { id: 'x1-dup', request_id: 'req-x1', status: 'cancelled' },
    { id: 'rej1', request_id: 'req-rej1', status: 'rejected' },
    { id: 'pend1', request_id: 'req-pend1', status: 'pending' },
  ];
  const canonicalCancelled = getCanonicalCancelledJobs(mixedCancelled);
  assert.equal(canonicalCancelled.length, 1);
  assert.equal(canonicalCancelled[0].request_id, 'req-x1');
});

test('Phase 07.4: Historical search, Asia/Colombo date range with fractional seconds, and cost sorting', () => {
  assert.equal(validateDateRangeFilter('2026-12-15', '2026-12-10').valid, false);
  assert.equal(validateDateRangeFilter('2026-12-10', '2026-12-12').valid, true);

  // Fractional-second timestamp near midnight Asia/Colombo
  assert.equal(
    isTimestampWithinColomboDateRange('2026-12-10T23:59:59.987654+05:30', '2026-12-10', '2026-12-10'),
    true
  );
  assert.equal(
    isTimestampWithinColomboDateRange('2026-12-11T00:00:00.001000+05:30', '2026-12-10', '2026-12-10'),
    false
  );
  assert.equal(isTimestampWithinColomboDateRange(null, '2026-12-10', '2026-12-10'), false);

  const jobs = [
    {
      id: 'j1',
      request_id: 'r1',
      reference_no: 'JOB-1',
      status: 'completed',
      vehicle_snapshot: { vehicle_type: 'Car', brand: 'Toyota', model: 'Axio' },
      breakdown_category: 'Battery or electrical problem',
      final_summary: 'Replaced 12V battery',
      final_price: 0,
      completed_at: '2026-12-10T10:00:00.250+05:30',
    },
    {
      id: 'j2',
      request_id: 'r2',
      reference_no: 'JOB-2',
      status: 'completed',
      vehicle_snapshot: { vehicle_type: 'Van', brand: 'Toyota', model: 'KDH' },
      breakdown_category: 'Overheating',
      final_summary: 'Hose replacement',
      final_price: null,
      completed_at: '2026-12-11T11:00:00+05:30',
    },
    {
      id: 'j3',
      request_id: 'r3',
      reference_no: 'JOB-3',
      status: 'completed',
      vehicle_snapshot: { vehicle_type: 'Car', brand: 'Honda', model: 'Fit' },
      breakdown_category: 'Overheating',
      final_price: 4500,
      completed_at: '2026-12-09T09:00:00+05:30',
    },
  ];

  const searchRes = filterAndSortHistoricalJobs(jobs, { type: 'completed', q: '  axio ' });
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].id, 'j1');

  // Cost sorting keeps 0 as lowest numeric cost and unavailable null last
  const costAsc = filterAndSortHistoricalJobs(jobs, { type: 'completed', sort: 'cost_asc' });
  assert.deepEqual(
    costAsc.map((j) => j.id),
    ['j1', 'j3', 'j2']
  );

  const costDesc = filterAndSortHistoricalJobs(jobs, { type: 'completed', sort: 'cost_desc' });
  assert.deepEqual(
    costDesc.map((j) => j.id),
    ['j3', 'j1', 'j2']
  );
});

test('Phase 07.4: Terminal jobs cannot be mutated via active job reducer', () => {
  const stateWithOnlyTerminal = {
    availability: 'available',
    assistanceRequests: [{ id: 'r1', status: 'completed' }],
    activeJobs: [],
    completedJobs: [{ id: 'j1', request_id: 'r1', status: 'completed' }],
    cancelledJobs: [{ id: 'j2', request_id: 'r2', status: 'cancelled' }],
  };

  assert.equal(
    Boolean(executeMechanicJobMutation(stateWithOnlyTerminal, { type: 'PROGRESS_JOB_STATUS', jobId: 'r1', nextStatus: 'in_progress' }).result.error),
    true
  );
  assert.equal(
    Boolean(executeMechanicJobMutation(stateWithOnlyTerminal, { type: 'ADD_REPAIR_NOTE', jobId: 'r2', note: 'Attempted edit' }).result.error),
    true
  );
});

test('Phase 07.4: Review eligibility, distribution, provider_reply normalization, and demo reply integrity', () => {
  const reviews = [
    {
      id: 'rv1',
      provider_id: 'mech-1',
      status: 'published',
      flagged: false,
      rating: 5,
      title: 'Great service',
      comment: 'Fast arrival',
      provider_reply: 'Thanks!',
      created_at: '2026-12-10T10:00:00+05:30',
    },
    {
      id: 'rv2',
      provider_id: 'mech-1',
      status: 'published',
      flagged: false,
      rating: 4,
      title: 'Good work',
      comment: 'Solid repair',
      provider_reply: { text: 'Glad to help!', replied_at: '2026-12-09T12:00:00+05:30' },
      created_at: '2026-12-09T10:00:00+05:30',
    },
    {
      id: 'rv-pending',
      status: 'pending',
      flagged: false,
      rating: 1,
      created_at: '2026-12-09T10:00:00+05:30',
    },
    {
      id: 'rv-flagged',
      status: 'published',
      flagged: true,
      rating: 1,
      created_at: '2026-12-09T10:00:00+05:30',
    },
    {
      id: 'rv-bad-rating',
      status: 'published',
      flagged: false,
      rating: 4.5,
      created_at: '2026-12-09T10:00:00+05:30',
    },
  ];

  const dist = computeMechanicRatingDistribution(reviews);
  assert.equal(dist.total, 2);
  assert.equal(dist.average_rating, 4.5);
  assert.equal(dist.counts[5], 1);
  assert.equal(dist.counts[4], 1);
  assert.equal(dist.percentages[5], 50);
  assert.equal(dist.percentages[4], 50);

  const emptyDist = computeMechanicRatingDistribution([]);
  assert.equal(emptyDist.total, 0);
  assert.equal(emptyDist.average_rating, null);
  assert.equal(emptyDist.percentages[5], 0);

  // Reply normalization handles string, object, and null without leaking objects
  assert.equal(normalizeProviderReply('  Hello  ')?.text, 'Hello');
  assert.equal(normalizeProviderReply({ text: 'Obj reply', replied_at: '2026-12-09T12:00:00+05:30' })?.text, 'Obj reply');
  assert.equal(normalizeProviderReply(null), null);

  // Filter by reply status
  assert.equal(filterAndSortMechanicReviews(reviews, { replyStatus: 'replied' }).length, 2);

  // Validation & reply mutation
  assert.equal(validateProviderReplyPayload('  hi ').valid, false);
  const unauth = applyMechanicReviewReply(reviews, {
    reviewId: 'rv1',
    replyText: 'Unauthorized reply attempt',
    mechanicProviderId: 'other-mech',
  });
  assert.equal(Boolean(unauth.result.error), true);

  const flaggedAttempt = applyMechanicReviewReply(reviews, {
    reviewId: 'rv-flagged',
    replyText: 'Cannot reply to flagged review',
  });
  assert.equal(Boolean(flaggedAttempt.result.error), true);

  const okReply = applyMechanicReviewReply(
    reviews,
    { reviewId: 'rv1', replyText: '  Updated thank you note!  ', mechanicProviderId: 'mech-1' },
    '2026-12-12T10:00:00+05:30'
  );
  assert.equal(okReply.result.success, true);
  assert.equal(okReply.result.isEdit, true);
  assert.equal(okReply.reviews.length, reviews.length);
  assert.equal(okReply.reviews[0].provider_reply.text, 'Updated thank you note!');
});

test('Phase 07.5: Personal, image, professional, and skills/vehicles validation', () => {
  assert.equal(validateMechanicPersonalProfile({ full_name: 'A', phone: '123' }).valid, false);
  assert.equal(
    validateMechanicPersonalProfile({
      full_name: 'Roshan Perera',
      phone: '077 123 4567',
      postal_code: '123',
    }).valid,
    false
  );
  const okPers = validateMechanicPersonalProfile({
    full_name: '  Roshan Perera  ',
    phone: '+94 771234567',
    district: 'Colombo',
    city: 'Nugegoda',
    postal_code: '00500',
  });
  assert.equal(okPers.valid, true);
  assert.equal(okPers.cleaned.phone, '+94771234567');
  assert.equal(okPers.cleaned.postal_code, '00500');

  assert.equal(validateMechanicProfileImageFile({ type: 'image/gif', size: 1024 }).valid, false);
  assert.equal(
    validateMechanicProfileImageFile({ type: 'image/jpeg', size: 3 * 1024 * 1024 }).valid,
    false
  );
  assert.equal(validateMechanicProfileImageFile({ type: 'image/webp', size: 50000 }).valid, true);

  assert.equal(
    validateMechanicProfessionalProfile({ professional_title: 'OK', experience_years: -1 }).valid,
    false
  );
  assert.equal(
    validateMechanicProfessionalProfile({ professional_title: 'Auto Mechanic', experience_years: '4.5' }).valid,
    false
  );
  assert.equal(
    validateMechanicProfessionalProfile({ professional_title: 'Auto Mechanic', experience_years: 6 }).valid,
    true
  );

  assert.equal(validateMechanicSkillsAndVehicles({ skills: [], vehicleTypes: ['Car'] }).valid, false);
  const okSkills = validateMechanicSkillsAndVehicles({
    skills: ['Brake systems', 'Brake systems', 'InvalidSkill'],
    vehicleTypes: ['Car', 'Van', 'InvalidVehicle'],
  });
  assert.equal(okSkills.valid, true);
  assert.deepEqual(okSkills.cleaned.skills, ['Brake systems']);
  assert.deepEqual(okSkills.cleaned.vehicleTypes, ['Car', 'Van']);
});

test('Phase 07.5: Working hours, overnight rejection, service areas, and password validation', () => {
  const validSchedule = DAYS_OF_WEEK.map((day) =>
    day === 'Sunday'
      ? { day, enabled: false, open_time: '', close_time: '' }
      : { day, enabled: true, open_time: '08:00', close_time: '18:00' }
  );
  assert.equal(validateWorkingHoursSchedule(validSchedule).valid, true);

  const overnightSchedule = validSchedule.map((d) =>
    d.day === 'Friday' ? { ...d, open_time: '20:00', close_time: '04:00' } : d
  );
  assert.equal(validateWorkingHoursSchedule(overnightSchedule).valid, false);

  assert.equal(
    validateServiceAreaConfig({
      primary_district: 'Colombo',
      primary_city: 'Nugegoda',
      additional_areas: ['Kohuwala', 'kohuwala'],
      service_radius_km: 15,
    }).valid,
    false
  );
  assert.equal(
    validateServiceAreaConfig({
      primary_district: 'Colombo',
      primary_city: 'Nugegoda',
      additional_areas: ['Kohuwala', 'Maharagama'],
      service_radius_km: 25,
    }).valid,
    true
  );

  assert.equal(
    validatePasswordChangeInputs({
      currentPassword: 'Password1',
      newPassword: 'Password1',
      confirmPassword: 'Password1',
    }).valid,
    false
  );
  assert.equal(
    validatePasswordChangeInputs({
      currentPassword: 'Password1',
      newPassword: 'Password2',
      confirmPassword: 'Password3',
    }).valid,
    false
  );
  assert.equal(
    validatePasswordChangeInputs({
      currentPassword: 'Password1',
      newPassword: 'Password2',
      confirmPassword: 'Password2',
    }).valid,
    true
  );
});

test('Phase 07.5: Support ticket lifecycle, account isolation, summary counts, and FAQ search', () => {
  let tickets = [];
  const create1 = executeSupportTicketMutation(
    tickets,
    {
      type: 'CREATE_TICKET',
      ticketId: 't1',
      referenceNo: 'MC-TKT-1',
      payload: {
        subject: 'Cannot switch availability',
        category: 'Profile & Availability',
        priority: 'Medium',
        description: 'Testing single-active-job availability lock.',
      },
    },
    'mech-user-1',
    '2026-12-12T10:00:00+05:30'
  );
  assert.equal(create1.result.success, true);
  tickets = create1.tickets;

  // Duplicate submission blocked
  const dup = executeSupportTicketMutation(
    tickets,
    {
      type: 'CREATE_TICKET',
      payload: {
        subject: 'Cannot switch availability',
        category: 'Profile & Availability',
        priority: 'Medium',
        description: 'Testing single-active-job availability lock.',
      },
    },
    'mech-user-1'
  );
  assert.equal(Boolean(dup.result.error), true);

  // Cross-account reply blocked
  const crossReply = executeSupportTicketMutation(
    tickets,
    { type: 'REPLY_TICKET', ticketId: 't1', message: 'Unauthorized reply' },
    'mech-user-2'
  );
  assert.equal(Boolean(crossReply.result.error), true);

  // Valid reply
  const okReply = executeSupportTicketMutation(
    tickets,
    { type: 'REPLY_TICKET', ticketId: 't1', message: 'Adding extra details here.', messageId: 'm1' },
    'mech-user-1',
    '2026-12-12T10:05:00+05:30'
  );
  assert.equal(okReply.result.success, true);
  tickets = okReply.tickets;

  // Close ticket & verify duplicate closure + post-close reply rejection
  const closed = executeSupportTicketMutation(
    tickets,
    { type: 'CLOSE_TICKET', ticketId: 't1' },
    'mech-user-1',
    '2026-12-12T10:10:00+05:30'
  );
  assert.equal(closed.result.success, true);
  tickets = closed.tickets;

  assert.equal(
    Boolean(executeSupportTicketMutation(tickets, { type: 'CLOSE_TICKET', ticketId: 't1' }, 'mech-user-1').result.error),
    true
  );
  assert.equal(
    Boolean(executeSupportTicketMutation(tickets, { type: 'REPLY_TICKET', ticketId: 't1', message: 'Late reply' }, 'mech-user-1').result.error),
    true
  );

  // Closed tickets are NOT counted as resolved
  const summary = computeSupportTicketSummary(tickets);
  assert.equal(summary.total, 1);
  assert.equal(summary.closed, 1);
  assert.equal(summary.resolved, 0);

  assert.equal(filterAndSortSupportTickets(tickets, { q: 'availability' }).length, 1);
  assert.equal(filterMechanicFaqs(undefined, { q: 'google maps' }).length >= 1, true);
  assert.equal(filterMechanicFaqs(undefined, { q: 'nonexistent_xyz_keyword' }).length, 0);
});

test('Phase 07.6: Cross-role route isolation, ambiguous identifier rejection, and monetary NaN/Infinity guards', () => {
  for (const deniedRole of ['Vehicle Owner', 'Shop Owner', 'Service Centre Owner', 'Administrator']) {
    assert.equal(
      canEvaluateMechanicRouteAccess({
        isAuthenticated: true,
        role: deniedRole,
        emailVerified: true,
        status: 'approved',
        approvalStatus: 'approved',
      }).allowed,
      false
    );
  }

  for (const restrictedStatus of ['pending', 'rejected', 'suspended', 'inactive', 'blocked']) {
    assert.equal(
      canEvaluateMechanicRouteAccess({
        isAuthenticated: true,
        role: 'Mechanic',
        emailVerified: true,
        status: restrictedStatus,
        approvalStatus: 'approved',
      }).allowed,
      false
    );
  }

  // Ambiguous duplicate request_id returns null rather than silently picking one
  const ambiguousList = [
    { id: 'job-a', request_id: 'req-dup', status: 'completed' },
    { id: 'job-b', request_id: 'req-dup', status: 'completed' },
  ];
  assert.equal(resolveJobByIdentifier(ambiguousList, 'req-dup'), null);

  // Conflicting id collision across distinct request_ids is rejected
  const conflictingIdList = [
    { id: 'shared-id', request_id: 'req-1', status: 'completed' },
    { id: 'shared-id', request_id: 'req-2', status: 'completed' },
  ];
  assert.equal(getCanonicalCompletedJobs(conflictingIdList).length, 1);

  // Infinity & NaN rejected in cost updates
  const activeState = {
    availability: 'busy',
    assistanceRequests: [],
    activeJobs: [{ id: 'j1', request_id: 'r1', status: 'in_progress', materials: [] }],
    completedJobs: [],
    cancelledJobs: [],
  };
  assert.equal(
    Boolean(
      executeMechanicJobMutation(activeState, {
        type: 'UPDATE_COST_CHARGES',
        jobId: 'r1',
        labourCharge: Infinity,
      }).result.error
    ),
    true
  );
  assert.equal(
    Boolean(
      executeMechanicJobMutation(activeState, {
        type: 'UPDATE_COST_CHARGES',
        jobId: 'r1',
        otherCharges: Number.NaN,
      }).result.error
    ),
    true
  );
});

test('Phase 08.2: Profile API payload allowlisting, response normalization, and error normalization', () => {
  const patch = buildPersonalProfilePatchPayload({
    full_name: '  Roshan Silva  ',
    phone: '+94 771234567',
    address: '  42 High Level Rd ',
    district: 'Colombo',
    city: '',
    postal_code: '00500',
    approval_status: 'pending',
    role: 'Administrator',
  });
  assert.deepEqual(patch, {
    full_name: 'Roshan Silva',
    phone: '+94771234567',
    address: '42 High Level Rd',
    district: 'Colombo',
    city: null,
    postal_code: '00500',
  });
  assert.equal('approval_status' in patch, false);
  assert.equal('role' in patch, false);

  const profPatch = buildProfessionalProfilePatchPayload({
    professional_title: '  Auto Mechanic ',
    experience_years: '8',
    bio: '',
    qualifications: '  NVQ Level 4 ',
    verification_documents: ['hack'],
  });
  assert.deepEqual(profPatch, {
    professional_title: 'Auto Mechanic',
    experience_years: 8,
    bio: null,
    qualifications: 'NVQ Level 4',
  });

  const norm = normalizeMechanicProfileResponse({
    provider_id: 'prov-1',
    full_name: 'Roshan',
    phone: null,
    has_avatar: true,
  });
  assert.equal(norm.phone, '');
  assert.equal(norm.has_avatar, true);
  assert.equal(normalizeMechanicProfileResponse(null), null);

  const normProf = normalizeMechanicProfessionalResponse({
    professional_title: null,
    experience_years: 0,
  });
  assert.equal(normProf.professional_title, '');
  assert.equal(normProf.experience_years, 0);

  const parsedErr = normalizeMechanicApiError({
    response: {
      status: 422,
      data: {
        message: 'Validation failed.',
        errors: { phone: ['Invalid Sri Lankan phone number.'] },
      },
    },
  });
  assert.equal(parsedErr.status, 422);
  assert.equal(parsedErr.fieldErrors.phone, 'Invalid Sri Lankan phone number.');
});

test('Phase 08.3: Preferences, working hours, service areas, and availability response normalization', () => {
  const unconfiguredPrefs = normalizeMechanicPreferencesResponse(null);
  assert.equal(unconfiguredPrefs.is_configured, false);
  assert.deepEqual(unconfiguredPrefs.skills, []);

  const unconfiguredHours = normalizeMechanicWorkingHoursResponse({ working_hours: [], is_configured: false });
  assert.equal(unconfiguredHours.is_configured, false);
  assert.equal(unconfiguredHours.timezone, 'Asia/Colombo');

  const area = normalizeMechanicServiceAreasResponse({
    primary_district: 'Colombo',
    primary_city: 'Nugegoda',
    additional_areas: ['Kohuwala'],
    service_radius_km: 25,
    is_configured: true,
  });
  assert.equal(area.is_configured, true);
  assert.equal(area.service_radius_km, 25);

  const blockedAvail = normalizeMechanicAvailabilityResponse({
    availability: 'busy',
    is_configured: true,
    active_job_check_known: true,
    has_active_job: true,
    can_set_available: false,
    restriction_reason: 'Active job in progress.',
  });
  assert.equal(blockedAvail.availability, 'busy');
  assert.equal(blockedAvail.can_set_available, false);
  assert.equal(blockedAvail.restriction_reason, 'Active job in progress.');

  const unconfiguredAvail = normalizeMechanicAvailabilityResponse(null);
  assert.equal(unconfiguredAvail.availability, null);
  assert.equal(unconfiguredAvail.can_set_available, false);
});

test('Phase 08.4: assistance requests fail closed when visibility_available is false', () => {
  const normalized = normalizeAssistanceRequestsApiResponse({
    requests: [{ id: 'mr-should-not-leak' }],
    visibility_available: false,
    visibility_reason: 'Pending customer requests await Phase 17 dispatch.',
    total_available: false,
    total: 0,
    has_more: false,
    next_cursor: null,
  });

  assert.equal(normalized.visibility_available, false);
  assert.equal(normalized.requests.length, 0);
  assert.equal(normalized.total_available, false);
  assert.match(normalized.visibility_reason, /Phase 17/);
});

test('Phase 08.4: assigned job payload preserves 0 vs null costs and multi-job metadata', () => {
  const zeroCostJob = normalizeAssignedJobPayload({
    id: 'mr-100',
    status: 'in_progress',
    vehicle_snapshot: { make: 'Toyota', model: 'Corolla', year: 2019 },
    estimated_price: 0,
    final_price: null,
    currency: 'LKR',
  });
  assert.equal(zeroCostJob.estimated_price, 0);
  assert.equal(zeroCostJob.final_price, null);
  assert.equal(zeroCostJob.vehicle_snapshot.make, 'Toyota');

  const activeJobs = normalizeActiveJobsApiResponse({
    active_jobs: [
      { id: 'mr-100', status: 'in_progress', estimated_price: 0, final_price: null },
      { id: 'mr-101', status: 'accepted', estimated_price: 5500, final_price: 6000 },
    ],
    active_jobs_count: 2,
    has_multiple_active_jobs: true,
    is_truncated: false,
    has_more: false,
    next_cursor: null,
  });

  assert.equal(activeJobs.active_jobs.length, 2);
  assert.equal(activeJobs.active_jobs_count, 2);
  assert.equal(activeJobs.has_multiple_active_jobs, true);
  assert.equal(activeJobs.is_truncated, false);
  assert.equal(activeJobs.active_jobs[0].estimated_price, 0);
  assert.equal(activeJobs.active_jobs[0].final_price, null);
  assert.equal(activeJobs.active_jobs[1].estimated_price, 5500);
});

test('Phase 08.5: historical job normalization excludes rejected/active, preserves 0 vs null costs, and handles truncation', () => {
  assert.equal(normalizeHistoricalJobPayload({ id: 'r1', status: 'rejected' }), null);
  assert.equal(normalizeHistoricalJobPayload({ id: 'r2', status: 'in_progress' }), null);
  assert.equal(normalizeHistoricalJobPayload({ id: 'r3', status: 'unknown' }), null);

  const comp = normalizeHistoricalJobPayload({
    id: 'hist-1',
    status: 'completed',
    estimated_price: 0,
    final_price: 0,
    labour_charge: null,
    other_charges: 'NaN',
    completed_at: '2026-12-10T18:45:00.500Z',
  });
  assert.equal(comp.is_read_only, true);
  assert.equal(comp.estimated_price, 0);
  assert.equal(comp.final_price, 0);
  assert.equal(comp.labour_charge, null);
  assert.equal(comp.other_charges, null);

  const truncatedRes = normalizeJobHistoryApiResponse({
    jobs: [
      comp,
      { id: 'hist-rej', status: 'rejected' },
      { id: 'hist-canc', status: 'cancelled', cancellation_reason: 'Owner towed', cancelled_from_status: 'en_route' },
    ],
    total: 2,
    total_available: false,
    is_truncated: true,
    has_more: true,
    next_cursor: 'hist-canc',
    summary: { completed_jobs_count: 1, cancelled_jobs_count: 1, total_available: false, is_truncated: true },
  });

  assert.equal(truncatedRes.jobs.length, 2);
  assert.equal(truncatedRes.is_truncated, true);
  assert.equal(truncatedRes.total_available, false);
  assert.equal(truncatedRes.total, null);
  assert.equal(truncatedRes.summary.completed_jobs_count, null);
  assert.equal(truncatedRes.summary.cancelled_jobs_count, null);
  assert.equal(truncatedRes.jobs[1].cancelled_from_status, 'en_route');
});

test('Phase 08.6: review normalization, summary truncation, and reply payload allowlist', () => {
  assert.equal(normalizeMechanicReviewPayload({ id: 'r1', rating: 6 }), null);
  assert.equal(normalizeMechanicReviewPayload({ id: 'r2', rating: 4.5 }), null);

  const strReview = normalizeMechanicReviewPayload({
    id: 'rev-1',
    rating: 5,
    comment: 'Great service.',
    provider_reply: 'Thank you!',
    provider_reply_at: '2026-12-10T12:00:00Z',
    can_reply: true,
  });
  assert.equal(strReview.has_reply, true);
  assert.equal(strReview.provider_reply.text, 'Thank you!');
  assert.equal(strReview.can_reply, true);

  const emptySummary = normalizeMechanicReviewSummaryResponse({
    total_reviews: 0,
    average_rating: null,
    total_available: true,
    is_truncated: false,
  });
  assert.equal(emptySummary.total_reviews, 0);
  assert.equal(emptySummary.average_rating, null);

  const truncatedReviews = normalizeMechanicReviewsApiResponse({
    reviews: [strReview],
    total: 1,
    total_available: false,
    is_truncated: true,
    summary: { total_reviews: 1, average_rating: 5, total_available: false, is_truncated: true },
  });
  assert.equal(truncatedReviews.total, null);
  assert.equal(truncatedReviews.summary.total_available, false);
  assert.equal(truncatedReviews.summary.average_rating, null);

  assert.equal(buildMechanicReviewReplyPayload('   ').valid, false);
  assert.deepEqual(buildMechanicReviewReplyPayload('  Thank you for choosing us!  ').payload, {
    reply: 'Thank you for choosing us!',
  });
});

test('Phase 08.7: support ticket normalization, summary truncation, and payload allowlisting', () => {
  const tkt = normalizeSupportTicketPayload({
    id: 'tkt-1',
    subject: 'Payout query',
    category: 'Account & Verification',
    priority: 'Medium',
    description: 'Need help with payout.',
    status: 'resolved',
    messages: [{ id: 'm1', sender_role: 'Support Staff', message: 'Resolved now.' }],
  });
  assert.equal(tkt.status, 'resolved');
  assert.equal(tkt.can_reply, false);
  assert.equal(tkt.can_close, true);
  assert.equal(tkt.messages.length, 1);

  const trunc = normalizeSupportTicketsApiResponse({
    tickets: [tkt],
    total: 1,
    total_available: false,
    is_truncated: true,
    summary: { total_tickets: 1, open_tickets: 0, total_available: false, is_truncated: true },
  });
  assert.equal(trunc.total, null);
  assert.equal(trunc.summary.total_tickets, null);
  assert.equal(trunc.summary.total_available, false);

  assert.equal(
    buildSupportTicketCreatePayload({
      subject: 'App issue',
      category: 'Technical Issue',
      priority: 'High',
      description: 'Detailed issue description here.',
    }).valid,
    true
  );
  assert.equal(buildSupportTicketReplyPayload('   ').valid, false);
  assert.deepEqual(buildSupportTicketReplyPayload('  Follow up message  ').payload, {
    message: 'Follow up message',
  });
});

test('Phase 08.8: dashboard and recent activities normalization preserves unavailable vs zero and safe paths', () => {
  const dash = normalizeMechanicDashboardResponse({
    assistance_requests: { available: true, visibility_available: false, new_requests_count: 5 },
    active_jobs: { available: true, active_jobs_count: 0, total_available: true, is_truncated: false },
    job_history: { available: true, completed_jobs_count: 3, cancelled_jobs_count: 0, total_available: false, is_truncated: true },
    rating_summary: { available: true, total_reviews: 0, average_rating: null, total_available: true, is_truncated: false },
  });
  assert.equal(dash.assistance_requests.new_requests_count, null);
  assert.equal(dash.active_jobs.active_jobs_count, 0);
  assert.equal(dash.job_history.completed_jobs_count, null);
  assert.equal(dash.rating_summary.total_reviews, 0);
  assert.equal(dash.rating_summary.average_rating, null);

  const feed = normalizeMechanicRecentActivitiesResponse({
    activities: [
      {
        event_id: 'active_1',
        event_type: 'active_job',
        title: 'Active Job EM-1',
        occurred_at: '2026-12-12T10:00:00Z',
        target_path: 'https://evil.example.com',
      },
      {
        event_id: 'ticket_1',
        event_type: 'support_ticket',
        title: 'Support Ticket MC-TKT-1',
        occurred_at: '2026-12-12T09:00:00Z',
        target_path: '/mechanic/help-support?tab=tickets&ticketId=tkt-1',
      },
    ],
    is_complete: true,
    incomplete_sources: [],
  });
  assert.equal(feed.activities.length, 2);
  assert.equal(feed.activities[0].target_path, '/mechanic/dashboard');
  assert.equal(feed.activities[1].target_path, '/mechanic/help-support?tab=tickets&ticketId=tkt-1');
});
