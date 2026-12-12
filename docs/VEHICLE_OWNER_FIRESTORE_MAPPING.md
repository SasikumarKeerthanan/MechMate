# Vehicle Owner Firestore Data Mapping (Phase 06.1)

## 1. Recommended Vehicle Storage Structure (Section 14)

- **Evaluation**:
  - *Embedded `vehicles` array in `users`*: risks document size growth, lacks direct cross-collection references for bookings/diagnoses/requests, and complicates concurrent updates.
  - *User subcollection `users/{uid}/vehicles`*: mixes legacy numeric `users` document IDs with UID-keyed documents and prevents global queries if needed later.
  - **Recommended Approach for Phase 06.3**: **Dedicated top-level `vehicles` collection** with server-derived `owner_uid` (`firebase_uid`) and `owner_id` (`user_doc_id`). Both identifiers must match the trusted authenticated identity whenever both are present (legacy `owner_id`-only matching is restricted to records where `owner_uid` is absent). Supports atomic transactions for single-default enforcement, clean CRUD without mutating `users` documents, and stable `vehicle_id` references from `diagnosis_logs`, `service_bookings`, and `emergency_requests`. Existing `users.vehicles` fields on legacy records are preserved untouched.

## 2. Core Collection & Field Mappings

| Domain | Collection | Doc ID | Owner / Provider Keys | Key Fields (Frontend → Firestore) |
|---|---|---|---|---|
| Profile | `users` (existing) | `uid` or legacy numeric ID | `firebase_uid` | `name`, `email` (read-only), `phone`, `city`, `district`, `address`, `postal_code`, `avatar` (`storage_path`, `mime_type`, `size_bytes`, `uploaded_at`, `updated_at`), `role`, `status`, `email_verified`, `updated_at` |
| Preferences | `users.preferences` (embedded map; Phase 06.2) | `uid` or legacy numeric ID | `firebase_uid` | `booking_updates`, `emergency_updates`, `inquiry_replies`, `ticket_updates`, `review_updates`, `maintenance_reminders`, `in_app_notifications`, `email_updates` |
| Vehicles | `vehicles` (proposed) | Auto-ID / `veh_*` | `owner_uid`, `owner_id` | `vehicle_type`, `brand`, `model`, `year`, `fuel_type`, `transmission_type`, `nickname`, `registration_number`, `mileage`, `color`, `is_default`, `created_at`, `updated_at` |
| Spare Parts | `spare_parts` (existing) | Auto-ID / numeric | `shop_id` | `name`, `part_number`, `category`, `brand`, `compatible_vehicle_types`, `compatible_makes`, `compatible_models`, `universal_fit`, `price`, `stock_quantity`, `availability`, `condition`, `warranty` |
| Providers | `providers`, `shops`, `service_centres` (existing) | `uid` or legacy numeric | `firebase_uid`, `provider_id` | `business_name`, `type`, `status`, `approval_status`, `email_verified`, `city`, `district`, `address`, `phone`, `working_hours`, `services` (`services_catalog`) |
| Diagnoses | `diagnosis_logs` (existing) | Auto-ID | `owner_uid`, `vehicle_id` | `reference_no`, `vehicle_id`, `vehicle_name`, `symptoms`, `summary`, `severity`, `status`, `date`, `created_at` |
| Bookings | `service_bookings` (proposed) | Auto-ID | `owner_uid`, `provider_id`, `vehicle_id` | `reference_no`, `service_name`, `preferred_date`, `preferred_time`, `estimated_price_lkr`, `status`, `reschedule_request`, `cancellation_reason` |
| Requests | `emergency_requests` (proposed) | Auto-ID | `owner_uid`, `mechanic_id`, `vehicle_id` | `reference_no`, `breakdown_category`, `description`, `location_summary`, `urgency`, `status`, `cancellation_reason`, `created_at` |
| Reviews | `reviews` (existing) | Auto-ID | `owner_uid`, `provider_id` | `target_type`, `activity_type`, `activity_id`, `rating`, `title`, `comment`, `status` (`pending`\|`published`\|`hidden`\|`flagged`), `provider_reply` |
| Inquiries | `shop_inquiries`, `garage_inquiries`, `inquiries` | Auto-ID | `owner_uid`, `provider_id` | `reference_no`, `subject`, `provider_type`, `related_id`, `status`, `messages[]`, `updated_at` |
| Tickets | `support_tickets` (proposed) | Auto-ID | `owner_uid` | `reference_no`, `subject`, `category`, `priority`, `status`, `messages[]`, `updated_at` |

## 3. Status Compatibility Summary

