# Vehicle Owner Backend Architecture & Firestore Analysis (Phase 06.1)

## 1. Existing Laravel Backend Inventory

- **Framework & Runtime**: Laravel 12 (`laravel/framework: ^12.0`), PHP 8.4.28 NTS (`C:\php84nts\php.exe`), `kreait/laravel-firebase: ^7.2`, `google/cloud-firestore: ^2.3`.
- **Middleware (`backend/bootstrap/app.php`)**:
  - `firebase.auth` → `App\Http\Middleware\FirebaseAuthMiddleware`: verifies Firebase ID token via `AdminAuthServiceInterface::resolveSessionFromToken()` and sets `$request->attributes->get('auth_user')`.
  - `role` → `App\Http\Middleware\RoleMiddleware`: enforces allowed roles, `email_verified === true`, active/approved account status, and provider approval checks (`Shop Owner`, `Service Centre Owner`, `Mechanic`).
- **Controllers**:
  - `Api\AuthController` (login, registration, `/me`, email verification sync, 501-disabled mock recovery)
  - `Api\ProviderOnboardingController` (onboarding status, private document upload/download, resubmit)
  - `Api\Admin\*` (`CategoryController`, `DashboardController`, `DiagnosisDataController`, `MonitoringController`, `ProviderController`, `ReportController`, `ReviewController`, `UserController`)
  - `Api\ShopOwner\ShopOwnerController`
  - `Api\ServiceCentre\ServiceCentreController`
- **Service Bindings (`AppServiceProvider.php`)**:
  - 10 interfaces in `App\Services\Contracts\*` bound to `App\Services\Firebase\*`:
    `FirebaseAuthService`, `FirebaseUserService`, `FirebaseProviderService`, `FirebaseCategoryService`, `FirebaseDiagnosisService`, `FirebaseReviewService`, `FirebaseMonitoringService`, `FirebaseReportService`, `FirebaseShopOwnerService`, `FirebaseServiceCentreService`.
  - `Mock*` implementations in `App\Services\Mock\*` exist for legacy fallback/testing.

## 2. Existing API Route Inventory (`php artisan route:list --path=api`)

Total registered API routes: **79**.

- **Authentication & Recovery (`/api/auth/*`)**: 10 routes (`admin/login`, `login`, `register/vehicle-owner`, `register/provider`, `me`, `email/status`, `email/sync-verification`, `forgot-password`, `verify-code`, `reset-password`).
- **Provider Onboarding (`/api/provider/onboarding/*`)**: 4 routes.
- **Administrator (`/api/admin/*`)**: 42 routes (protected by `firebase.auth`, `role:Administrator`).
- **Shop Owner (`/api/shop/*`)**: 11 routes (protected by `firebase.auth`, `role:Shop Owner,Administrator`).
- **Service Centre Owner (`/api/garage/*`)**: 12 routes (protected by `firebase.auth`, `role:Service Centre Owner,Administrator`).
- **Vehicle Owner (`/api/vehicle-owner/*`)**: **0 routes** (to be added in Phases 06.2–06.8).

## 3. Firestore Collections Referenced in Source Code

Verified via `backend/app/Services/Firebase/*.php` (note: live read-only Firestore inspection was not executed in this phase; all structural findings are from source inspection and project docs):

- `users`, `providers`, `shops`, `service_centres`
- `categories_parts`, `categories_services`
- `spare_parts`, `stock_history`, `price_history`, `shop_inquiries`, `shop_analytics`
- `services_catalog`, `supported_vehicles`, `garage_inquiries`, `garage_analytics`
- `reviews`, `diagnosis_reference`, `diagnosis_logs`
- `api_logs`, `api_alerts`

## 4. Authentication, Identity & Foundation Component

- **Identity Resolution**: `FirebaseAuthService::resolveUserFromClaims()` resolves `users` and `providers` strictly by verified `firebase_uid` (no email-based privilege inheritance). Existing legacy records may have numeric Firestore document IDs (`id !== firebase_uid`).
- **Shared Foundation Added**: `App\Support\VehicleOwnerAuth` (`backend/app/Support/VehicleOwnerAuth.php`) resolves trusted Vehicle Owner identity (`user_doc_id`, `firebase_uid`) strictly from Firebase-verified request attributes, enforces strict ownership (`owner_uid` must match `firebase_uid` when present; if both `owner_uid` and `owner_id` exist, **both** must match; legacy `owner_id`-only fallback is permitted solely when `owner_uid`/`firebase_uid` keys are absent; malformed, null, empty, or conflicting identifiers are rejected with `403`), and provides standard `{ status, success, ... }` JSON response helpers.
- **Mock Fallback Restriction**: Future Vehicle Owner Firebase services must **not** silently fall back to `Mock*` fixtures when Firestore is unavailable; they must return `503` / `500` errors.

## 5. Image & Attachment Storage Recommendations

- Reuse the Phase 04 private Laravel local storage pattern (`storage/app/private/...`) behind authenticated ownership-checked streaming endpoints for Phase 06 vehicle/profile images, noting that local files are not shared across developer machines until cloud object storage is enabled in a later phase.
- Never store large base64 images inside Firestore documents or expose private files via `public/` storage URLs.
