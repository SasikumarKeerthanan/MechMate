# MechMate Platform — Individual Technical Documentation

**Modules Covered:**
1. **Administrator Portal & Dashboard (`/admin/*`)**
2. **Authentication & Forgot Password / Reset Password Workflow (`/admin/login`, `/forgot-password`, `/reset-password`)**

---

## 1. Module Overview & Architecture

### 1.1 End-to-End Architecture
The MechMate platform is built on a decoupled three-tier architecture:
- **Presentation Tier (Frontend):** A Single Page Application (SPA) built with **React 18** and **Vite**, using **React Router** for client-side routing and **Axios** (`frontend/src/api/axios.js`, `frontend/src/api/services.js`) for HTTP communication.
- **Application Tier (Backend):** A **Laravel 11 (PHP 8.2)** RESTful API server (`backend/routes/api.php`) that handles request validation, business logic, telemetry aggregation, and cross-collection synchronization.
- **Data Tier (Database):** **Google Firebase Firestore** (accessed via the `kreait/firebase-php` SDK and `Kreait\Firebase\Contract\Firestore`), providing NoSQL document storage across dedicated collections.

### 1.2 Service / Repository Pattern & Dependency Injection
To decouple HTTP controllers from database implementation details, the backend implements the **Service/Repository Pattern** using PHP Interface Contracts located in `backend/app/Services/Contracts/`:
- `AdminAuthServiceInterface`
- `UserServiceInterface`
- `ProviderServiceInterface`
- `CategoryServiceInterface`
- `DiagnosisServiceInterface`
- `ReviewServiceInterface`
- `MonitoringServiceInterface`
- `ReportServiceInterface`

In `backend/app/Providers/AppServiceProvider.php`, Laravel's IoC container binds each interface to its concrete implementation:
- **Live Firebase Services** (`App\Services\Firebase\Firebase*Service`): Bound for `UserServiceInterface`, `ProviderServiceInterface`, `CategoryServiceInterface`, `DiagnosisServiceInterface`, `ReviewServiceInterface`, `MonitoringServiceInterface`, and `ReportServiceInterface`. Each Firebase service initializes `FirestoreClient` and maintains a `Mock*Service` fallback instance in case Firestore credentials are missing or a connection error occurs.
- **Auth Service** (`App\Services\Mock\MockAdminAuthService`): Bound to `AdminAuthServiceInterface`, handling multi-role authentication, 6-digit OTP generation, and 15-minute `Cache` token storage.

---

## 2. Mermaid.js Architecture & Process Flowcharts

### Diagram 1: System & Service-Layer Architecture
```mermaid
flowchart LR
    UI["React 18 / Vite UI\n(/admin/*, /forgot-password)"] --> API["Axios API Client\n(frontend/src/api/services.js)"]
    API -->|"HTTP/JSON (/api/*)"| Routes["Laravel 11 Routes\n(routes/api.php)"]
    Routes --> Controllers["API Controllers\n(Admin/*, AuthController)"]
    Controllers -->|"Dependency Injection"| Contracts["Service Interfaces\n(*ServiceInterface)"]
    Contracts -->|"AppServiceProvider"| FirebaseServices["Firebase Services\n(Firebase*Service.php)"]
    Contracts -->|"AppServiceProvider"| AuthService["Auth Service\n(MockAdminAuthService.php)"]
    FirebaseServices -->|"kreait/firebase-php"| Firestore[("Firebase Firestore\nCollections")]
    AuthService -->|"15-min TTL"| Cache[("Laravel Cache\n(OTP & Passwords)")]
```

