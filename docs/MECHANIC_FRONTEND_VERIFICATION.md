# MechMate – Mechanic Frontend Verification (Phase 07)

## 1. Phase 07 Development Plan
- **07.1 (Complete)**: Mechanic layout, sidebar, header, protected routing, demonstration context, and Dashboard.
- **07.2 (Complete)**: Assistance Requests (`New Requests`, `Request Details`, search/filters/sorting, demonstration acceptance/rejection modals, single-active-job policy, and approved Mechanic login redirect fix).
- **07.3 (Pending)**: Active Jobs (`Job Overview`, `Navigation`, `Repair Progress`).
- **07.4 (Pending)**: Job History & Reviews (`Completed Jobs`, `Cancelled Jobs`, `Customer Reviews`).
- **07.5 (Pending)**: My Profile & Settings and Help & Support.
- **07.6 (Pending)**: Complete Mechanic frontend integration and verification.

## 2. Approved Six-Page Structure & Routes
| ID | Page | Route | Current State (Phase 07.1) |
|---|---|---|---|
| MC01 | Dashboard | `/mechanic/dashboard` | Implemented (`MechanicDashboard.jsx`) |
| MC02 | Assistance Requests | `/mechanic/assistance-requests` | Implemented (`MechanicAssistanceRequestsPage.jsx`) |
| MC03 | Active Jobs | `/mechanic/active-jobs` | Phase 07.3 placeholder (`MechanicPlaceholderPage`) |
| MC04 | Job History & Reviews | `/mechanic/job-history` | Phase 07.4 placeholder (`MechanicPlaceholderPage`) |
| MC05 | My Profile & Settings | `/mechanic/profile-settings` | Phase 07.5 placeholder (`MechanicPlaceholderPage`) |
| MC06 | Help & Support | `/mechanic/help-support` | Phase 07.5 placeholder (`MechanicPlaceholderPage`) |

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
| MC-04 | Genuine availability integration | Deferred to Phase 08 / 17 | Demo-only toggle in Phase 07.1; header & Dashboard show pending notice in live mode | Phase 08 / 17 |
| MC-05 | Genuine assistance request retrieval | Deferred to Phase 08 / 17 | Demo preview only in Phase 07.1; placeholder route active | Phase 07.2 / 08 |
| MC-06 | Genuine active job retrieval | Deferred to Phase 08 / 17 | Demo preview only in Phase 07.1; placeholder route active | Phase 07.3 / 08 |
| MC-07 | Genuine completed job history | Deferred to Phase 08 / 17 | Demo count only in Phase 07.1; placeholder route active | Phase 07.4 / 08 |
| MC-08 | Genuine customer rating retrieval | Deferred to Phase 08 | `computeMechanicRatingSummary` excludes unpublished/flagged reviews; live API pending Phase 08 | Phase 07.4 / 08 |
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
