# MechMate – Mechanic Frontend Verification (Phase 07)

## 1. Phase 07 Development Plan
- **07.1 (Complete)**: Mechanic layout, sidebar, header, protected routing, demonstration context, and Dashboard.
- **07.2 (Complete)**: Assistance Requests (`New Requests`, `Request Details`, search/filters/sorting, demonstration acceptance/rejection modals, single-active-job policy, and approved Mechanic login redirect fix).
- **07.3 (Complete)**: Active Jobs (`Job Overview`, `Navigation`, `Repair Progress`, canonical request/job state machine, repair notes, materials & LKR cost preparation, completion & cancellation modals, availability sync, and Dashboard integration).
- **07.4 (Complete)**: Job History & Reviews (`Completed Jobs`, `Cancelled Jobs`, `Customer Reviews`, `HistoricalJobDetailsModal`, `Asia/Colombo` date filtering, rating distribution, normalized `provider_reply` display, and demonstration-only review replies).
- **07.5 (Complete)**: My Profile & Settings (`Personal Details`, `Professional Details`, `Skills & Vehicles`, `Availability`, `Security` with Firebase password change) and Help & Support (`Support Tickets`, `FAQs`).
- **07.6 (Complete)**: Complete Mechanic frontend integration, cross-page verification, behavioural regression tests, and Phase 08 backend preparation (`Frontend implementation complete — manual browser acceptance pending`).

## 2. Approved Six-Page Structure & Routes
| ID | Page | Route | Current State (Phase 07.1) |
|---|---|---|---|
| MC01 | Dashboard | `/mechanic/dashboard` | Implemented (`MechanicDashboard.jsx`; Phase 08.8 live summary & recent activities connected) |
| MC02 | Assistance Requests | `/mechanic/assistance-requests` | Implemented (`MechanicAssistanceRequestsPage.jsx`) |
| MC03 | Active Jobs | `/mechanic/active-jobs` | Implemented (`MechanicActiveJobsPage.jsx` + `ActiveJobOverviewTab`, `ActiveJobNavigationTab`, `ActiveJobProgressTab`, `CompleteJobModal`, `CancelJobModal`) |
| MC04 | Job History & Reviews | `/mechanic/job-history` | Implemented (`MechanicJobHistoryPage.jsx` + `CustomerReviewsTab`, `HistoricalJobDetailsModal`) |
| MC05 | My Profile & Settings | `/mechanic/profile-settings` | Implemented (`MechanicProfileSettingsPage.jsx`) |
| MC06 | Help & Support | `/mechanic/help-support` | Implemented (`MechanicHelpSupportPage.jsx` + `CreateSupportTicketModal`, `SupportTicketDetailsModal`; Phase 08.7 live APIs connected) |

## 3. Authentication, Approval & Demonstration Mode
- All `/mechanic/*` routes sit inside `ProtectedRoute` (`allowedRoles={['Mechanic', 'Administrator']}`, `loginPath="/provider/login"`, `requireApprovedProvider`, `requireVerifiedEmail={true}`).
- `FirebaseAuthService::computeRedirectTarget` and `PortalStatusPage.jsx` route approved, email-verified `Mechanic` accounts to `/mechanic/dashboard` while keeping pending/rejected/suspended mechanics on `/provider/status`.
- Development demonstration mode requires `import.meta.env.DEV && import.meta.env.VITE_ENABLE_MECHANIC_DEMO === 'true'` (`VITE_ENABLE_MECHANIC_DEMO`). In production or when disabled, Dashboard displays honest unavailable/pending states (never `0` for unavailable counts and never `0` stars for unrated profiles).

