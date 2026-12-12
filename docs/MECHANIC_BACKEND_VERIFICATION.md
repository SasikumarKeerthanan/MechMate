# MechMate – Mechanic Backend Verification & Issue Register (Phase 08.2)

## 1. Phase 08.2 Scope & Existing Route Inventory
- **Total API Routes**: `139` (`admin: 42`, `auth: 10`, `garage: 12`, `provider: 4`, `shop: 11`, `vehicle-owner: 53`, `mechanic: 7`).
- **Implemented Backend Components**: [MechanicAuth.php](file:///d:/Semister%2006/Industry%20Project/MechMate-main/backend/app/Support/MechanicAuth.php), [MechanicProfileServiceInterface.php](file:///d:/Semister%2006/Industry%20Project/MechMate-main/backend/app/Services/Contracts/MechanicProfileServiceInterface.php), [FirebaseMechanicProfileService.php](file:///d:/Semister%2006/Industry%20Project/MechMate-main/backend/app/Services/Firebase/FirebaseMechanicProfileService.php), [MechanicProfileController.php](file:///d:/Semister%2006/Industry%20Project/MechMate-main/backend/app/Http/Controllers/Api/Mechanic/MechanicProfileController.php), [MechanicAuthTest.php](file:///d:/Semister%2006/Industry%20Project/MechMate-main/backend/tests/Unit/MechanicAuthTest.php), and [MechanicProfileTest.php](file:///d:/Semister%2006/Industry%20Project/MechMate-main/backend/tests/Feature/MechanicProfileTest.php).

## 2. Mechanic Backend Issue Register (`MB-01` – `MB-18`)

| ID | Description | Status | Evidence / Notes | Target Phase |
|---|---|---|---|---|
| MB-01 | Backend architecture and service consistency | Implemented (foundation) | `MechanicAuth` mirrors `VehicleOwnerAuth` & `ProviderEligibility` conventions without premature empty service bindings | Phase 08.1–08.8 |
| MB-02 | Trusted Mechanic authentication context | Passed automated unit tests | `MechanicAuth::resolve` reads strictly from `auth_user` populated by `FirebaseAuthMiddleware` | Phase 08.1 |
| MB-03 | Mechanic role restrictions | Passed automated unit tests | Rejects `Vehicle Owner`, `Shop Owner`, `Service Centre Owner`, `Administrator`, and non-`mechanic` `provider_type` | Phase 08.1 |
| MB-04 | Provider approval and operational eligibility | Passed automated unit tests | Enforces both `status` and `approval_status` in `['approved', 'active']`; preserves MC-27 | Phase 08.1 |
| MB-05 | Verified email enforcement | Passed automated unit tests | Rejects `email_verified !== true` with `403` | Phase 08.1 |
| MB-06 | Canonical Mechanic identity resolution | Passed automated unit tests | Preserves distinct `firebase_uid`, `provider_id`, and `user_doc_id` without assuming equality | Phase 08.1 |
| MB-07 | Legacy identity conflict protection | Passed automated unit tests | Rejects email-only ownership and conflicting identity aliases | Phase 08.1 |
| MB-08 | Resource ownership authorisation | Passed automated unit tests | `MechanicAuth::assertOwnedResource` enforces UID, `provider_id`, and `owner_role === 'Mechanic'` | Phase 08.1 |
| MB-09 | Request assignment authorisation | Passed automated unit tests | `MechanicAuth::assertAssignedRequest` blocks `pending`/`rejected` and non-assigned Mechanics | Phase 08.1 / 08.4 |
| MB-10 | Canonical job identifier integrity | Passed automated unit tests | `MechanicAuth::resolveUniqueRequestRecord` rejects cross-field collisions with `409` | Phase 08.1 / 08.4 |
| MB-11 | Pending request privacy boundaries | Documented for Phase 08.4 | Contract excludes `contact_phone` & exact GPS from pending listings before acceptance | Phase 08.4 / 17 |
| MB-12 | Firestore mapping consistency | Documented | `MECHANIC_FIRESTORE_MAPPING.md` classifies `users`, `providers`, `mechanic_requests`, `reviews`, `support_tickets` | Phase 08.1 |
| MB-13 | API response sanitisation | Documented | Allowlist policy excludes private verification docs, tokens, and internal admin notes | Phase 08.2–08.8 |
| MB-14 | Query and pagination foundations | Documented | Bounded Firestore queries, `Asia/Colombo` bounds, and cursor pagination defined | Phase 08.4–08.7 |
| MB-15 | Future transactional requirements | Documented | Availability, acceptance, status progression, and avatar metadata transactions scoped | Phase 08.2 / 17 |
| MB-16 | Frontend API integration preparation | Deferred to Phase 08.2 | Preserves Phase 07 demonstration mode until Phase 08.2–08.8 endpoints are built | Phase 08.2–08.8 |
| MB-17 | Live Firestore mapping verification | Pending live QA | Zero live Firestore reads/writes performed in Phase 08.1 | Phase 08 / QA |
| MB-18 | Backend regression verification | Passed isolated tests | `MechanicAuthTest` + `MechanicProfileTest` + full 16-suite backend regression & 35 frontend tests passed | Phase 08.1 / 08.2 |
| MB-19 | Mechanic profile retrieval and identity resolution | Passed isolated tests | `FirebaseMechanicProfileService::resolveProviderDocument` resolves `providers/{provider_id}` & checks `firebase_uid` + `type=mechanic` | Phase 08.2 |
| MB-20 | Personal profile validation and partial updates | Passed isolated tests | `MechanicProfileController::update` validates `full_name`, SL phone, district, city, 5-digit postal code with partial merge | Phase 08.2 |
| MB-21 | Protected identity and approval field enforcement | Passed isolated tests | Rejects `firebase_uid`, `provider_id`, `role`, `status`, `approval_status`, `verification_documents`, and unknown fields with `422` | Phase 08.2 |
| MB-22 | Linked user/provider profile consistency | Verified by source inspection | `updateProfile` atomically syncs shared personal fields to linked `users/{user_doc_id}` inside `runTransaction()` when UID matches | Phase 08.2 |
| MB-23 | Professional information validation | Passed isolated tests | Validates `professional_title` (3–100), integer `experience_years` (0–70), `bio` (<=1000), `qualifications` (<=500) | Phase 08.2 |
| MB-24 | Self-declared qualification and verified document separation | Passed isolated tests | `is_self_declared: true`; never modifies `approval_status` or onboarding documents | Phase 08.2 |
| MB-25 | Avatar file validation and private storage | Passed isolated tests | Validates JPEG/PNG/WebP <= 2 MB, dimensions, real MIME & `getimagesize()`; stores in `local` disk `mechanic-avatars/{safeDir}/` | Phase 08.2 |
| MB-26 | Avatar retrieval and ownership protection | Passed isolated tests | `GET /api/mechanic/profile/avatar` validates namespace, rejects traversal/symlinks, streams with `Cache-Control: private, no-store` | Phase 08.2 |
| MB-27 | Avatar replacement and metadata consistency | Passed isolated tests | `updateAvatarMetadata` runs in Firestore `runTransaction()` and deletes superseded local file only after commit | Phase 08.2 |
| MB-28 | Avatar deletion and filesystem safety | Passed isolated tests | `clearAvatarMetadata` clears metadata atomically and removes superseded local file safely | Phase 08.2 |
| MB-29 | Genuine profile frontend API integration | Verified by build & unit tests | `mechanicApi` + `MechanicContext` + `MechanicProfileSettingsPage` connect Personal, Professional, and Avatar in normal mode | Phase 08.2 |
| MB-30 | Header and Dashboard profile synchronisation | Verified by source inspection | `MechanicLayout` reads shared `personalProfile?.full_name` and `profileAvatarUrl` from `MechanicContext` | Phase 08.2 |
| MB-31 | Demonstration and genuine profile operation separation | Passed isolated tests | Demo mode stays local; normal mode calls `mechanicApi` without falling back to demo fixtures on error | Phase 08.2 |
| MB-32 | Account isolation and stale response protection | Verified by source inspection | `MechanicContext` uses `AbortController`, `activeSessionRef`, and revokes avatar object URLs on switch/logout | Phase 08.2 |
| MB-33 | Live profile persistence and browser verification | Pending live QA | Zero live Firestore writes or browser QA performed during isolated verification | Live QA |
| MB-34 | Avatar storage deployment requirements | Documented limitation | Private `local` disk avatars are not shared across multiple server instances without shared storage | Deployment |
