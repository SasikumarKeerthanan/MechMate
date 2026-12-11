# Vehicle Owner Backend Integration Requirements (Phase 06 & Phases 14–18)

## 1. Authentication, Role & Ownership Baseline

- All `/api/vehicle-owner/*` endpoints must require `firebase.auth`, verified email (`email_verified === true`), active account status, and trusted `Vehicle Owner` role via `role` middleware.
- Ownership checks must verify `owner_uid === auth_uid` (or `owner_id`) on every vehicle, booking, emergency request, review, inquiry, and support ticket read/write.
- Legacy numeric Firestore document IDs and existing `firebase_uid` mappings must be preserved without automatic migration.

## 2. Phase 06 Core Backend APIs

| Page | Operation | Proposed Endpoint | Method | Firestore Collection(s) |
|---|---|---|---|---|
| Dashboard | Summary counts & recent activity | `/api/vehicle-owner/dashboard` | GET | `vehicles`, `service_bookings`, `emergency_requests`, `diagnoses` |
| My Vehicles | CRUD & set default | `/api/vehicle-owner/vehicles`, `/api/vehicle-owner/vehicles/{id}`, `/api/vehicle-owner/vehicles/{id}/default` | GET/POST/PUT/DELETE/PATCH | `vehicles` |
| My Vehicles / Forms | Vehicle reference data | `/api/vehicle-owner/reference/vehicles` | GET | `vehicle_reference_data` (reuse existing) |
| Spare Parts Finder | Search & shop details | `/api/vehicle-owner/spare-parts`, `/api/vehicle-owner/shops/{id}` | GET | `spare_parts`, `shops` (reuse existing) |
| Find Service Providers | Search centres, mechanics, services | `/api/vehicle-owner/service-centres`, `/api/vehicle-owner/mechanics` | GET | `service_centres`, `garages`, `mechanics`, `services` |
| My Activities | Bookings, requests, reviews CRUD | `/api/vehicle-owner/bookings`, `/api/vehicle-owner/emergency-requests`, `/api/vehicle-owner/reviews` | GET/POST/PATCH/DELETE | `service_bookings`, `emergency_requests`, `reviews` (reuse existing) |
| Messages & Support | Inquiries & support tickets | `/api/vehicle-owner/inquiries`, `/api/vehicle-owner/support-tickets` | GET/POST/PATCH | `shop_inquiries`, `garage_inquiries`, `inquiries`, `support_tickets` |
| Profile & Settings | Profile & preferences | `/api/vehicle-owner/profile`, `/api/vehicle-owner/preferences` | GET/PUT | `users`, `user_preferences` |

## 3. Inquiry Status Compatibility Mapping (VO-36)

| Source Module | Stored Statuses | Vehicle Owner Presentation |
|---|---|---|
| Shop Owner (`shop_inquiries`) | `pending`, `responded` | `Pending`, `Replied` |
| Garage Owner (`garage_inquiries`) | `pending`, `answered` | `Pending`, `Replied` |
| Vehicle Owner (`inquiries`) | `Open`, `Pending`, `Replied`, `Resolved`, `Closed` | Direct mapping; only owner may set `Closed`; only provider may set `Replied` |

## 4. Deferred Phase Assignments (Phases 14–18)

- **Phase 14**: AI Vehicle Diagnosis engine & voice speech-to-text transcription.
- **Phase 15**: AI image-based spare part identification.
- **Phase 16**: Google Maps geocoding, nearby radius filtering, and directions.
- **Phase 17**: Live appointment slot availability, mechanic dispatch, and real-time GPS tracking.
- **Phase 18**: Cross-role notifications, email delivery, and persistent attachment storage.
