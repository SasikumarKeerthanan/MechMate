# MechMate – Mechanic Frontend Completion Summary (Phase 07)

**Completion Status:** `Frontend implementation complete — manual browser acceptance pending`

## 1. Implemented Pages & Route Inventory
All six Mechanic operational routes sit inside `ProtectedRoute` (`allowedRoles={['Mechanic']}`, `loginPath="/provider/login"`, `requireApprovedProvider`, `requireVerifiedEmail={true}`) and render inside `MechanicLayout` + `MechanicProvider`:

| ID | Page | Route | Component | Internal Sections / Tabs |
|---|---|---|---|---|
| MC01 | Dashboard | `/mechanic/dashboard` | `MechanicDashboard.jsx` | Availability toggle, KPI summary cards, quick actions, new requests & active job previews, recent activity, rating summary |
| MC02 | Assistance Requests | `/mechanic/assistance-requests` | `MechanicAssistanceRequestsPage.jsx` | `New Requests` (`?tab=new`), `Request Details` (`?tab=details&requestId=<id>`), `AcceptRequestModal`, `RejectRequestModal` |
| MC03 | Active Jobs | `/mechanic/active-jobs` | `MechanicActiveJobsPage.jsx` | `Job Overview` (`?tab=overview`), `Navigation` (`?tab=navigation&requestId=<id>`), `Repair Progress` (`?tab=progress&requestId=<id>`), `CompleteJobModal`, `CancelJobModal` |
| MC04 | Job History & Reviews | `/mechanic/job-history` | `MechanicJobHistoryPage.jsx` | `Completed Jobs` (`?tab=completed`), `Cancelled Jobs` (`?tab=cancelled`), `Customer Reviews` (`?tab=reviews`), `HistoricalJobDetailsModal` |
| MC05 | My Profile & Settings | `/mechanic/profile-settings` | `MechanicProfileSettingsPage.jsx` | `Personal Details`, `Professional Details`, `Skills & Vehicles`, `Availability`, `Security` (`?tab=...`) |
| MC06 | Help & Support | `/mechanic/help-support` | `MechanicHelpSupportPage.jsx` | `Support Tickets` (`?tab=tickets&ticketId=<id>`), `FAQs` (`?tab=faq`), `CreateSupportTicketModal`, `SupportTicketDetailsModal` |

`/mechanic` redirects to `/mechanic/dashboard`. Zero active Mechanic routes render `MechanicPlaceholderPage.jsx`.

## 2. Shared Frontend Architecture & Policies
- **Demonstration Mode Isolation**: Controlled strictly by `import.meta.env.DEV && import.meta.env.VITE_ENABLE_MECHANIC_DEMO === 'true'` (`isMechanicDemoModeEnabled`). Production builds never load demonstration fixtures. In normal mode, unavailable business data displays `Unavailable` or honest Phase 08 / 16 / 17 / 18 integration notices without fake zeroes or fake ratings (`Not Rated` when 0 eligible reviews exist).
- **Account-Scoped State Isolation**: `MechanicContext` resets all state (`availability`, `assistanceRequests`, `activeJobs`, `completedJobs`, `cancelledJobs`, `reviews`, `notifications`, profile drafts, `profileAvatarUrl`, and `supportTickets`) on `sessionKey` change/logout, revoking temporary avatar object URLs and persisting nothing to `localStorage`, `sessionStorage`, `IndexedDB`, or Firestore.
- **Canonical Job Lifecycle & Costs**: `accepted -> en_route -> arrived -> in_progress -> completed`, with pre-arrival cancellation permitted in `accepted` or `en_route` (`CancelJobModal`). Monetary calculations in `mechanicJobState.js` use integer minor units (cents), keep `LKR 0.00` distinct from `Unavailable`, and separate `Estimated Cost`, `Final Cost`, and `Payment Status (Pending Phase 17)`.
- **Availability Synchronisation**: Single-active-job demonstration policy transitions `available -> busy` on acceptance, blocks switching to `available` while an active job exists, restores `busy -> available` when the active job closes, and preserves an intentionally `offline` state.
- **Reviews & Provider Replies**: `computeMechanicRatingSummary` and `computeMechanicRatingDistribution` include only published, non-flagged integer 1–5 ratings. `normalizeProviderReply` safely handles string, object, and null `provider_reply` values.
- **Genuine Authentication & Password Change**: `AuthContext.changePassword` and `PasswordInput` are reused on `/mechanic/profile-settings?tab=security` for genuine Firebase Authentication reauthentication and password updates, completely separate from demonstration profile state.

## 3. Automated Verification Baseline
- **Backend API Route Count**: `132` (`53` Vehicle Owner endpoints; `0` Mechanic business endpoints added).
- **Backend Regression Suite**: `65 passed (454 assertions)` across all 14 isolated PHPUnit suites.
- **Frontend Behavioural Tests**: `34` tests passed, `0` failed (`vehicleOwnerValidation.test.mjs` + `mechanicValidation.test.mjs`).
- **Frontend Production Build**: Passed (`npm run build`).
- **Live Firestore / Auth Mutations**: `0` live Firestore reads/writes and `0` live authentication mutations during automated verification.

## 4. Pending Manual Browser Acceptance & Deferred Phases
- **Pending Manual QA**: `MC-11`, `MC-13`, `MC-26`, `MC-39`, `MC-54`, `MC-71` (live browser workflow walkthroughs and responsive checks at `1440px`, `1024px`, `768px`, and `390px`).
- **Deferred Backend / External Integrations**:
  - **Phase 08**: Mechanic backend APIs (profile, avatar storage, skills/vehicles, working hours, availability, request retrieval, history retrieval, review replies, support tickets).
  - **Phase 16**: Google Maps rendering and service-area map integration.
  - **Phase 17**: Transactional dispatch, live GPS tracking, job status persistence, and payment/invoicing workflows.
  - **Phase 18**: Cross-role real-time notifications and support/customer messaging delivery.
