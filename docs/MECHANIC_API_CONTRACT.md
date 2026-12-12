# MechMate – Mechanic API Contract (Phase 08 Proposals)

> [!NOTE]
> **Implementation Status (Phase 08.2):** `7` Mechanic profile endpoints (`08.2`) are now implemented (`139` total API routes; `53` Vehicle Owner routes). All other endpoints below remain **proposed contracts** for Phases `08.3`–`08.8` and `17`–`18`.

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
| 08.3 | `PATCH /api/mechanic/preferences` | Update skills, supported vehicle types, working hours, service area | Deduplicated canonical values; rejects overnight hours | Proposed |
| 08.3 | `PATCH /api/mechanic/availability` | Update operational availability (`available`, `busy`, `offline`) | Blocks `available` when an active job exists | Proposed |
| 08.4 | `GET /api/mechanic/assistance-requests` | List eligible pending requests (bounded, masked phone/GPS) | Excludes private contact details before acceptance | Proposed |
| 08.4 | `GET /api/mechanic/assistance-requests/{id}` | View pending or assigned request details | Phone/exact location restricted to assigned Mechanic | Proposed |
| 17 | `POST /api/mechanic/assistance-requests/{id}/accept` | Accept request transactionally | Single-active-job & pending-only Firestore transaction | Deferred Phase 17 |
| 17 | `POST /api/mechanic/assistance-requests/{id}/reject` | Decline offer without terminating customer request | Predefined reasons + 5–500 char `Other` | Deferred Phase 17 |
| 08.4 | `GET /api/mechanic/active-jobs` | Retrieve current assigned active jobs | `MechanicAuth::assertAssignedRequest` | Proposed |
| 17 | `POST /api/mechanic/active-jobs/{id}/status` | Progress `accepted -> en_route -> arrived -> in_progress -> completed` or pre-arrival `cancelled` | Transactional transition + `status_history` append | Deferred Phase 17 |
| 17 | `POST\|PATCH\|DELETE /api/mechanic/active-jobs/{id}/notes` & `/materials` & `PATCH /costs` | Persist repair notes, materials, and LKR cost figures | Active statuses only; integer minor units | Deferred Phase 17 |
| 08.5 | `GET /api/mechanic/job-history` | Paginated `completed` & `cancelled` jobs (`?type=&q=&vehicle_type=&category=&from=&to=&sort=&cursor=&limit=`) | `MechanicAuth::assertAssignedRequest` (read-only; excludes `rejected`) | Proposed |
| 08.5 | `GET /api/mechanic/job-history/{id}` | Read-only historical job details | `MechanicAuth::assertAssignedRequest` | Proposed |
| 08.6 | `GET /api/mechanic/reviews` | Paginated published, non-flagged reviews for Mechanic | `MechanicAuth::assertProviderReviewTarget` | Proposed |
| 08.6 | `POST\|PATCH /api/mechanic/reviews/{id}/reply` | Create or update single provider reply (5–1000 chars) | Cannot alter rating, comment, or moderation fields | Proposed |
| 08.7 | `GET\|POST /api/mechanic/support-tickets` | List & create Mechanic-owned support tickets | `owner_uid === firebase_uid` & `owner_role === 'Mechanic'` | Proposed |
| 08.7 | `GET /api/mechanic/support-tickets/{id}`, `POST .../reply`, `POST .../close` | View conversation, reply, or close ticket | Closed tickets reject replies & re-closures | Proposed |
| 08.8 | `GET /api/mechanic/dashboard` | Summary KPIs, active job preview, recent activities, rating summary | Derived server-side from scoped queries | Proposed |

## 3. Existing Shared Endpoints Reused by Mechanics
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/sync-email-verification` (Phase 03/04).
- `GET /api/provider/onboarding`, `POST /api/provider/onboarding/documents` (Phase 04).
- Firebase Authentication client SDK password change (`AuthContext.changePassword`) & reset email.