### Diagram 2: 3-Step Forgot Password & Reset Password Flow
```mermaid
sequenceDiagram
    actor User
    participant UI as ForgotPassword.jsx
    participant API as AuthController.php
    participant Service as MockAdminAuthService.php
    participant Cache as Laravel Cache

    User->>UI: Step 1: Enter Account Email
    UI->>API: POST /api/auth/forgot-password {email}
    API->>Service: forgotPassword(email)
    alt Email Not Found
        Service-->>API: NotFoundHttpException
        API-->>UI: 404 Not Found
    else Email Found (5 Supported Roles)
        Service->>Service: Generate 6-digit OTP
        Service->>Cache: Put password_reset_{email} (15 min TTL)
        Service-->>API: 200 OK {debug_code, role}
        API-->>UI: Advance to Step 2 (15:00 countdown)
    end

    User->>UI: Step 2: Enter 6-Digit OTP
    UI->>API: POST /api/auth/verify-code {email, code}
    API->>Service: verifyResetCode(email, code)
    Service->>Cache: Validate code & expiration
    alt Invalid or Expired
        API-->>UI: 422 Unprocessable Entity
    else Valid OTP
        API-->>UI: 200 OK -> Advance to Step 3
    end

    User->>UI: Step 3: Enter New Password & Confirm
    UI->>API: POST /api/auth/reset-password {email, code, password, password_confirmation}
    API->>Service: resetPassword(data)
    Service->>Cache: Update mock_user_pw_{email} & clear OTP
    API-->>UI: 200 OK -> Show Success Modal
```

### Diagram 3: Provider Approval & Cross-Collection Sync Workflow
```mermaid
flowchart TD
    Pending["Pending Provider\n(status: 'pending')"] --> AdminInspect["Admin Inspects Documents\n(BR, TIN, NVQ Certificates)"]
    AdminInspect -->|Approve| ApproveAPI["POST /api/admin/providers/{id}/approve"]
    AdminInspect -->|Reject| RejectAPI["POST /api/admin/providers/{id}/reject"]
    AdminInspect -->|Suspend/Activate| StatusAPI["PUT /api/admin/providers/{id}/status"]

    ApproveAPI --> UpdateProv["Update `providers` collection\n(status: 'approved', email_verified: false)"]
    RejectAPI --> UpdateRej["Update `providers` collection\n(status: 'rejected', rejection_reason)"]
    StatusAPI --> UpdateStat["Update `providers` collection\n(status: 'active' | 'suspended')"]

    UpdateProv --> Cascade["syncProviderTargetCollection(id, type, status)"]
    UpdateRej --> Cascade
    UpdateStat --> Cascade

    Cascade -->|"type === 'shop'"| ShopsCol[("`shops` Collection")]
    Cascade -->|"type === 'service_center'"| GaragesCol[("`service_centres` Collection")]
```

---

## 3. Detailed Feature Breakdown — Administrator Module (`/admin/*`)

All Admin routes are wrapped in `ProtectedRoute` and `AdminLayout` (`frontend/src/layouts/AdminLayout/AdminLayout.jsx`), which dynamically updates `document.title` and polls pending provider counts (`providersApi.getPending()`) and flagged review counts (`reviewsApi.getFlagged()`) for live sidebar badge indicators.

