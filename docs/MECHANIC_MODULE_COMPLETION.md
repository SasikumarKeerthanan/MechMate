# MechMate – Mechanic Module Completion & Phase 09 Handover

> **Completion Status:** Mechanic frontend and backend foundations implemented (Phases `07.1`–`07.6` and `08.1`–`08.8`). Live browser acceptance, live Firestore persistence verification, and deferred cross-role operational integrations (Phases `16`–`18`) remain pending.

---

## 1. Module Overview & Implemented Pages
All six Mechanic portal routes sit inside `ProtectedRoute` (`allowedRoles={['Mechanic']}`, `loginPath="/provider/login"`, `requireApprovedProvider`, `requireVerifiedEmail={true}`):
1. `MC01` – **Dashboard** (`/mechanic/dashboard`, `MechanicDashboard.jsx`)
2. `MC02` – **Assistance Requests** (`/mechanic/assistance-requests`, `MechanicAssistanceRequestsPage.jsx`)
3. `MC03` – **Active Jobs** (`/mechanic/active-jobs`, `MechanicActiveJobsPage.jsx`)
4. `MC04` – **Job History & Reviews** (`/mechanic/job-history`, `MechanicJobHistoryPage.jsx`, `CustomerReviewsTab.jsx`, `HistoricalJobDetailsModal.jsx`)
5. `MC05` – **My Profile & Settings** (`/mechanic/profile-settings`, `MechanicProfileSettingsPage.jsx`)
6. `MC06` – **Help & Support** (`/mechanic/help-support`, `MechanicHelpSupportPage.jsx`, `CreateSupportTicketModal.jsx`, `SupportTicketDetailsModal.jsx`)

---

## 2. Implemented Backend Services & Complete API Inventory (`33` Mechanic Endpoints)
All `33` Mechanic routes are registered in [api.php](file:///d:/Semister%2006/Industry%20Project/MechMate-main/backend/routes/api.php) under `['firebase.auth', 'role:Mechanic']` and resolve trusted identity via `MechanicAuth::resolve()`:
- **Phase 08.2 (`7` routes)** – `MechanicProfileController` / `FirebaseMechanicProfileService`:
  `GET/PATCH /api/mechanic/profile`, `GET/PATCH /api/mechanic/profile/professional`, `POST/GET/DELETE /api/mechanic/profile/avatar`
- **Phase 08.3 (`8` routes)** – `MechanicPreferencesController` / `FirebaseMechanicPreferencesService`:
  `GET/PATCH /api/mechanic/preferences`, `GET/PATCH /api/mechanic/working-hours`, `GET/PATCH /api/mechanic/service-areas`, `GET/PATCH /api/mechanic/availability`
- **Phase 08.4 (`4` routes)** – `MechanicActivityController` / `FirebaseMechanicActivityService`:
  `GET /api/mechanic/assistance-requests` (fail-closed), `GET /api/mechanic/assistance-requests/{id}`, `GET /api/mechanic/active-jobs`, `GET /api/mechanic/active-jobs/{id}`
- **Phase 08.5 (`2` routes)** – `MechanicActivityController` / `FirebaseMechanicActivityService`:
  `GET /api/mechanic/job-history`, `GET /api/mechanic/job-history/{id}`
- **Phase 08.6 (`4` routes)** – `MechanicReviewController` / `FirebaseMechanicReviewService`:
  `GET /api/mechanic/reviews`, `GET /api/mechanic/reviews/summary`, `GET /api/mechanic/reviews/{id}`, `POST /api/mechanic/reviews/{id}/reply`
- **Phase 08.7 (`6` routes)** – `MechanicSupportController` / `FirebaseMechanicSupportService`:
  `GET /api/mechanic/support-tickets`, `GET /api/mechanic/support-tickets/summary`, `GET /api/mechanic/support-tickets/{id}`, `POST /api/mechanic/support-tickets`, `POST /api/mechanic/support-tickets/{id}/reply`, `PATCH /api/mechanic/support-tickets/{id}/close`
- **Phase 08.8 (`2` routes)** – `MechanicDashboardController` / `FirebaseMechanicDashboardService`:
  `GET /api/mechanic/dashboard`, `GET /api/mechanic/dashboard/recent-activities`

---

## 3. Shared Architecture, Isolation & Security Summary
- **Shared Collections**: `users`, `providers` (`type: 'mechanic'`), `mechanic_requests`, `reviews`, `support_tickets`, and `support_tickets/{id}/messages`. Zero duplicate Mechanic-only collections were introduced.
- **Demonstration Mode**: Strictly gated behind `import.meta.env.DEV && import.meta.env.VITE_ENABLE_MECHANIC_DEMO === 'true'`; disabled in production builds and never activated on API failure.
- **Account Isolation**: `MechanicContext` clears all state, revokes avatar object URLs, aborts in-flight requests (`AbortController`), and advances sequence counters on `sessionKey` change/logout.
- **Pending Live QA**: Zero live Firestore reads/writes or live browser QA were performed during Phase 08 isolated verification.

---

## 4. Phase 09 Handover Findings (Database Restructuring & Index Prep)
1. **Assignment Aliases on `mechanic_requests`**: Currently 5 aliases (`assigned_mechanic_uid`, `mechanic_uid`, `assigned_mechanic_id`, `mechanic_id`, `provider_id`) are queried independently (`QUERY_LIMIT = 100` each). Phase 09 should standardize canonical `assigned_mechanic_uid` + `assigned_mechanic_id` and add composite indexes `(assigned_mechanic_uid, status, completed_at DESC)` and `(assigned_mechanic_uid, status, cancelled_at DESC)`.
2. **Provider Approval Field Consistency**: Preserve atomic synchronization of `status` and `approval_status` across `providers`, `shops`, `service_centres`, and `users` (`MC-27`).
3. **Legacy Review Attribution**: Legacy `reviews` lacking `activity_id` or `owner_uid` remain read-only (`can_reply: false`) until backfilled/normalized in Phase 09.
4. **Support Ticket Role Mapping**: Legacy `support_tickets` without `owner_role` are excluded from Mechanic results; Phase 09/11 should backfill `owner_role` for Administrator support portal compatibility.
5. **Local Private File Storage**: Mechanic avatars and provider onboarding documents use Laravel `local` disk; multi-instance deployment requires shared/object storage in Phase 20.
6. **Deferred Operational Phases**: Google Maps & geocoding (Phase 16), dispatch/accept/reject/job progression/notes/materials/costs (Phase 17), notifications & monitoring (Phase 18).
