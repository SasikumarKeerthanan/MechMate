# MechMate – Mechanic Firestore Mapping (Phase 08 Reference)

> [!IMPORTANT]
> Collection classifications below distinguish **repository-confirmed** collections from **source-referenced** and **proposed** structures. No live Firestore schema inspection or collection creation occurred in Phase 08.1.

## 1. Collection Inventory

| Collection | Classification | Document ID Convention | Mechanic Usage & Ownership |
|---|---|---|---|
| `users` | Confirmed by repository | `firebase_uid` (or legacy numeric ID) | Base user identity (`firebase_uid`, `role`, `email_verified`, `status`, `approval_status`, `provider_id`, `provider_type`). |
| `providers` | Confirmed by repository | `firebase_uid` (or legacy numeric ID) | Authoritative Mechanic provider record (`type: 'mechanic'`, `status`, `approval_status`, `email_verified`, onboarding docs). Extended in Phases 08.2–08.3 for Mechanic profile, skills, working hours, service area, and `availability`. |
| `mechanic_requests` | Referenced by `FirebaseVehicleOwnerActivityService` (not live-verified) | Canonical `request_id` (`doc_id`) | Shared emergency/roadside assistance record between Vehicle Owner (`owner_uid`/`owner_id`) and assigned Mechanic (`assigned_mechanic_uid`/`assigned_mechanic_id`). |
| `reviews` | Confirmed by repository | Deterministic composite ID or legacy ID | Provider-targeted reviews (`provider_id`, `activity_type`, `activity_id`, `rating`, `status`, `flagged`, `provider_reply`). |
| `support_tickets` | Confirmed by repository (`FirebaseVehicleOwnerCommunicationService`) | Auto/generated `ticket_id` | Shared support ticket collection with `owner_uid`, `owner_role: 'Mechanic'`, `status`, `messages` subcollection/array, `closed_at`. |
| `mechanics` | **Unnecessary / Rejected** | N/A | Do not create a duplicate `mechanics` collection; extend `providers` (`type: 'mechanic'`). |

## 2. Canonical Identity & Request Rules
- **Provider Identity**: `MechanicAuth::resolve` never assumes `firebase_uid === provider_id`. Legacy numeric `providers` document IDs are preserved via `$authUser['provider_id']`.
- **Canonical Request ID**: `mechanic_requests` uses `doc_id` as the canonical `request_id`. `MechanicAuth::resolveUniqueRequestRecord` rejects cross-field collisions (`409 Ambiguous request identifier detected.`).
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
