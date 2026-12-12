# MechMate – Mechanic Backend & Firestore Integration Requirements (Phase 08 / 17 / 18 Proposals)

> [!NOTE]
> **Implementation Progress:** Phases `08.1` (`MechanicAuth`), `08.2` (7 profile/professional/avatar endpoints), `08.3` (8 preferences/working-hours/service-areas/availability endpoints), `08.4` (4 read-only assistance request & active job retrieval endpoints), `08.5` (2 read-only job history endpoints), and `08.6` (4 customer review & transactional provider reply endpoints) are now implemented (`25` Mechanic endpoints total). Section `1.6` (support tickets), `1.1` (full Dashboard summary), and Phase 17/18 operational mutations below remain proposals.

## 1. Proposed Mechanic API Contracts
All proposed endpoints require `firebase.auth`, `role:Mechanic`, verified email (`email_verified === true`), and approved provider status (`status` and `approval_status` in `['approved', 'active']`).

### 1.1 Dashboard (Phase 08)
- `GET /api/mechanic/dashboard`:
  - **Source**: `MechanicDashboard.jsx`
  - **Output**: `{ availability, kpis: { new_requests, active_jobs, completed_jobs, average_rating, review_count }, active_job_preview, recent_activities }`

### 1.2 Profile, Preferences & Availability (Phase 08)
- `GET /api/mechanic/profile` / `PATCH /api/mechanic/profile`:
  - **Source**: `MechanicProfileSettingsPage.jsx`
  - **Input**: Allowlisted personal (`full_name`, `phone`, `address`, `district`, `city`, `postal_code`) and self-declared professional fields (`professional_title`, `experience_years`, `bio`, `qualifications`), plus `skills`, `supported_vehicle_types`, `supported_breakdown_categories`, `working_hours`, and `service_area`.
  - **Security**: Must reject client attempts to modify `role`, `email`, `email_verified`, `status`, `approval_status`, or verified onboarding documents.
- `POST /api/mechanic/profile/avatar` / `DELETE /api/mechanic/profile/avatar`:
  - **Reuse**: Follow `FirebaseVehicleOwnerProfileService` transactional metadata + private local storage pattern (JPEG/PNG/WebP <= 2 MB).
- `PATCH /api/mechanic/availability`:
  - **Input**: `{ availability: 'available' | 'busy' | 'offline' }`
  - **Constraint**: Reject `'available'` if an active job exists in Firestore.

### 1.3 Assistance Requests (Phase 08 Read / Phase 17 Dispatch Transactions)
- `GET /api/mechanic/requests` & `GET /api/mechanic/requests/{requestId}` (Phase 08):
  - **Privacy**: Mask customer `contact_phone` and exact coordinates until the request is assigned to the authenticated mechanic.
- `POST /api/mechanic/requests/{requestId}/accept` & `POST /api/mechanic/requests/{requestId}/reject` (Phase 17):
  - **Transaction**: Enforce single-active-job rule, pending-only status, and rejection reason validation inside a Firestore transaction.

### 1.4 Active Jobs & Repair Progress (Phase 08 Read / Phase 17 Transactions)
- `GET /api/mechanic/active-jobs` & `GET /api/mechanic/jobs/{requestId}` (Phase 08)
- `POST /api/mechanic/jobs/{requestId}/status` (Phase 17): Enforce `accepted -> en_route -> arrived -> in_progress -> completed` and pre-arrival cancellation (`accepted`/`en_route`) transactionally, appending `status_history` and server timestamps.
- `POST|PATCH|DELETE /api/mechanic/jobs/{requestId}/notes` & `/materials` & `PATCH /costs` (Phase 17): Server-side validation matching `mechanicJobState.js` rules; no direct shop inventory deduction.

### 1.5 Job History & Customer Reviews (Phase 08)
- `GET /api/mechanic/history` (`?type=completed|cancelled&q=&vehicle_type=&category=&from=&to=&sort=&page=`): Read-only terminal records with `Asia/Colombo` date filtering and pagination.
- `GET /api/mechanic/reviews` & `POST|PATCH /api/mechanic/reviews/{reviewId}/reply`:
  - **Reuse**: `FirebaseReviewService` (`reviews` collection), restricting visibility to `published`, non-flagged reviews belonging to the mechanic's `provider_id`.

### 1.6 Help & Support (Phase 08 Read-Create / Phase 18 Messaging)
- `GET /api/mechanic/support-tickets`, `POST /api/mechanic/support-tickets`, `GET /api/mechanic/support-tickets/{id}`, `POST /api/mechanic/support-tickets/{id}/reply`, `POST /api/mechanic/support-tickets/{id}/close`:
  - **Reuse**: Align with `FirebaseVehicleOwnerCommunicationService` (`support_tickets` collection, canonical statuses `open`, `in_progress`, `awaiting_response`, `resolved`, `closed`).

## 2. Candidate Firestore Collections & Mapping
- **Confirmed Existing Collections**:
  - `users` & `providers` (with `shops` / `service_centres` for other provider types): linked via `firebase_uid` and `provider_id`.
  - `reviews`: existing review collection used by Admin, Vehicle Owner, Shop Owner, and Service Centre Owner (`provider_id`, `activity_type`, `activity_id`, `rating`, `status`, `flagged`, `provider_reply`).
  - `support_tickets`: existing support ticket collection used by Vehicle Owner (`owner_uid`, `status`, `messages`, `closed_at`).
- **Source-Referenced / Future Operational Collections**:
  - `mechanic_requests` / `emergency_requests` (Phase 06.6 / Phase 17): canonical `request_id` linking Vehicle Owner emergency request, assigned Mechanic `provider_id` / `mechanic_uid`, `vehicle_snapshot`, `status`, `status_history`, `repair_notes`, `materials`, `estimated_price`, `final_price`, and `completed_at` / `cancelled_at`.
- **Unresolved Decisions for Phase 08**:
  - Whether Mechanic `repair_notes` and `materials` live as embedded arrays on `mechanic_requests` or as subcollections under `mechanic_requests/{requestId}`.
  - Composite Firestore indexes required for `mechanic_requests` (`assigned_mechanic_uid` + `status` + `completed_at` / `cancelled_at`) and `reviews` (`provider_id` + `status` + `created_at`).
