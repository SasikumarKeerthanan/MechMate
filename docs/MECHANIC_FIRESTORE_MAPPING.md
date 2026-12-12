# MechMate – Mechanic Firestore Mapping (Phase 08 Reference)

> [!IMPORTANT]
> Collection classifications below distinguish **repository-confirmed** collections from **source-referenced** and **proposed** structures. No live Firestore schema inspection or collection creation occurred in Phase 08.1.

## 1. Collection Inventory

| Collection | Classification | Document ID Convention | Mechanic Usage & Ownership |
|---|---|---|---|
| `users` | Confirmed by repository | `firebase_uid` (or legacy numeric ID) | Base user identity (`firebase_uid`, `role`, `email_verified`, `status`, `approval_status`, `provider_id`, `provider_type`). |
| `providers` | Confirmed by repository | `firebase_uid` (or legacy numeric ID) | Authoritative Mechanic provider record (`type: 'mechanic'`, `status`, `approval_status`, `email_verified`, onboarding docs). Extended in Phases 08.2–08.3 for `owner_name`, `phone`, `address`, `district`, `city`, `postal_code`, `avatar`, `professional_title`, `experience_years`, `bio`, `qualifications`, `skills`, `supported_vehicle_types`, `supported_breakdown_categories`, `working_hours`, `working_hours_timezone`, `service_district`, `service_city`, `additional_service_areas`, `service_radius_km`, `availability_status`, `availability_updated_at`. |
| `mechanic_requests` | Referenced by `FirebaseVehicleOwnerActivityService`, `FirebaseMechanicPreferencesService`, and `FirebaseMechanicActivityService` (not live-verified) | Canonical `request_id` (`doc_id`) | Shared emergency/roadside assistance record between Vehicle Owner (`owner_uid`/`owner_id`) and assigned Mechanic (`assigned_mechanic_uid`, `mechanic_uid`, `assigned_mechanic_id`, `mechanic_id`, `provider_id`). Phase 08.4 reads assigned active jobs (`accepted`, `en_route`, `arrived`, `in_progress`). Phase 08.5 reads terminal historical jobs (`completed`, `cancelled`; excludes `rejected`) using the same canonical `mechanic_requests` documents without creating separate history collections. |
| `reviews` | Confirmed by repository | Deterministic composite ID (`rev_<sha256>`) or legacy ID | Provider-targeted reviews (`provider_id`, `mechanic_id`, `provider_uid`, `mechanic_uid`, `target_type: 'mechanic'`, `activity_type: 'mechanic_request'`, `activity_id`, `rating` 1..5, `status: 'published'`, `flagged: false`, `provider_reply: { text, replied_at, updated_at, provider_id }`, `provider_reply_at`, `created_at`, `updated_at`). |
| `support_tickets` | Confirmed by repository (`FirebaseVehicleOwnerCommunicationService` & `FirebaseMechanicSupportService`) | Generated `tkt_<20>` | Shared support ticket collection with `owner_uid`, `owner_id`, `owner_role: 'Mechanic'`, `provider_id`, `subject`, `category`, `priority`, `description`, `status` (`open`, `in_progress`, `awaiting_response`, `resolved`, `closed`), `last_message_preview`, `last_message_at`, `closed_at`, `closed_by_role`, `messages` subcollection (`id`, `sender_role`, `sender_name`, `text`, `created_at`). |
| `mechanics` | **Unnecessary / Rejected** | N/A | Do not create a duplicate `mechanics` collection; extend `providers` (`type: 'mechanic'`). |

## 2. Canonical Identity & Request Rules
- **Provider Identity**: `MechanicAuth::resolve` never assumes `firebase_uid === provider_id`. Legacy numeric `providers` document IDs are preserved via `$authUser['provider_id']`.
- **Canonical Request ID**: `mechanic_requests` uses `doc_id` as the canonical `request_id`. `MechanicAuth::resolveUniqueRequestRecord` rejects cross-field collisions (`409 Ambiguous request identifier detected.`).
- **Assignment Alias Policy**: `MechanicRequestHelper::hasConsistentAssignment` checks `assigned_mechanic_uid`, `mechanic_uid`, `assigned_mechanic_id`, `mechanic_id`, and `provider_id` consistently and rejects conflicting aliases across both `FirebaseMechanicPreferencesService` and `FirebaseMechanicActivityService`.
- **Timestamps & Dates**: ISO-8601 UTC timestamps stored in Firestore; date-range queries convert `Asia/Colombo` calendar dates to inclusive start / exclusive next-day end bounds (supporting fractional seconds).

## 3. Required Future Firestore Indexes & Transactions (Phases 08 / 17)
- **Indexes (deferred)**:
  - `mechanic_requests`: `(assigned_mechanic_uid ASC, status ASC, completed_at DESC)` and `(assigned_mechanic_uid ASC, status ASC, cancelled_at DESC)`.
  - `reviews`: `(provider_id ASC, status ASC, flagged ASC, created_at DESC)`.
  - `support_tickets`: `(owner_uid ASC, owner_role ASC, created_at DESC)`.
- **Transactions (deferred)**:
  - `providers` availability update (checking active `mechanic_requests` count).
  - `mechanic_requests` acceptance (single-active-job + pending-only guard), status progression, completion, and cancellation.
  - `providers` avatar metadata replacement (mirroring `FirebaseVehicleOwnerProfileService`).
