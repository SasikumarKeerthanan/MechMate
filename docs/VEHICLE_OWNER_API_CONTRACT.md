# Vehicle Owner API Contract (Proposed for Phases 06.2–06.8)

All routes below are **proposed** (not yet registered) under `Route::prefix('vehicle-owner')->middleware(['firebase.auth', 'role:Vehicle Owner'])` and resolved via `VehicleOwnerAuth::resolve($request)`.

Ownership enforcement via `VehicleOwnerAuth::assertOwnership($record, $ownerContext)` requires:
- Trusted `firebase_uid` and `user_doc_id` derived exclusively from verified Firebase authentication context (never request body or email).
- When `owner_uid` (or `firebase_uid`) is present on a record, it must be non-empty scalar and match `firebase_uid`; if `owner_id` (or `user_id`) is also present, **both** must match.
- Legacy `owner_id`-only matching is permitted only when `owner_uid`/`firebase_uid` keys are genuinely absent; null, empty, malformed, or conflicting identifiers are rejected with `403`.

## Standard Response & Error Conventions

- **Success**: `{ "status": "ok", "success": true, ... }` (`200`, `201`, or `204`).
- **Error**: `{ "status": "error", "success": false, "message": "...", "errors": {...} }` (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`, `503`).
- Stack traces, service account paths, and private credentials must never be returned.

## Proposed Endpoints by Stage

### Stage 06.2 – Profile, Password Change & Preferences (Implemented)
- `GET /api/vehicle-owner/profile` — Retrieve authenticated owner profile from `users` (`200`).
- `PATCH /api/vehicle-owner/profile` — Update allowed fields (`name`, `phone` matching `/^(?:\+94|0)[1-9][0-9]{8}$/`, `city`, `district`, `address`, `postal_code` 5-digit string). Protected fields rejected (`422`).
- `POST /api/vehicle-owner/profile/avatar` — Upload JPG/JPEG/PNG/WEBP ≤ 2 MB to private Laravel storage (`storage/app/private/vehicle-owner-avatars/{safe_uid}/{uuid}.{ext}`) with rollback safety.
- `GET /api/vehicle-owner/profile/avatar` — Stream authenticated owner's private avatar (`Cache-Control: private, no-store, max-age=0`).
- `DELETE /api/vehicle-owner/profile/avatar` — Clear `avatar` metadata and delete local file.
- `GET /api/vehicle-owner/preferences` & `PATCH /api/vehicle-owner/preferences` — Read/update the 8 boolean keys in `users.preferences` (returns defaults on `GET` without writing).
- **Password Change**: Client-side Firebase Auth `EmailAuthProvider.credential` + `reauthenticateWithCredential` + `updatePassword` + forced token refresh (no Laravel password storage).

### Stage 06.3 – Vehicle Management & Reference Data (Implemented)
- `GET /api/vehicle-owner/vehicle-reference-data` — Returns backend-maintained vehicle types, brands-by-type, models-by-brand, fuel types, transmission types, and year bounds (pending Phase 09 master data harmonisation).
- `GET /api/vehicle-owner/vehicles` — Owner-scoped listing from `vehicles` (`owner_uid === firebase_uid`), sorted default-first then newest, without internal storage paths.
- `POST /api/vehicle-owner/vehicles` — Create vehicle (`201`) with server-derived `owner_uid`/`owner_id`, combined `(vehicle_type, brand, model)` validation, and transactional `is_default` + `users.default_vehicle_id` invariant.
- `GET /api/vehicle-owner/vehicles/{id}`, `PATCH /api/vehicle-owner/vehicles/{id}`, `DELETE /api/vehicle-owner/vehicles/{id}`, `PATCH /api/vehicle-owner/vehicles/{id}/default` — Owner-enforced CRUD and atomic default-vehicle reassignment.
- `POST/GET/DELETE /api/vehicle-owner/vehicles/{id}/image` — Private Laravel local storage (`vehicle-owner-vehicles/{safe_uid}/{safe_vehicle_id}/{uuid}.{ext}`, JPG/PNG/WEBP ≤ 5 MB) with transactional metadata updates and `Cache-Control: private, no-store, max-age=0`.

### Stage 06.4 – Spare Part Search, Compatibility & Price Comparison (Implemented)
- `GET /api/vehicle-owner/part-categories` — Active categories from `categories_parts`.
- `GET /api/vehicle-owner/spare-parts/filters` — Supported filter options (categories, stock statuses, conditions, compatibility options, sort options).
- `GET /api/vehicle-owner/spare-parts` — Bounded search/filter/sort/cursor pagination over `spare_parts` filtered strictly to approved, active, email-verified shop providers, with registered/manual vehicle compatibility evaluation.
- `GET /api/vehicle-owner/spare-parts/{id}` — Public spare part details allowlist (excludes ineligible/unapproved shops).
- `POST /api/vehicle-owner/spare-parts/compare` — Server-side comparison of 2–4 unique part IDs with strict equivalence & purchasable-stock lowest-price evaluation.
- `GET /api/vehicle-owner/spare-part-shops/{id}` — Public shop details allowlist (excludes `license_number`, `tax_id`, and private documents).

### Stage 06.5 – Provider Discovery & Service Catalogue (Implemented)
- `GET /api/vehicle-owner/service-categories` — Active service categories from `categories_services`.
- `GET /api/vehicle-owner/providers/filters` — Provider types (`all`, `garage`, `mechanic`, `shop`), service categories, availability options, and sort options (`name_asc`, `rating_desc`, `review_count_desc`, `experience_desc`, `updated_desc`).
- `GET /api/vehicle-owner/providers` — Eligible public providers (`status` in `['approved', 'active']`, `approval_status === 'approved'`, `email_verified === true`) with bounded search, filters (`q`, `type`, `district`, `city`, `service_category`, `availability`, `min_rating`, `vehicle_id`, `vehicle_type`), cursor pagination (`limit` 1–50, `cursor`), and `search_coverage_note`. Returns `average_rating: null` and `review_count: 0` when unreviewed (no zero-star fallback).
- `GET /api/vehicle-owner/providers/{id}` — Full public provider allowlist profile (`services`, `supported_vehicle_types`, published `reviews`, `average_rating`, `review_count`); `404` if missing or ineligible.
- `GET /api/vehicle-owner/providers/{id}/services` — Services from `services_catalog` for eligible providers.
- `GET /api/vehicle-owner/providers/{id}/supported-vehicles` — Supported vehicle types from `supported_vehicles` (garages) or `supported_vehicle_types` (mechanics/shops).
- `GET /api/vehicle-owner/providers/{id}/reviews` — Published, non-flagged `reviews` and computed average rating.

### Stage 06.6 – Diagnosis History & Activity Foundations (Implemented — Read-Only)
- `GET /api/vehicle-owner/diagnoses` & `GET /api/vehicle-owner/diagnoses/{id}` — Read-only owner-scoped `diagnosis_logs` excluding internal/monitoring logs (`record_type` / missing `owner_uid`), with `q`, `vehicle_id`, `severity`, `processing_status`, inclusive `from_date` / `to_date` UTC bounds, `sort`, and owner/filter-scoped `cursor` pagination.
- `GET /api/vehicle-owner/service-bookings` & `GET /api/vehicle-owner/service-bookings/{id}` — Read-only owner-scoped `service_bookings` (proposed collection; populated in Phase 17) with canonical statuses (`pending`, `confirmed`, `in_progress`, `completed`, `cancelled`, `rejected`, `reschedule_pending`), historical snapshots (`vehicle_snapshot`, `provider_snapshot`, `service_snapshot`), and `review_eligibility` foundation.
- `GET /api/vehicle-owner/mechanic-requests` & `GET /api/vehicle-owner/mechanic-requests/{id}` — Read-only owner-scoped `mechanic_requests` (proposed collection; populated in Phase 17) with canonical statuses (`pending`, `accepted`, `en_route`, `arrived`, `in_progress`, `completed`, `cancelled`, `rejected`, `unknown`), `is_active` / `is_terminal` / `is_cancellable`, and `review_eligibility` foundation.

### Stage 06.7 – Reviews, Inquiries & Support Ticket Foundations (Implemented)
- `GET /api/vehicle-owner/reviews`, `GET /api/vehicle-owner/reviews/{id}`, `POST /api/vehicle-owner/reviews`, `PATCH /api/vehicle-owner/reviews/{id}`, `DELETE /api/vehicle-owner/reviews/{id}` — Owner-scoped `reviews` with deterministic `rev_<sha256(owner_uid|activity_type|activity_id)>` transactional uniqueness, backend completed-activity verification (`service_bookings` / `mechanic_requests`), `pending` moderation status on create/edit, and soft deletion (`status: 'removed'`) to prevent moderation bypass and preserve public rating accuracy.
- `GET /api/vehicle-owner/inquiries`, `GET /api/vehicle-owner/inquiries/{id}`, `POST /api/vehicle-owner/inquiries`, `POST /api/vehicle-owner/inquiries/{id}/replies`, `PATCH /api/vehicle-owner/inquiries/{id}/close` — Reuses `shop_inquiries`, `garage_inquiries`, and `mechanic_inquiries` using canonical prefixed IDs (`shop:<id>`, `garage:<id>`, `mechanic:<id>`), `messages` subcollections, provider/part/service/activity validation, and `owner_closed` closure without breaking provider inboxes.
- `GET /api/vehicle-owner/support-tickets`, `GET /api/vehicle-owner/support-tickets/{id}`, `POST /api/vehicle-owner/support-tickets`, `POST /api/vehicle-owner/support-tickets/{id}/replies`, `PATCH /api/vehicle-owner/support-tickets/{id}/close` — Owner-scoped `support_tickets` with `messages` subcollections and `open` → `closed` transitions.

### Stage 06.8 – Dashboard & Notifications (Implemented — Read-Only)
- `GET /api/vehicle-owner/dashboard` — Owner-scoped Dashboard summary (`owner`, `vehicles`, `mechanic_requests`, `service_bookings`, `diagnoses`, `reviews`, `inquiries` with `unread_count: null`, `support_tickets`, `recommendations` pending Phases 14–16, `notifications` pending Phase 18). Returns `null` when a collection hits the 150-doc safety bound (`is_bounded: true`) rather than presenting partial counts as exact totals.
- `GET /api/vehicle-owner/dashboard/recent-activities` — Merged owner-scoped recent activity feed (`limit` 1–25) across `vehicles`, `diagnosis_logs` (`customer_diagnosis`), `service_bookings`, `mechanic_requests`, `reviews` (excluding `removed`), `shop_inquiries`/`garage_inquiries`/`mechanic_inquiries`, and `support_tickets`, sorted descending by timestamp with deterministic tie-breaking.
- Note: `/api/vehicle-owner/dashboard/recommendations` and `/api/vehicle-owner/notifications` are intentionally deferred to Phases 14–16 and Phase 18 respectively rather than registering dummy endpoints.