- **Inquiries (`VO-36`)**: Shop `pending`/`responded` and Garage `pending`/`answered` map to Vehicle Owner `Pending`/`Replied`; `Open`, `Resolved`, and `Closed` are handled in adapter layer without altering existing provider data.
- **Providers**: Public discovery filters strictly for `status` in `['active', 'approved']`, `approval_status === 'approved'`, and `email_verified === true`.
- **Emergency Requests**: `Pending` → `Accepted` → `Mechanic En Route` → `Arrived` → `In Progress` → `Completed`; `Cancelled` and `Rejected` are terminal.

## 4. Proposed Firestore Composite Indexes & Transactions

- **Proposed Composite Indexes** (unverified in live console; do not deploy automatically):
  - `vehicles`: `(owner_uid ASC, is_default DESC, created_at DESC)`
  - `spare_parts`: `(category ASC, availability ASC, price ASC)`
  - `diagnosis_logs`: `(owner_uid ASC, date DESC)`
  - `service_bookings`: `(owner_uid ASC, status ASC, created_at DESC)`
  - `emergency_requests`: `(owner_uid ASC, status ASC, created_at DESC)`
  - `reviews`: `(owner_uid ASC, activity_type ASC, activity_id ASC)` and `(provider_id ASC, status ASC)`
- **Transactional Operations (`$db->runTransaction(...)`)**:
  - Setting `is_default: true` on a vehicle (clear previous default + set target).
  - Creating a review after verifying completed activity ownership and zero existing `(owner_uid, activity_type, activity_id)` matches.
- **Stage 06.5 Provider Discovery Read Mapping**:
  - `providers` (`status` in `['approved', 'active']`, `approval_status === 'approved'`, `email_verified === true`, normalized `type` in `['garage', 'mechanic', 'shop']` via `ProviderEligibility`).
  - `service_centres` & `shops`: public profile merge (`business_name`, `city`, `district`, `address`, `phone`, `description`, `working_hours`, sanitized `logo_url`/`cover_url`).
  - `services_catalog` (`garage_id` == provider ID), `supported_vehicles` (`types[]` keyed by provider ID), `categories_services` (`active !== false`), and `reviews` (`provider_id` == provider ID, `status === 'published'`, `flagged !== true`).
- **Stage 06.6 Diagnosis & Activity History Mapping**:
  - `diagnosis_logs`: existing admin-seeded analytics/reference logs lack `owner_uid` and are excluded via `where('owner_uid', '=', $uid)` + `VehicleOwnerAuth::assertOwnership()`. Customer diagnosis records (`record_type: 'customer_diagnosis'`) will be written in Phase 14.
  - `service_bookings` & `mechanic_requests` (proposed collections, unpopulated until Phase 17): owner-scoped via `owner_uid` + `owner_id`, preserving `vehicle_snapshot`, `provider_snapshot` / `mechanic_snapshot`, `service_snapshot`, canonical status fields, and composite `(owner_uid, activity_type, activity_id)` review eligibility checks.
  - **VO-64 Historical Vehicle Removal Policy**: `FirebaseVehicleOwnerVehicleService::deleteVehicle` inspects owner-scoped `diagnosis_logs`, `service_bookings`, and `mechanic_requests`; returns `409` if active requests/bookings exist, sets `is_archived: true` (and promotes replacement default) if historical dependencies exist, and hard-deletes only when no activity dependencies exist.
- **Stage 06.7 Reviews, Inquiries & Support Tickets Mapping**:
  - `reviews`: deterministic document ID `rev_{hash(owner_uid|activity_type|activity_id)}` created/updated/soft-deleted (`status: 'removed'`) inside `$db->runTransaction()`, preserving moderation & `provider_reply` fields and excluding non-`published` / `removed` reviews from public rating aggregates.
  - `shop_inquiries`, `garage_inquiries`, and proposed `mechanic_inquiries`: owner-scoped via `owner_uid` + `owner_id`, canonical prefixed API IDs (`shop:<id>`, `garage:<id>`, `mechanic:<id>`), `messages` subcollection for replies, and additive `owner_closed` boolean preserving existing provider `pending` / `responded` / `answered` statuses.
  - `support_tickets` (proposed collection): `owner_uid`, `owner_id`, `ticket_reference`, `category`, `priority`, `subject`, `description`, `related_activity_type`, `related_activity_id`, `status` (`open`, `in_progress`, `awaiting_response`, `resolved`, `closed`), and `messages` subcollection.
  - **VO-87 & VO-93**: `diagnosis_logs` requires `record_type === 'customer_diagnosis'` + `owner_uid` + `owner_id`; date range queries use `Asia/Colombo` (`+05:30`) full calendar day bounds with exclusive next-day end (`< nextDay 00:00:00`) so fractional-second timestamps are preserved.
  - **Stage 06.8 Dashboard & Notifications**: Dashboard reads existing owner-scoped collections without creating duplicate summary documents; notifications and AI recommendations remain unpopulated/unavailable until Phases 14–18.