| Page / Route | Frontend Component | Purpose & User Actions | Backend Controller & Business Logic |
| :--- | :--- | :--- | :--- |
| **Dashboard**<br>`/admin/dashboard` | `DashboardPage.jsx` | Displays platform-wide KPIs (Total Users, Vehicle Owners, Spare Part Shops, Service Centres, Mechanics, Pending Approvals), API usage telemetry, and recent activity feed. | `DashboardController::stats()` returns structured KPIs, API usage counts (`gemini`, `vision`, `maps`), and recent activity events. |
| **User Management**<br>`/admin/users` | `UsersPage.jsx` | Search, filter by role/status, inspect user details, and toggle user account status (`active`, `inactive`, `blocked`) or delete users. | `UserController` (`index`, `show`, `update`, `updateStatus`, `destroy`, `deactivate`, `activate`) backed by `FirebaseUserService` querying the `users` collection. |
| **Provider Approvals**<br>`/admin/providers` | `ProvidersPage.jsx` | Tabbed queue (`Pending`, `Shops`, `Service Centres`, `Mechanics`). Admins inspect attached documents (BR, TIN, NVQ), approve/reject registrations, suspend/activate providers, and view email verification stats. | `ProviderController` + `FirebaseProviderService` (`approveProvider`, `rejectProvider`, `updateProviderStatus`, `getEmailVerificationStats`). Automatically cascades status changes to `shops` and `service_centres` via `syncProviderTargetCollection()`. |
| **Category Management**<br>`/admin/categories` | `CategoriesPage.jsx` | Tabbed CRUD interface for **Spare Part Categories** and **Garage Service Categories**. Supports creating, editing, and deleting categories with instant optimistic UI updates and live refetch. | `CategoryController` + `FirebaseCategoryService` (`categories_parts` and `categories_services` collections). Deletion purges matching documents by ID or case-insensitive name. |
| **Diagnosis Reference**<br>`/admin/diagnosis-data` | `DiagnosisDataPage.jsx` | Manage symptom-to-fault mapping rules (severity, category, cause, solution) and view recent AI/rule-matched diagnosis search history. | `DiagnosisDataController` + `FirebaseDiagnosisService` (`diagnosis_reference` and `diagnosis_logs` collections). |
| **API Monitoring**<br>`/admin/monitoring` | `MonitoringPage.jsx` | Real-time system health, API success/failure rates, average latency for Gemini, Vision, Speech, and Maps APIs, filterable request logs, and active alert dismissal. | `MonitoringController` + `FirebaseMonitoringService` (`api_logs` and `api_alerts` collections). |
| **Review Moderation**<br>`/admin/reviews` | `ReviewsPage.jsx` | Filter customer reviews by rating, target type, or flagged status; publish, hide, or permanently delete reviews. | `ReviewController` + `FirebaseReviewService` (`reviews` collection). Hidden reviews are automatically suppressed from Shop and Garage review feeds. |
| **System Reports**<br>`/admin/reports` | `ReportsPage.jsx` | Visualizes aggregated platform analytics and provides one-click **CSV/PDF** report export. | `ReportController` (`summary`, `export`) + `FirebaseReportService::getSummary()` aggregating live counts across `users`, `providers`, `reviews`, `diagnosis_reference`, and `diagnosis_logs`. |

---

## 4. Detailed Feature Breakdown — Forgot Password / Reset Password Module

### 4.1 Supported User Roles
`MockAdminAuthService` supports password recovery across all 5 MechMate user roles:
1. `Administrator` (`admin@mechmate.lk`)
2. `Vehicle Owner` (`owner@mechmate.lk`, `ashan@email.com`, `nimal@email.com`)
3. `Shop Owner` (`shop@mechmate.lk`, `autofix@lk.com`)
4. `Service Centre Owner` (`service@mechmate.lk`, `speed@srv.com`)
5. `Mechanic` (`mechanic@mechmate.lk`, `qm@hub.com`)

### 4.2 Components & Security Mechanisms
- **`AdminLoginPage.jsx` (`/admin/login`):** Authenticates credentials via `POST /api/auth/admin/login`, stores the bearer token in `AuthContext`, and provides a direct link to `/forgot-password`.
- **`ForgotPassword.jsx` (`/forgot-password`):** Implements a **3-Step Recovery Wizard** with a live stepper indicator:
  - **Step 1 (Email):** Validates email format, submits to `POST /api/auth/forgot-password`, and displays a development OTP banner (`debug_code`) with a 15-minute (`900s`) countdown timer.
  - **Step 2 (Verify):** 6-digit OTP input boxes with auto-focus, paste support, and resend capability. Validates against `POST /api/auth/verify-code`.
  - **Step 3 (New Password):** Enforces minimum 8-character length, password confirmation matching, and a real-time **Password Strength Meter** checking 4 criteria (8+ chars, 1+ number, upper & lower case, special character).