## 4. Mechanic Issue Register (MC-01 – MC-13)
| ID | Description | Status | Evidence / Notes | Target Phase |
|---|---|---|---|---|
| MC-01 | Genuine Mechanic auth & redirect verification | Implemented; live QA pending | `FirebaseAuthService` prioritizes `providers` approval status & routes approved Mechanics to `/mechanic/dashboard`; `ProviderLoginPage` fallback updated | Phase 07.2 / QA |
| MC-02 | Mechanic role & provider approval restrictions | Verified by unit tests & inspection | `ProtectedRoute` (`allowedRoles={['Mechanic']}`, `requireApprovedProvider`, `requireVerifiedEmail`) | Phase 07.2 |
| MC-03 | Mechanic demonstration mode isolation | Passed automated unit tests | `isMechanicDemoModeEnabled` requires `DEV && VITE_ENABLE_MECHANIC_DEMO === 'true'` | Phase 07.1 |
| MC-04 | Genuine availability integration | Implemented; live QA pending | Phase 08.3 connected `GET/PATCH /api/mechanic/availability` across Header, Dashboard, and Profile Settings with active-job restriction; live QA pending | Phase 08.3 / QA |
| MC-05 | Genuine assistance request retrieval | Implemented (fail-closed); live QA pending | Phase 08.4 connected `GET /api/mechanic/assistance-requests` and `/{id}`; backend fails closed (`visibility_available: false`) until Phase 17 dispatch matching; live QA pending | Phase 08.4 / 17 |
| MC-06 | Genuine active job retrieval | Implemented (read-only); live QA pending | Phase 08.4 connected `GET /api/mechanic/active-jobs` and `/{id}` across Dashboard & Active Jobs (`has_multiple_active_jobs`, read-only tabs until Phase 17); live QA pending | Phase 08.4 / 17 |
| MC-07 | Genuine completed job history | Implemented (read-only); live QA pending | Phase 08.5 connected `GET /api/mechanic/job-history` and `/{id}` across Dashboard KPIs, `MechanicJobHistoryPage` (Completed & Cancelled tabs), and `HistoricalJobDetailsModal`; Customer Reviews remain deferred to Phase 08.6; live QA pending | Phase 08.5 / 08.6 |
| MC-08 | Genuine customer rating retrieval | Implemented; live QA pending | Phase 08.6 connected `GET /api/mechanic/reviews`, `/summary`, `/{id}`, and `POST /{id}/reply` across `MechanicDashboard`, `MechanicJobHistoryPage`, and `CustomerReviewsTab`; live QA pending | Phase 08.6 / QA |
| MC-09 | Genuine notification integration | Deferred to Phase 18 | Live mode shows Phase 18 pending notice without fake unread counts | Phase 18 |
| MC-10 | Temporary route placeholders | Verified by build | MC02–MC06 render honest `MechanicPlaceholderPage` inside `MechanicLayout` | Phases 07.2–07.5 |
| MC-11 | Responsive Mechanic layout verification | Verified by CSS inspection; browser QA pending | `.mc-*` breakpoints at `1120px`, `960px`, `780px`, `600px`, `560px` | Manual QA |
| MC-12 | Account-scoped state isolation | Verified by source inspection | `MechanicContext` resets all state on `sessionKey` change/logout | Phase 07.1 |
| MC-13 | Manual browser verification | Pending manual verification | Browser login & visual verification with approved Mechanic account pending | Manual QA |
| MC-14 | Administrator access restriction | Passed unit test & inspection | Restricted `/mechanic/*` `ProtectedRoute` strictly to `allowedRoles={['Mechanic']}` | Phase 07.2 |
| MC-15 | Assistance request search & filter consistency | Passed automated unit tests | Case-insensitive search, urgency, vehicle type, breakdown category, stable sort | Phase 07.2 |
| MC-16 | Canonical request detail identification | Verified by source inspection | `?tab=details&requestId=<id>` validates request existence without auto-accepting | Phase 07.2 |
| MC-17 | Customer information disclosure boundaries | Verified by source inspection | `AssistanceRequestDetails` hides `contact_phone` until request acceptance | Phase 07.2 / 08 |
| MC-18 | Demonstration request acceptance integrity | Verified by source inspection | `AcceptRequestModal` + `MechanicContext` enforce pending-only & demo-mode checks | Phase 07.2 |
| MC-19 | Demonstration request rejection validation | Passed automated unit tests | `RejectRequestModal` validates predefined reasons & 5–500 char `Other` explanation | Phase 07.2 |
| MC-20 | Active-job duplication prevention | Verified by source inspection | `acceptAssistanceRequest` checks `activeJobs.some(j => j.request_id === target.id)` | Phase 07.2 |
| MC-21 | Active-job availability policy | Verified by source inspection | Single-active-job demo policy prevents accepting second simultaneous job cleanly | Phase 07.2 / 17 |
| MC-22 | Dashboard request state synchronisation | Verified by source inspection | `MechanicContext` derives Dashboard counts and previews directly from shared state | Phase 07.2 |
| MC-23 | Breakdown location & image limitations | Verified by source inspection | Shows honest `No Breakdown Image Provided` & Maps Phase 16/17 pending notices | Phase 07.2 / 16 |
| MC-24 | Assistance request cross-page navigation | Verified by source inspection | Links from Dashboard, notifications, Details, and Active Job conflict notice verified | Phase 07.2 |
| MC-25 | Genuine acceptance & rejection transaction requirements | Deferred to Phase 08 / 17 | Backend Firestore transaction enforcement assigned to Phase 08 / 17 | Phase 08 / 17 |
| MC-26 | Assistance Requests browser & responsive verification | Pending manual verification | 1440px/1024px/768px/390px visual & interactive browser QA pending | Manual QA |
| MC-27 | Approved & verified Mechanic redirected to provider status | Resolved and verified | User confirmed approved Mechanic login & `/mechanic/dashboard` access after aligning Firestore `approval_status`. Permanent fix: `FirebaseProviderService` atomically syncs `status` + `approval_status` across `providers`, `shops`, `service_centres`, and `users`; `PortalStatusPage` displays `approval_status` & calls `refreshSessionUser()`; temporary `[MC-27]` diagnostics removed | Phase 07.2 |
| MC-28 | Canonical active job identity and request linkage | Passed automated unit tests | `resolveJobByIdentifier` and `executeMechanicJobMutation` preserve `request_id` across Requests, Active Jobs, Dashboard, Notifications, and Job History | Phase 07.3 |
| MC-29 | Job status transition integrity | Passed automated unit tests | `validateJobStatusTransition` enforces `accepted -> en_route -> arrived -> in_progress -> completed`, blocks skipping, reversing, terminal, and unknown states | Phase 07.3 |
| MC-30 | Status history and timestamp consistency | Verified by source inspection | Appends `{ status, previous_status, timestamp, actor_role }` without fabricating missing timestamps; displays times in `Asia/Colombo` | Phase 07.3 |
| MC-31 | Repair notes validation | Passed automated unit tests | `validateRepairNote` enforces trimmed 5–1000 characters; disabled for terminal jobs | Phase 07.3 |
| MC-32 | Materials and repair cost accuracy | Passed automated unit tests | `validateRepairMaterial` & `computeRepairCostSummary` use integer minor units (cents), distinguish `Unavailable` vs `LKR 0.00`, and separate Estimated vs Final cost | Phase 07.3 |
| MC-33 | Completion workflow integrity | Passed automated unit tests | `CompleteJobModal` + `COMPLETE_JOB` require `in_progress`, 10–1000 char summary, valid cost, and prevent duplicate completion | Phase 07.3 |
| MC-34 | Cancellation policy and reason validation | Passed automated unit tests | `CancelJobModal` + `CANCEL_JOB` restrict cancellation to pre-arrival (`accepted`, `en_route`) with predefined reasons + 5–500 char `Other` explanation | Phase 07.3 |
| MC-35 | Terminal job history preservation | Passed automated unit tests | Completed and cancelled records retain full vehicle snapshot, notes, materials, costs, and status history for Phase 07.4 | Phase 07.3 / 07.4 |
| MC-36 | Mechanic availability synchronisation | Passed automated unit tests | `syncAvailabilityAfterJobChange` sets `busy` on active job, blocks switching to `available` while active, restores `busy -> available` on close, preserves `offline` | Phase 07.3 / 08 |
| MC-37 | Dashboard job state synchronisation | Verified by source inspection | `MechanicDashboard` derives counts, active job card, and recent activity feed directly from shared `MechanicContext` state | Phase 07.3 |
| MC-38 | Navigation and location integration limitations | Verified by source inspection | `ActiveJobNavigationTab` displays honest Phase 16 Maps & Phase 17 GPS tracking placeholders without fake ETA/distance | Phase 16 / 17 |
| MC-39 | Active Jobs browser and responsive verification | Pending manual verification | Interactive browser testing across `1440px`, `1024px`, `768px`, and `390px` viewports pending | Manual QA |
| MC-40 | Genuine job persistence and transactional progression requirements | Deferred to Phase 08 / 17 | No Mechanic job APIs or Firestore writes added in Phase 07.3; server-side Firestore transactions scheduled for Phase 08 & 17 | Phase 08 / 17 |
| MC-41 | Completed job history classification | Passed automated unit tests | `getCanonicalCompletedJobs` filters to `completed` and deduplicates by `request_id \|\| id` | Phase 07.4 |
| MC-42 | Cancelled job and rejected request distinction | Passed automated unit tests | `getCanonicalCancelledJobs` excludes `rejected`, `pending`, active, and `unknown` records | Phase 07.4 |
| MC-43 | Historical job search and date filtering | Passed automated unit tests | `filterAndSortHistoricalJobs` supports case-insensitive search, `Asia/Colombo` inclusive/exclusive day boundaries with fractional seconds, and `cost_asc`/`cost_desc` | Phase 07.4 |
| MC-44 | Historical repair snapshot preservation | Verified by source inspection | `HistoricalJobDetailsModal` renders stored vehicle snapshot, notes, materials, and `status_history` read-only | Phase 07.4 |
| MC-45 | Historical repair cost accuracy | Passed automated unit tests | Reuses cent-based `computeRepairCostSummary`; keeps `LKR 0.00` distinct from `Unavailable` and Estimated vs Final vs Payment Status | Phase 07.4 |
| MC-46 | Terminal record mutation protection | Passed automated unit tests | `executeMechanicJobMutation` rejects mutations on completed/cancelled records; Job History UI is strictly read-only | Phase 07.4 / 08 |
| MC-47 | Customer review eligibility and rating consistency | Passed automated unit tests | Excludes pending, flagged, removed, and non-integer/out-of-range ratings; shows `Not Rated` when 0 eligible reviews exist | Phase 07.4 |
| MC-48 | Rating distribution accuracy | Passed automated unit tests | `computeMechanicRatingDistribution` calculates 5★–1★ counts & percentages with zero-division protection | Phase 07.4 |
| MC-49 | Provider reply normalisation | Passed automated unit tests | `normalizeProviderReply` normalises string, object, and null replies so raw objects never render as React children | Phase 07.4 |
| MC-50 | Demonstration provider reply integrity | Passed automated unit tests | `applyMechanicReviewReply` enforces 5–1000 char text, eligible published status, single-reply-per-review, and ownership checks in demo mode only | Phase 07.4 / 18 |
| MC-51 | Historical job and review navigation | Verified by source inspection | Supports `?tab=completed\|cancelled\|reviews`, `&requestId=<id>`, `&reviewId=<id>`, and cross-links between Completed Jobs and Reviews | Phase 07.4 |
| MC-52 | Dashboard history synchronisation | Verified by source inspection | `MechanicContext` derives `completedJobsCount`, `cancelledJobsCount`, and `ratingSummary` from canonical shared state | Phase 07.4 |
| MC-53 | Genuine history and review backend requirements | Deferred to Phase 08 / 18 | No Mechanic history or review reply APIs added in Phase 07.4; backend persistence assigned to Phase 08 & Phase 18 | Phase 08 / 18 |
| MC-54 | Job History & Reviews browser and responsive verification | Pending manual verification | Interactive browser QA across `1440px`, `1024px`, `768px`, and `390px` viewports pending | Manual QA |
| MC-55 | Authenticated identity and demonstration profile separation | Verified by source inspection | `MechanicProfileSettingsPage` derives email, role, email verification, and approval strictly from `AuthContext.user` | Phase 07.5 |
| MC-56 | Personal profile validation | Passed automated unit tests | `validateMechanicPersonalProfile` enforces Sri Lankan phone (`MECHANIC_SL_PHONE_REGEX`), 5-digit postal code, and trimmed lengths | Phase 07.5 |
| MC-57 | Profile image preview and file validation | Passed automated unit tests | `validateMechanicProfileImageFile` enforces JPEG/PNG/WebP <= 2 MB; `MechanicContext` revokes object URLs on replace/remove/logout | Phase 07.5 / 08 |
| MC-58 | Professional information and verification protection | Passed automated unit tests | `validateMechanicProfessionalProfile` keeps self-declared fields separate from read-only onboarding/approval status | Phase 07.5 / 08 |
| MC-59 | Skill and supported vehicle validation | Passed automated unit tests | `validateMechanicSkillsAndVehicles` deduplicates and validates against canonical skill and vehicle lists | Phase 07.5 |
| MC-60 | Working-hour validation | Passed automated unit tests | `validateWorkingHoursSchedule` enforces 7-day `HH:MM` format in `Asia/Colombo` and rejects overnight schedules | Phase 07.5 / 08 |
| MC-61 | Availability and active-job synchronisation | Passed automated unit tests | Availability tab shares `MechanicContext.setDemoAvailability` and enforces single-active-job & `offline` rules | Phase 07.5 / 08 |
| MC-62 | Service-area representation | Passed automated unit tests | `validateServiceAreaConfig` validates Sri Lankan district, city, radius (1–200 km), and duplicate areas without Maps APIs | Phase 07.5 / 16 |
| MC-63 | Secure password management | Passed unit tests; live QA pending | Security tab reuses `AuthContext.changePassword` (Firebase reauthentication) + `PasswordInput`; never simulates success | Phase 07.5 / QA |
| MC-64 | Support ticket creation and validation | Passed automated unit tests | `executeSupportTicketMutation` enforces subject/description/category/priority validation and duplicate-ticket protection | Phase 07.5 / 08 |
| MC-65 | Support ticket ownership and account isolation | Passed automated unit tests | Tickets are tagged with `owner_session_key` and cleared on logout/account switch | Phase 07.5 |
| MC-66 | Ticket conversation and reply integrity | Passed automated unit tests | `REPLY_TICKET` appends validated replies without mutating earlier messages or fabricating support responses | Phase 07.5 / 18 |
| MC-67 | Ticket closure and terminal-state protection | Passed automated unit tests | `CLOSE_TICKET` sets `closed` + `closed_at`, blocks duplicate closure & post-close replies, and never counts `closed` as `resolved` | Phase 07.5 / 08 |
| MC-68 | FAQ accuracy and search | Passed automated unit tests | `filterMechanicFaqs` searches accurate Phase 07.1–07.5 FAQs in both demo and live modes | Phase 07.5 |
| MC-69 | Profile and support cross-page integration | Verified by source inspection | Dashboard/header links, `?tab=` query params, and shared availability state operate across all 6 Mechanic pages | Phase 07.5 |
| MC-70 | Genuine profile and support backend requirements | Deferred to Phase 08 / 18 | No Mechanic profile, avatar, availability, or support ticket APIs added in Phase 07.5 | Phase 08 / 18 |
| MC-71 | Profile and support browser and responsive verification | Pending manual verification | Interactive browser QA across `1440px`, `1024px`, `768px`, and `390px` viewports pending | Manual QA |

