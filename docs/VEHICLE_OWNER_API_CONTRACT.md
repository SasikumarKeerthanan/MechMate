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

### Stage 06.3 – Vehicle Management & Reference Data
- `GET /api/vehicle-owner/vehicles` — List owner's vehicles (`owner_uid === firebase_uid` or `owner_id === user_doc_id`).
- `POST /api/vehicle-owner/vehicles` — Create vehicle (`201`, transactional default-vehicle handling if `is_default: true`).
- `GET /api/vehicle-owner/vehicles/{id}` — Retrieve single vehicle (ownership enforced).
- `PATCH /api/vehicle-owner/vehicles/{id}` — Update vehicle (ownership enforced).
- `DELETE /api/vehicle-owner/vehicles/{id}` — Delete vehicle; promotes next vehicle if default was removed.
- `PATCH /api/vehicle-owner/vehicles/{id}/default` — Transactional single-default enforcement.
- `GET /api/vehicle-owner/vehicle-reference-data` — Read vehicle types, brands, models, fuel & transmission options (adapting `supported_vehicles` / `categories_*`).

### Stage 06.4 – Spare Part Search, Compatibility & Price Comparison
- `GET /api/vehicle-owner/spare-parts` — Search/filter `spare_parts` by keyword, category, brand, stock, condition, warranty, price range, and compatibility (`limit` + cursor pagination).
- `GET /api/vehicle-owner/spare-parts/{id}` — Spare part details + public shop summary.
- `GET /api/vehicle-owner/part-categories` — Read from `categories_parts`.

### Stage 06.5 – Provider Discovery & Service Catalogue
- `GET /api/vehicle-owner/providers` — List **approved & active** `service_centres` (and `mechanics` when available), excluding unapproved/suspended/unverified providers.
- `GET /api/vehicle-owner/providers/{id}` — Public provider details + published review summary.
- `GET /api/vehicle-owner/providers/{id}/services` — Services from `services_catalog` for approved providers.

### Stage 06.6 – Diagnosis History & Activity Foundations
- `GET /api/vehicle-owner/diagnoses` & `GET /api/vehicle-owner/diagnoses/{id}` — Read owner's `diagnosis_logs` (ownership enforced, date-range filterable).
- `GET /api/vehicle-owner/service-bookings` — Read owner's `service_bookings` (Phase 06.6 foundation; booking workflow in Phase 17).
- `GET /api/vehicle-owner/mechanic-requests` — Read owner's `emergency_requests` (Phase 06.6 foundation; dispatch/tracking in Phase 17).

### Stage 06.7 – Reviews, Inquiries & Support Ticket Foundations
- `GET /api/vehicle-owner/reviews`, `POST /api/vehicle-owner/reviews`, `PATCH /api/vehicle-owner/reviews/{id}`, `DELETE /api/vehicle-owner/reviews/{id}` — Owner-scoped reviews with composite `(owner_uid, activity_type, activity_id)` uniqueness check on completed eligible activities.
- `GET /api/vehicle-owner/inquiries`, `POST /api/vehicle-owner/inquiries`, `GET /api/vehicle-owner/inquiries/{id}`, `POST /api/vehicle-owner/inquiries/{id}/replies` — Adapts `shop_inquiries`, `garage_inquiries`, and `inquiries` with `VO-36` status mapping.
- `GET /api/vehicle-owner/support-tickets`, `POST /api/vehicle-owner/support-tickets`, `GET /api/vehicle-owner/support-tickets/{id}`, `POST /api/vehicle-owner/support-tickets/{id}/replies` — Owner-scoped `support_tickets`.

### Stage 06.8 – Dashboard & Notifications
- `GET /api/vehicle-owner/dashboard` — Aggregated counts (vehicles, bookings, requests, diagnoses, recent activities).
- `GET /api/vehicle-owner/notifications` — Owner-scoped notifications (Phase 06.8 read foundation; cross-role dispatch in Phase 18).