- **`ResetPassword.jsx` (`/reset-password`):** Supports direct link-based recovery via URL query parameters (`?email=...&code=...` or `?token=...`), validating against `POST /api/auth/reset-password`.
- **Backend (`AuthController.php`):** Enforces Laravel validation (`email`, `code` size 6, `password` min 8 + `confirmed`), returns HTTP `404` for unknown emails, `422` for invalid/expired OTPs or mismatched passwords, and clears the cached OTP upon successful reset.

---

## 5. Database Schema (Firebase Firestore Collections)

| Collection Name | Key Fields & Data Types | Purpose & Relationships |
| :--- | :--- | :--- |
| `users` | `id` (string), `name` (string), `email` (string), `role` (string: `vehicle_owner`), `status` (string: `active` \| `inactive` \| `blocked`), `vehicles` (array), `vehicles_count` (int), `total_bookings` (int), `created_at` (string), `last_active` (string) | Stores registered vehicle owners and their account status. |
| `providers` | `id` (string), `type` (string: `shop` \| `service_center` \| `mechanic`), `business_name` (string), `owner_name` (string), `email` (string), `phone` (string), `city` (string), `address` (string), `status` (string: `pending` \| `approved` \| `rejected` \| `suspended`), `approval_status` (string), `email_verified` (bool), `email_verification_status` (string), `rejection_reason` (string\|null), `license_number` (string), `tax_id` (string), `documents` (array) | Master provider registry. Status updates cascade to `shops` and `service_centres` collections. |
| `categories_parts` | `id` (string), `name` (string), `icon` (string), `item_count` (int), `description` (string), `active` (bool), `created_at` (string) | Single source of truth for spare-part categories consumed by Admin and Shop Inventory. |
| `categories_services` | `id` (string), `name` (string), `icon` (string), `estimated_time` (string), `popular` (bool), `description` (string), `active` (bool), `created_at` (string) | Single source of truth for garage service categories consumed by Admin and Garage Services Catalog. |
| `diagnosis_reference` | `id` (string), `symptom` (string), `possible_fault` (string), `cause` (string), `solution` (string), `severity` (string: `Low` \| `Medium` \| `High` \| `Critical`), `category` (string), `created_at` (string) | Symptom-to-fault reference rules used by the AI/rule-based diagnosis engine. |
| `diagnosis_logs` | `id` (string), `query` (string), `user` (string), `vehicle` (string), `detected_fault` (string), `severity` (string), `status` (string), `created_at` (string) | Audit log of user diagnosis searches. |
| `reviews` | `id` (string), `user` (string), `target_name` (string), `target_type` (string: `shop` \| `service_center`), `shop_id` (string), `garage_id` (string), `rating` (int), `comment` (string), `status` (string: `published` \| `hidden`), `flagged` (bool), `flag_reason` (string\|null), `created_at` (string) | Customer reviews moderated by Admin; `hidden` reviews are filtered out from provider portals. |
| `api_logs` | `id` (string), `api_name` (string), `endpoint` (string), `status` (string: `success` \| `failed`), `http_code` (int), `latency_ms` (int), `error_message` (string\|null), `timestamp` (string) | Telemetry logs for Gemini, Cloud Vision, Speech-to-Text, and Google Maps APIs. |
| `api_alerts` | `id` (string), `api_name` (string), `severity` (string), `message` (string), `failure_count` (int), `last_occurred` (string), `status` (string: `active`) | Active API failure alerts displayed in Admin Monitoring. |

---

## 6. REST API Endpoint Reference Table