## 5. Phase 07.3 Active Jobs Contracts & Policies
- **Route & Query Parameters**: `/mechanic/active-jobs` supports `?tab=overview`, `?tab=navigation&requestId=<id>`, and `?tab=progress&requestId=<id>` (and accepts `jobId` via `resolveJobByIdentifier`). URL parameters never trigger automatic status transitions; terminal records open in read-only mode with a link to `/mechanic/job-history`.
- **Pre-Arrival Cancellation Policy**: Ordinary mechanic cancellation is permitted only in `accepted` or `en_route`. Once `arrived` or `in_progress`, cancellation is disabled in the UI and state reducer with an explanation directing the mechanic to complete the repair or contact support.
- **Availability Synchronisation Policy**: Accepting a request transitions `available` -> `busy` (while preserving `offline`). While an active job exists, `available` cannot be selected. Completing or cancelling the last active job transitions `busy` -> `available` without overriding an intentionally `offline` state.
- **Customer Privacy & Maps Boundaries**: Customer phone numbers are display-only demo fixtures (no `tel:` links); Google Maps APIs, device geolocation, shop inventory deductions, invoicing, and payments remain disabled until Phases 08, 16, 17, and 18.

## 6. Phase 07.4 Job History & Reviews Contracts & Policies
- **Route & Query Parameters**: `/mechanic/job-history` supports `?tab=completed`, `?tab=cancelled`, `?tab=reviews`, `&requestId=<id>`, and `&reviewId=<id>` without mutating records via URL navigation.
- **Provider Reply Policy**: One demonstration-only provider reply per eligible published review (`5–1000` trimmed characters). Existing replies may be edited in demonstration mode (`updated_at` updated while preserving `replied_at`) without creating duplicate replies, deleting replies unrestrictedly, or altering customer ratings/moderation fields.
- **Date Filtering & Cost Sorting**: `completed_at` and `cancelled_at` are evaluated in `Asia/Colombo` calendar-day boundaries (inclusive `From Date` and `To Date`, supporting fractional-second ISO timestamps); missing timestamps are never fabricated. Final-cost sorting (`cost_asc`/`cost_desc`) applies only to Completed Jobs and ranks `LKR 0.00` numerically while placing `Unavailable` (`null`) last.

## 7. Phase 07.5 Profile & Support Contracts & Policies
- **Routes & Query Parameters**: `/mechanic/profile-settings` supports `?tab=personal|professional|skills|availability|security`; `/mechanic/help-support` supports `?tab=tickets|faq` and `&ticketId=<id>` without mutating state via URL navigation.
- **Security & Password Workflow**: Account Security displays verified email, role, and approval status strictly from `AuthContext.user`. Password changes reuse `AuthContext.changePassword` (Firebase Authentication reauthentication + `updatePassword`), keeping genuine security mutations separate from demonstration profile edits.
- **Support Ticket Summary & Lifecycle**: `In Progress / Awaiting` counts `in_progress` and `awaiting_response`; `Resolved` counts `resolved` only (`closed` is tracked separately and never counted as `resolved`). Closed tickets reject replies and further closures; file attachments remain disabled pending Phase 08.
