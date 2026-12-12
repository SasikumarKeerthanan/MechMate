# MechMate – Mechanic API Contract (Phase 08 Proposals)

> [!NOTE]
> **Implementation Status (Phase 08.8):** All `33` Mechanic endpoints (`08.2`–`08.8`) are now implemented (`165` total API routes; `53` Vehicle Owner routes). Only Phase `17`–`18` operational/notification endpoints remain deferred.

## 1. Common Middleware, Auth & Error Contract
- **Middleware Stack**: `firebase.auth` (`FirebaseAuthMiddleware`) + `role:Mechanic` (`RoleMiddleware`) + `MechanicAuth::resolve($request)` inside controllers/services.
- **Identity & Eligibility**: Requires `role === 'Mechanic'`, `provider_type === 'mechanic'`, `email_verified === true`, `status` in `['approved', 'active']`, and `approval_status` in `['approved', 'active']`.
- **Standard Responses**:
  - Success: `{ "status": "ok", "success": true, ... }`
  - Error: `{ "status": "error", "success": false, "message": "..." }` (`401`, `403`, `404`, `409`, `422`, `429`, `500`/`503`). Never exposes raw Firestore exceptions or stack traces.

## 2. Proposed Mechanic Endpoints by Subphase

| Subphase | Method & Path | Purpose | Ownership / Assignment Rule | Status |
|---|---|---|---|---|
| 08.2 | `GET /api/mechanic/profile` | Fetch allowlisted personal profile | `MechanicAuth::resolve` + `providers` identity check | Implemented |
| 08.2 | `PATCH /api/mechanic/profile` | Update personal details (`full_name`, `phone`, `address`, `district`, `city`, `postal_code`) | Allowlist only; syncs linked `users` doc atomically | Implemented |
| 08.2 | `GET /api/mechanic/profile/professional` | Fetch self-declared professional details | Excludes verified onboarding docs | Implemented |
| 08.2 | `PATCH /api/mechanic/profile/professional` | Update self-declared `professional_title`, `experience_years`, `bio`, `qualifications` | Never modifies `approval_status` or `status` | Implemented |
| 08.2 | `POST /api/mechanic/profile/avatar` | Upload Mechanic avatar (JPEG/PNG/WebP <= 2 MB) | Private local storage (`mechanic-avatars/{safeDir}/`) + transactional metadata | Implemented |
| 08.2 | `GET /api/mechanic/profile/avatar` | Stream Mechanic avatar image | Validates storage namespace & MIME type | Implemented |
| 08.2 | `DELETE /api/mechanic/profile/avatar` | Remove Mechanic avatar & clear metadata | Transactional metadata + safe file cleanup | Implemented |
| 08.3 | `GET /api/mechanic/preferences` | Fetch skills, supported vehicle types & breakdown categories | `MechanicAuth::resolve` + `providers` identity check | Implemented |
| 08.3 | `PATCH /api/mechanic/preferences` | Update skills, supported vehicle types & breakdown categories | Canonical allowlists; rejects duplicates & nested objects | Implemented |
| 08.3 | `GET /api/mechanic/working-hours` | Fetch 7-day `Asia/Colombo` schedule | Distinguishes unconfigured (`[]`) vs configured | Implemented |
| 08.3 | `PATCH /api/mechanic/working-hours` | Replace 7-day weekly schedule | Rejects overnight schedules (`close_time <= open_time`) | Implemented |
| 08.3 | `GET /api/mechanic/service-areas` | Fetch primary district, city, additional areas & radius | Distinguishes unconfigured state | Implemented |
| 08.3 | `PATCH /api/mechanic/service-areas` | Update district, city, areas & radius (`1–200` km) | Deduplicates areas; no Maps/geocoding calls | Implemented |
| 08.3 | `GET /api/mechanic/availability` | Fetch availability & active-job restriction state | Queries `mechanic_requests`; fails closed on error | Implemented |
| 08.3 | `PATCH /api/mechanic/availability` | Update `available` / `busy` / `offline` | Blocks `available` (`409`) if active job exists; transactional `providers` write | Implemented |
| 08.4 | `GET /api/mechanic/assistance-requests` | List eligible pending requests (fail-closed until Phase 17 dispatch matching exists) | Returns `visibility_available: false`, `requests: []`, `total_available: false` without exposing unrestricted customer requests | Implemented |
| 08.4 | `GET /api/mechanic/assistance-requests/{id}` | View assigned request details (blocks unassigned/pending requests) | Enforces `MechanicAuth::assertAssignedRequest` + `409` cross-field collision protection; allowlisted fields only | Implemented |
| 17 | `POST /api/mechanic/assistance-requests/{id}/accept` | Accept request transactionally | Single-active-job & pending-only Firestore transaction | Deferred Phase 17 |
| 17 | `POST /api/mechanic/assistance-requests/{id}/reject` | Decline offer without terminating customer request | Predefined reasons + 5–500 char `Other` | Deferred Phase 17 |
| 08.4 | `GET /api/mechanic/active-jobs` | Retrieve current assigned active jobs (`accepted`, `en_route`, `arrived`, `in_progress`) | `MechanicAuth::assertAssignedRequest`, `has_multiple_active_jobs`, `Asia/Colombo` date filters, cursor pagination | Implemented |
| 08.4 | `GET /api/mechanic/active-jobs/{id}` | Retrieve single assigned active job details | `MechanicAuth::assertAssignedRequest` + `409` cross-field collision protection; preserves `0` vs `null` costs | Implemented |
| 17 | `POST /api/mechanic/active-jobs/{id}/status` | Progress `accepted -> en_route -> arrived -> in_progress -> completed` or pre-arrival `cancelled` | Transactional transition + `status_history` append | Deferred Phase 17 |
| 17 | `POST\|PATCH\|DELETE /api/mechanic/active-jobs/{id}/notes` & `/materials` & `PATCH /costs` | Persist repair notes, materials, and LKR cost figures | Active statuses only; integer minor units | Deferred Phase 17 |
| 08.5 | `GET /api/mechanic/job-history` | Paginated `completed` & `cancelled` jobs (`?status=\|type=&q=&vehicle_type=&breakdown_category=&from_date=&to_date=&sort=&cursor=&limit=`) | Read-only; excludes `rejected`/active; `total: null` when truncated; strict privacy allowlist | Implemented |
| 08.5 | `GET /api/mechanic/job-history/{id}` | Read-only historical job details (`vehicle_snapshot`, `repair_notes`, `materials`, `status_history`, `0` vs `null` costs) | Enforces `MechanicAuth::assertAssignedRequest` (404 on missing/unauthorised/non-terminal, 409 on collision); strips private customer contact/GPS | Implemented |
| 08.6 | `GET /api/mechanic/reviews` | Paginated published, non-flagged reviews for Mechanic (`?q=&rating=&reply_status=&from_date=&to_date=&sort=&cursor=&limit=`) | Enforces `MechanicAuth::assertProviderReviewTarget` + verified completed `mechanic_request`; strips private customer data | Implemented |
| 08.6 | `GET /api/mechanic/reviews/summary` | Authoritative rating average (1 decimal), 1–5 star distribution, replied/unreplied counts | Registered before `/reviews/{id}`; returns `total_available: false` when truncated; `average_rating: null` when unrated | Implemented |
| 08.6 | `GET /api/mechanic/reviews/{id}` | Single eligible Mechanic review details | Returns `404` for missing, pending/flagged/removed, or cross-provider reviews | Implemented |
| 08.6 | `POST /api/mechanic/reviews/{id}/reply` | Create or update single provider reply (`{ reply }`, 5–1000 trimmed chars) | Firestore `runTransaction` updates only `provider_reply`, `provider_reply_at`, `updated_at`; requires verified completed job | Implemented |
| 08.7 | `GET /api/mechanic/support-tickets` | Paginated Mechanic-owned support tickets (`?q=&category=&status=&priority=&from_date=&to_date=&sort=&cursor=&limit=`) | Enforces `owner_uid === firebase_uid`, `owner_role === 'Mechanic'`, `provider_id`; strips internal staff notes | Implemented |
| 08.7 | `GET /api/mechanic/support-tickets/summary` | Authoritative ticket counts (`total_tickets`, `open_tickets`, `in_progress_grouped`, `resolved_tickets`, `closed_tickets`) | Registered before `/support-tickets/{id}`; returns `total_available: false` when truncated | Implemented |
| 08.7 | `GET /api/mechanic/support-tickets/{id}` | Single owned support ticket + bounded chronological `messages` subcollection | Returns `404` for missing, cross-role, or other Mechanic's tickets | Implemented |
| 08.7 | `POST /api/mechanic/support-tickets` | Create support ticket (`subject`, `category`, `priority`, `description`) | Derives `owner_uid`, `owner_role: 'Mechanic'`, `provider_id`, `status: 'open'` server-side | Implemented |
| 08.7 | `POST /api/mechanic/support-tickets/{id}/reply` | Append reply to `support_tickets/{id}/messages` (`{ message }`, 5–2000 trimmed chars) | Firestore `runTransaction` allows `open`/`in_progress`/`awaiting_response`; rejects `resolved`/`closed` (`409`) | Implemented |
| 08.7 | `PATCH /api/mechanic/support-tickets/{id}/close` | Close owned support ticket (`status: 'closed'`, `closed_at`, `closed_by_role`) | Firestore `runTransaction` rejects already-closed/unknown statuses (`409`); preserves conversation | Implemented |
| 08.8 | `GET /api/mechanic/dashboard` | Summary KPIs (`profile`, `availability`, `assistance_requests`, `active_jobs`, `job_history`, `rating_summary`, `support_summary`, `capabilities`) | Aggregates existing services with partial-failure isolation; `assistance_requests.visibility_available` stays `false` until Phase 17 | Implemented |
| 08.8 | `GET /api/mechanic/dashboard/recent-activities` | Chronological recent events (`?limit=1..25`) from active/historical jobs, reviews/replies & owned tickets | Deduplicated by `event_id`; excludes private ticket message bodies; reports `is_complete` & `incomplete_sources` | Implemented |

## 3. Existing Shared Endpoints Reused by Mechanics
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/sync-email-verification` (Phase 03/04).
- `GET /api/provider/onboarding`, `POST /api/provider/onboarding/documents` (Phase 04).
- Firebase Authentication client SDK password change (`AuthContext.changePassword`) & reset email.