### 6.1 Authentication Endpoints (`/api/auth/*`)
| Method | Endpoint | Controller Method | Request Payload | JSON Response Structure |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/admin/login` | `AuthController@adminLogin` | `email`, `password` | `{ status, success, token, admin }` |
| `POST` | `/api/auth/forgot-password` | `AuthController@forgotPassword` | `email` | `{ status, success, message, debug_code, role }` |
| `POST` | `/api/auth/verify-code` | `AuthController@verifyResetCode` | `email`, `code` (6 chars) | `{ status, success, message }` |
| `POST` | `/api/auth/reset-password` | `AuthController@resetPassword` | `email`, `code`, `password`, `password_confirmation` | `{ status, success, message }` |

### 6.2 Administrator Endpoints (`/api/admin/*`)
| Method | Endpoint | Controller Method | Query / Body Params | JSON Response Structure |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/dashboard-stats` | `DashboardController@stats` | — | `{ success, stats: { kpis, api_usage, recent_activity } }` |
| `GET` | `/api/admin/users` | `UserController@index` | `?role=&status=&search=` | `{ success, users, total }` |
| `GET` | `/api/admin/users/{id}` | `UserController@show` | — | `{ success, user }` |
| `PUT` | `/api/admin/users/{id}` | `UserController@update` | User fields | `{ success, message, user }` |
| `PUT` | `/api/admin/users/{id}/status` | `UserController@updateStatus` | `status` (`active`\|`blocked`\|`inactive`) | `{ success, message, user }` |
| `PATCH` | `/api/admin/users/{id}/activate` | `UserController@activate` | — | `{ success, message, user }` |
| `PATCH` | `/api/admin/users/{id}/deactivate` | `UserController@deactivate` | — | `{ success, message, user }` |
| `DELETE` | `/api/admin/users/{id}` | `UserController@destroy` | — | `{ success, message }` |
| `GET` | `/api/admin/providers` | `ProviderController@index` | `?type=&status=&search=` | `{ success, providers, total }` |
| `GET` | `/api/admin/providers/pending` | `ProviderController@pending` | — | `{ success, providers, total }` |
| `GET` | `/api/admin/providers/email-verification-status` | `ProviderController@emailVerificationStatus` | — | `{ success, stats }` |
| `GET` | `/api/admin/providers/{id}` | `ProviderController@show` | — | `{ success, provider }` |
| `POST` | `/api/admin/providers/{id}/approve` | `ProviderController@approve` | — | `{ success, message, provider }` |
| `POST` | `/api/admin/providers/{id}/reject` | `ProviderController@reject` | `reason` (optional) | `{ success, message, provider }` |
| `PUT` | `/api/admin/providers/{id}/status` | `ProviderController@updateStatus` | `status` | `{ success, message, provider }` |
| `GET` | `/api/admin/categories/parts` | `CategoryController@getParts` | — | `{ success, categories, total }` |
| `POST` | `/api/admin/categories/parts` | `CategoryController@storePart` | `name`, `icon`, `description` | `{ success, message, category }` |
| `PUT` | `/api/admin/categories/parts/{id}` | `CategoryController@updatePart` | `name`, `icon`, `description`, `active` | `{ success, message, category }` |
| `DELETE` | `/api/admin/categories/parts/{id}` | `CategoryController@destroyPart` | — | `{ success, message, deleted_id }` |
| `GET` | `/api/admin/categories/services` | `CategoryController@getServices` | — | `{ success, categories, total }` |
| `POST` | `/api/admin/categories/services` | `CategoryController@storeService` | `name`, `icon`, `estimated_time`, `popular` | `{ success, message, category }` |
| `PUT` | `/api/admin/categories/services/{id}` | `CategoryController@updateService` | `name`, `icon`, `estimated_time`, `active` | `{ success, message, category }` |
| `DELETE` | `/api/admin/categories/services/{id}` | `CategoryController@destroyService` | — | `{ success, message, deleted_id }` |
| `GET` | `/api/admin/diagnosis-data` | `DiagnosisDataController@index` | `?severity=&category=&search=` | `{ success, entries, total }` |
| `POST` | `/api/admin/diagnosis-data` | `DiagnosisDataController@store` | `symptom`, `possible_fault`, `cause`, `solution`, `severity`, `category` | `{ success, message, entry }` |
| `PUT` | `/api/admin/diagnosis-data/{id}` | `DiagnosisDataController@update` | Diagnosis rule fields | `{ success, message, entry }` |
| `DELETE` | `/api/admin/diagnosis-data/{id}` | `DiagnosisDataController@destroy` | — | `{ success, message }` |
| `GET` | `/api/admin/diagnosis-history` | `DiagnosisDataController@history` | — | `{ success, history, total }` |
| `GET` | `/api/admin/monitoring` | `MonitoringController@live` | — | `{ success, activeUsers, onlineProviders, apis }` |
| `GET` | `/api/admin/monitoring/api-logs` | `MonitoringController@apiLogs` | `?api_name=&status=` | `{ success, logs, total }` |
| `GET` | `/api/admin/monitoring/alerts` | `MonitoringController@alerts` | — | `{ success, alerts, total }` |
| `GET` | `/api/admin/reviews` | `ReviewController@index` | `?rating=&target_type=&status=&search=` | `{ success, reviews, total }` |
| `GET` | `/api/admin/reviews/flagged` | `ReviewController@flagged` | — | `{ success, reviews, flagged, total }` |
| `PUT` | `/api/admin/reviews/{id}/status` | `ReviewController@updateStatus` | `status` (`published`\|`hidden`) | `{ success, message, review }` |
| `PATCH` | `/api/admin/reviews/{id}/approve` | `ReviewController@approve` | — | `{ success, message, review }` |
| `DELETE` | `/api/admin/reviews/{id}` | `ReviewController@destroy` | — | `{ success, message }` |
| `GET` | `/api/admin/reports/summary` | `ReportController@summary` | — | `{ success, report }` |
| `GET` | `/api/admin/reports/export` | `ReportController@export` | `?format=csv\|pdf` | `{ success, format, filename, rows, timestamp }` |

---

## 7. Testing, Verification & Engineering Fixes Summary

### 7.1 Automated PHPUnit Test Suite (`backend/tests/Feature/SystemAuditTest.php`)
The end-to-end integration test suite (`php artisan test --filter=SystemAuditTest`) validates **9 test cases (96 assertions)** against live Firestore:
- `test_category_endpoints`: Verifies part/service category listing, creation (`201`), deletion (`200` with `deleted_id`), and confirms deleted categories are absent from subsequent queries.
- `test_provider_endpoints`: Verifies provider listing, pending queue, and email verification statistics.
- `test_user_endpoints`: Verifies user listing and response structure.
- `test_review_endpoints`: Verifies review listing and `/api/admin/reviews/flagged` returning both `reviews` and `flagged` keys.
- `test_monitoring_endpoints`: Verifies live telemetry and active alerts endpoints.
- `test_auth_forgot_password_flow`: Verifies OTP generation (`200`), valid code verification (`200`), invalid code rejection (`422`), and password confirmation mismatch rejection (`422`).

### 7.2 Key Engineering Fixes Resolved
1. **Cross-Collection Provider Synchronization:** Implemented `syncProviderTargetCollection()` in `FirebaseProviderService.php` so Admin approvals, rejections, and suspensions automatically propagate from `providers` to `shops` and `service_centres`.
2. **Single Source of Truth for Categories:** Removed hardcoded `DEFAULT_CATEGORIES` and `DEFAULT_SERVICE_CATEGORIES` from `ShopInventory.jsx` and `ServicesCatalog.jsx`, and upgraded `FirebaseCategoryService::deletePartCategory()` / `deleteServiceCategory()` to purge matching documents by ID or case-insensitive name.
3. **Review Moderation Filtering:** Added `$isPublished = ($d['status'] ?? 'published') !== 'hidden';` in `FirebaseShopOwnerService` and `FirebaseServiceCentreService` so reviews hidden by Admin are immediately suppressed from provider dashboards.
4. **Dynamic Browser Tab Titles:** Updated `index.html` and added `location.pathname` title mapping in `AdminLayout.jsx`, `ShopLayout.jsx`, `GarageLayout.jsx`, and Auth pages.
