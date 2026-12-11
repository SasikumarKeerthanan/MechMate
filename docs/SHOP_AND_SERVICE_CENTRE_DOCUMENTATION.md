# MechMate Platform — Spare Parts Shop & Service Centre Modules: Technical & Functional Documentation

**Platform:** MechMate (Vehicle Fault Diagnosis & Automotive Service Platform)  
**Tech Stack:** React 18 (Vite), Laravel 11 (PHP 8.2), Google Firebase Firestore, Firebase Storage  
**Module Ownership:** Sara (Spare Parts Shops & Service Centres, Firebase Storage Rules, Seed Data, User Manuals) with cross-collection & Admin synchronization integrated with the Admin Portal.

---

## 1. Module Overview & Role Scope

### 1.1 Purpose of the Modules
- **Spare Parts Shop Module (`/shop/*`):** Enables automotive parts merchants to manage their storefront profile, maintain real-time spare-part inventory, track stock thresholds (`in_stock`, `low_stock`, `out_of_stock`), log price/stock audit histories, respond to customer inquiries, and monitor ratings/reviews.
- **Service Centre (Garage) Module (`/garage/*`):** Enables automotive workshops and authorized service centres to manage their business profile, configure supported vehicle categories (Car, SUV, Van, Motorbike, Three-Wheeler, Heavy-Duty), maintain a catalog of repair/maintenance service packages, respond to customer booking inquiries, and monitor customer reviews.

### 1.2 Cross-Role Interaction
- **Vehicle Owners:** Discover nearby Spare Parts Shops and Service Centres using geolocation (Haversine radius search), browse parts/services filtered by categories, submit inquiries/booking requests, and post ratings & reviews.
- **Mechanics:** Reference shop part availability and service centre capabilities during fault diagnosis and repair workflows.
- **Administrator Portal (`/admin/providers`, `/admin/categories`, `/admin/reviews`):**
  - Approves, rejects, or suspends provider accounts (`providers` collection), cascading status updates to `shops` and `service_centres`.
  - Manages the single-source-of-truth `categories_parts` and `categories_services` collections consumed by Shop Inventory and Garage Services Catalog.
  - Moderates customer reviews (`reviews` collection); reviews marked `hidden` by Admin are suppressed from Shop and Garage review feeds.

### 1.3 Onboarding, Approval Lifecycle & Auth
- **Approval Lifecycle:** New provider registrations enter with `status: 'pending'` and `email_verified: false`.
  - `pending` ➔ Admin inspects BR/TIN/permit documents ➔ `approved` (dispatches verification code stub) or `rejected` (records `rejection_reason`).
  - Approved providers can be toggled between `active` and `suspended`.
- **Verification Badges:** `ShopLayout.jsx` and `GarageLayout.jsx` render `✓ Verified Provider` / `✓ Verified Service Centre` or `⏳ Verification Pending` dynamically based on `email_verification_status` and `email_verified`.
- **Authentication & Recovery:** Role-based login and the 3-step Forgot Password / Reset Password wizard (`/forgot-password`, `/reset-password`) support `Shop Owner` (`shop@mechmate.lk`) and `Service Centre Owner` (`service@mechmate.lk`) accounts via `AuthController` and `MockAdminAuthService` (6-digit OTP with 15-minute `Cache` TTL).

---

## 2. End-to-End Flowcharts

### Flowchart 1: Provider Registration, Admin Approval & Cross-Collection Sync
```mermaid
flowchart TD
    Reg["Provider Registers\n(Shop or Service Centre)"] --> Pending["Stored in `providers` collection\nstatus: 'pending', email_verified: false"]
    Pending --> AdminQueue["Admin Views Pending Queue\n(/admin/providers)"]
    AdminQueue --> Inspect["Admin Inspects Documents\n(BR, TIN, Safety Permits)"]
    Inspect -->|Approve| ApproveAPI["POST /api/admin/providers/{id}/approve"]
    Inspect -->|Reject| RejectAPI["POST /api/admin/providers/{id}/reject"]
    Inspect -->|Suspend/Activate| StatusAPI["PUT /api/admin/providers/{id}/status"]

    ApproveAPI --> UpdateProv["Update `providers`\nstatus: 'approved'"]
    RejectAPI --> UpdateRej["Update `providers`\nstatus: 'rejected', rejection_reason"]
    StatusAPI --> UpdateStat["Update `providers`\nstatus: 'active' | 'suspended'"]

    UpdateProv --> Sync["FirebaseProviderService::syncProviderTargetCollection()"]
    UpdateRej --> Sync
    UpdateStat --> Sync

    Sync -->|"type === 'shop'"| ShopsCol[("`shops` Collection\nUpdated status")]
    Sync -->|"type === 'service_center'"| GaragesCol[("`service_centres` Collection\nUpdated status")]
```

**Step-by-Step Walkthrough:**
1. A Shop or Service Centre registers and is stored in `providers` with `status: 'pending'`.
2. Admin opens `/admin/providers`, inspects attached BR/TIN documents, and triggers Approve, Reject, or Suspend.
3. `FirebaseProviderService` updates `providers` and invokes `syncProviderTargetCollection($id, $type, $status)` to mirror the status into `shops` or `service_centres`.

---

### Flowchart 2: Spare Parts Shop Discovery, Inventory & Category Sync
```mermaid
flowchart LR
    Owner["Vehicle Owner"] -->|"Lat/Lng + Radius"| Haversine["Haversine Distance Filter\n(shops.coordinates)"]
    Haversine --> ShopList["Nearby Approved Shops"]
    ShopList --> Browse["Browse Parts\n(GET /api/shop/parts)"]

    Admin["Admin (/admin/categories)"] -->|"CRUD"| CatParts[("`categories_parts`")]
    CatParts -->|"GET /api/admin/categories/parts"| ShopUI["ShopInventory.jsx\n(Filter & Add/Edit Modal)"]

    ShopOwner["Shop Owner"] -->|"Add / Update Part"| ShopAPI["POST/PUT /api/shop/parts"]
    ShopAPI --> StockCheck{"Stock Quantity?"}
    StockCheck -->|"> 5"| InStock["availability: 'in_stock'"]
    StockCheck -->|"1 - 5"| LowStock["availability: 'low_stock'"]
    StockCheck -->|"0"| OutStock["availability: 'out_of_stock'"]
    ShopAPI -->|"Price Changed"| PriceLog[("`price_history`")]
    ShopAPI -->|"Stock Changed"| StockLog[("`stock_history`")]
```

**Step-by-Step Walkthrough:**
1. Vehicle Owners query nearby shops using Haversine distance against `shops.coordinates` (`lat`, `lng`).
2. `ShopInventory.jsx` fetches `categories_parts` directly from `/api/admin/categories/parts` on mount and modal open (no static fallback arrays).
3. When a Shop Owner updates `stock_quantity` or `price`, `FirebaseShopOwnerService::updateSparePart()` automatically recalculates `availability` (`in_stock`, `low_stock`, `out_of_stock`) and writes audit entries to `stock_history` and `price_history`.

---

### Flowchart 3: Service Centre Discovery, Service Catalog & Category Sync
```mermaid
flowchart LR
    Diag["Fault Diagnosis Result"] -->|"Recommended Service"| Owner["Vehicle Owner"]
    Owner -->|"Location + Vehicle Type"| Filter["Filter `service_centres` &\n`supported_vehicles`"]
    Filter --> Catalog["View Service Packages\n(GET /api/garage/services)"]
    Catalog --> Inquiry["Submit Booking Inquiry\n(garage_inquiries)"]
    Inquiry --> GarageOwner["Garage Owner\n(/garage/inquiries)"]
    GarageOwner -->|"POST /api/garage/inquiries/{id}/reply"| Replied["status: 'replied'"]

    Admin["Admin (/admin/categories)"] -->|"CRUD"| CatSrv[("`categories_services`")]
    CatSrv -->|"GET /api/admin/categories/services"| GarageUI["ServicesCatalog.jsx\n(Filter & Add/Edit Modal)"]
```

**Step-by-Step Walkthrough:**
1. Vehicle Owners match diagnosis results against Service Centres supporting their vehicle type (`supported_vehicles`).
2. `ServicesCatalog.jsx` loads categories exclusively from `categories_services` via `/api/admin/categories/services`.
3. Customers submit service inquiries stored in `garage_inquiries`; Garage Owners respond via `/garage/inquiries`.

---

### Flowchart 4: Ratings & Reviews Submission and Admin Moderation Suppression
```mermaid
flowchart TD
    Cust["Vehicle Owner"] -->|"Submits Rating (1-5) & Comment"| RevCol[("`reviews` Collection\nstatus: 'published'")]
    RevCol -->|"Flagged by User/System"| AdminRev["Admin Moderation Queue\n(/admin/reviews)"]
    AdminRev -->|"Hide Review"| HideAPI["PUT /api/admin/reviews/{id}/status\n{status: 'hidden'}"]
    AdminRev -->|"Approve/Publish"| PubAPI["PATCH /api/admin/reviews/{id}/approve"]

    RevCol -->|"GET /api/shop/reviews\nGET /api/garage/reviews"| Filter{"status !== 'hidden'?"}
    Filter -->|Yes| Visible["Displayed on ShopReviews.jsx\n& GarageReviews.jsx"]
    Filter -->|No| Suppressed["Suppressed from Provider Feeds"]
```

---

## 3. Spare Parts Shop Module — Detailed Specification

### 3.1 Storefront Profile & Location (`/shop/profile`)
- **Component:** `frontend/src/pages/shop/ShopProfile.jsx`
- **Managed Fields:** `name`, `owner_name`, `email`, `phone`, `city`, `address`, `opening_hours`, `coordinates` (`{ lat, lng }`), `description`, `specialty`, `license_number`, `tax_id`.
- **Cross-Collection Sync:** `FirebaseShopOwnerService::updateProfile()` updates `shops` and merges basic fields (`business_name`, `phone`, `address`, `city`, `specialty`) back to `providers`.

### 3.2 Part Inventory & Catalog Management (`/shop/inventory`)
- **Component:** `frontend/src/pages/shop/ShopInventory.jsx`
- **Fields:** `name`, `part_number`, `category` (linked to `categories_parts`), `vehicle_compatibility` (array of makes/models), `brand`, `model`, `price` (LKR), `condition` (`Brand New` / `Used` / `Reconditioned`), `stock_quantity`, `availability`, `description`, `image_url`.
- **Automatic Stock Status Rules:**
  - `stock_quantity > 5` ➔ `in_stock`
  - `1 <= stock_quantity <= 5` ➔ `low_stock` (triggers low-stock warning widget & KPI badge on `ShopDashboard.jsx` and `ShopLayout.jsx`)
  - `stock_quantity === 0` ➔ `out_of_stock`
- **Image Upload Validation:** Supports JPG/PNG formats up to 2MB max file size, stored in Firebase Storage under `/shops/{shopId}/parts/{partId}`.
- **Audit History:** `GET /api/shop/parts/{id}/history` returns normalized `stock_history` (`date`, `old_quantity`, `new_quantity`, `quantity_change`, `final_quantity`, `change_type`, `notes`) and `price_history` (`date`, `old_price`, `new_price`, `reason`).

### 3.3 Discovery, Inquiries & Analytics
- **Haversine Geolocation Discovery:** Vehicle owners filter `shops` by calculating great-circle distance between user `(lat, lng)` and `shop.coordinates`.
- **Inquiries (`/shop/inquiries`):** `ShopInquiries.jsx` lists customer questions with vehicle details and status (`pending` / `replied`), allowing responses via `POST /api/shop/inquiries/{id}/reply`.
- **Analytics (`/shop/dashboard`):** `ShopDashboard.jsx` displays KPIs (`profile_views`, `total_parts`, `low_stock_count`, `pending_inquiries`, `average_rating`) and Top 5 Most Viewed Spare Parts.

---

## 4. Service Centre (Garage) Module — Detailed Specification

### 4.1 Garage Profile & Supported Vehicles (`/garage/profile`, `/garage/vehicles`)
- **Profile (`GarageProfile.jsx`):** Manages `business_name`, `owner_name`, `email`, `phone`, `city`, `address`, `location` (`{ lat, lng }`), `working_hours`, `business_type`, `description`, `specialty`, `license_number`, `tax_id`.
- **Supported Vehicles (`SupportedVehicles.jsx`):** Interactive multi-select configuration for vehicle types (`Car`, `SUV`, `Van`, `Motorbike`, `Three-Wheeler`, `Heavy-Duty`) and brand specialization notes stored in `supported_vehicles`.

### 4.2 Service Catalog & Packages (`/garage/services`)
- **Component:** `frontend/src/pages/garage/ServicesCatalog.jsx`
- **Fields:** `name`, `category` (linked to `categories_services`), `estimated_price` (LKR), `estimated_duration`, `supported_vehicle_types` (array), `availability` (`available` / `unavailable`), `description`.
- **Category Sync:** Dynamically fetches `categories_services` from `/api/admin/categories/services` on mount and modal open.

### 4.3 Inquiries, Reviews & Analytics (`/garage/inquiries`, `/garage/reviews`, `/garage/dashboard`)
- **Inquiries (`GarageInquiries.jsx`):** Displays customer service requests, vehicle details, and timestamps; supports quick-template replies via `POST /api/garage/inquiries/{id}/reply`.
- **Reviews (`GarageReviews.jsx`):** Displays published customer ratings (1–5 stars) and comments, suppressing any review with `status === 'hidden'`.
- **Dashboard (`GarageDashboard.jsx`):** Displays `profile_views`, `total_services`, `most_viewed_services`, `pending_inquiries`, and `average_rating`.

---

## 5. Firebase Firestore Schema & Storage Rules

### 5.1 Firestore Collections Schema

| Collection | Key Fields & Data Types |
| :--- | :--- |
| `providers` | `id` (string), `type` (`shop`\|`service_center`\|`mechanic`), `business_name` (string), `owner_name` (string), `email` (string), `phone` (string), `city` (string), `address` (string), `status` (`pending`\|`approved`\|`rejected`\|`suspended`), `approval_status` (string), `email_verified` (bool), `email_verification_status` (string), `rejection_reason` (string\|null), `license_number` (string), `tax_id` (string), `documents` (array) |
| `shops` | `id` (string), `name` (string), `owner_name` (string), `email` (string), `phone` (string), `city` (string), `address` (string), `opening_hours` (string), `coordinates` (`{lat: number, lng: number}`), `description` (string), `specialty` (string), `status` (string), `license_number` (string), `tax_id` (string) |
| `spare_parts` | `id` (string), `shop_id` (string), `name` (string), `part_number` (string), `category` (string), `vehicle_compatibility` (array), `brand` (string), `model` (string), `price` (number), `description` (string), `image_url` (string\|null), `condition` (string), `stock_quantity` (int), `availability` (`in_stock`\|`low_stock`\|`out_of_stock`), `views_count` (int), `created_at` (string) |
| `service_centres` | `id` (string), `business_name` (string), `owner_name` (string), `email` (string), `phone` (string), `city` (string), `address` (string), `location` (`{lat: number, lng: number}`), `working_hours` (string), `business_type` (string), `description` (string), `specialty` (string), `status` (string), `license_number` (string), `tax_id` (string) |
| `services_catalog` | `id` (string), `garage_id` (string), `name` (string), `category` (string), `estimated_price` (number), `estimated_duration` (string), `supported_vehicle_types` (array), `availability` (`available`\|`unavailable`), `description` (string), `views_count` (int) |
| `categories_parts` | `id` (string), `name` (string), `icon` (string), `item_count` (int), `description` (string), `active` (bool), `created_at` (string) |
| `categories_services` | `id` (string), `name` (string), `icon` (string), `estimated_time` (string), `popular` (bool), `description` (string), `active` (bool), `created_at` (string) |
| `reviews` | `id` (string), `user` (string), `target_name` (string), `target_type` (`shop`\|`service_center`), `shop_id` (string), `garage_id` (string), `rating` (int), `comment` (string), `status` (`published`\|`hidden`), `flagged` (bool), `flag_reason` (string\|null), `created_at` (string) |

### 5.2 Firestore Security Rules & Firebase Storage Rules
- **Firestore Rules:**
  - Public/authenticated read access for `categories_parts`, `categories_services`, and `published` reviews.
  - Provider write access scoped to documents where `request.auth.uid == resource.data.owner_id` (or `shop_id` / `garage_id`).
  - Admin-only write access for `providers` approval status, `categories_*`, and `reviews.status` moderation.
- **Firebase Storage Rules (`storage.rules`):**
  ```
  rules_version = '2';
  service firebase.storage {
    match /b/{bucket}/o {
      match /shops/{shopId}/parts/{allPaths=**} {
        allow read: if true;
        allow write: if request.auth != null
                     && request.resource.size <= 2 * 1024 * 1024
                     && request.resource.contentType.matches('image/(jpeg|png)');
      }
      match /garages/{garageId}/{allPaths=**} {
        allow read: if true;
        allow write: if request.auth != null
                     && request.resource.size <= 2 * 1024 * 1024
                     && request.resource.contentType.matches('image/(jpeg|png)');
      }
    }
  }
  ```

---

## 6. Backend Services, API Endpoints & State/Data Flow

### 6.1 Laravel Controllers & Service Contracts
- **Shop Owner:** `ShopOwnerController` (`backend/app/Http/Controllers/Api/ShopOwner/ShopOwnerController.php`) ➔ `ShopOwnerServiceInterface` ➔ `FirebaseShopOwnerService`.
  - `GET /api/shop/profile`, `PUT /api/shop/profile`
  - `GET /api/shop/parts`, `POST /api/shop/parts`, `PUT /api/shop/parts/{id}`, `DELETE /api/shop/parts/{id}`
  - `GET /api/shop/parts/{id}/history`
  - `GET /api/shop/inquiries`, `POST /api/shop/inquiries/{id}/reply`
  - `GET /api/shop/reviews`, `GET /api/shop/analytics`
- **Service Centre:** `ServiceCentreController` (`backend/app/Http/Controllers/Api/ServiceCentre/ServiceCentreController.php`) ➔ `ServiceCentreServiceInterface` ➔ `FirebaseServiceCentreService`.
  - `GET /api/garage/profile`, `PUT /api/garage/profile`
  - `GET /api/garage/vehicles`, `PUT /api/garage/vehicles`
  - `GET /api/garage/services`, `POST /api/garage/services`, `PUT /api/garage/services/{id}`, `DELETE /api/garage/services/{id}`
  - `GET /api/garage/inquiries`, `POST /api/garage/inquiries/{id}/reply`
  - `GET /api/garage/reviews`, `GET /api/garage/analytics`

### 6.2 Single-Source-of-Truth & Cross-Collection Consistency
- **Category Synchronization:** `ShopInventory.jsx` and `ServicesCatalog.jsx` contain zero hardcoded category arrays; they fetch live `categories_parts` and `categories_services` from `categoriesApi.getParts()` and `categoriesApi.getServices()`.
- **Review Moderation:** Both `FirebaseShopOwnerService::getReviews()` and `FirebaseServiceCentreService::getReviews()` enforce `$isPublished = ($d['status'] ?? 'published') !== 'hidden';` so Admin-hidden reviews never leak to provider dashboards.
- **Provider Status Cascade:** `FirebaseProviderService::syncProviderTargetCollection()` ensures `providers`, `shops`, and `service_centres` remain synchronized on approval, rejection, or suspension.

---

## 7. Testing, Seed Data & Edge Cases

### 7.1 Seeded Data Commands
- `php artisan db:seed-firebase-providers`: Seeds sample shops (`SpeedServe Auto Parts`, `Apex Auto Spares`), service centres (`Precision Tune Station`, `City Motors Garage`), and pending registrations.
- `php artisan db:seed-firebase-providers-data`: Seeds `spare_parts`, `stock_history`, `price_history`, `shop_inquiries`, `services_catalog`, `supported_vehicles`, and `garage_inquiries`.
- `php artisan db:seed-firebase-categories-diagnosis --force`: Purges and seeds 9 standard part categories and 6 standard service categories.

### 7.2 Edge-Case Test Scenarios (`SystemAuditTest.php`)
- **Stock Threshold Transitions:** Verified creating a part with `stock_quantity: 12` (`in_stock`), updating to `3` (`low_stock`), and updating to `0` (`out_of_stock`), while confirming `stock_history` and `price_history` entries are recorded.
- **Unapproved / Suspended Provider Access:** Providers with `status !== 'approved'` are excluded from public discovery queries and flagged in Admin/Provider headers.
- **Invalid / Oversized Image Uploads:** Files exceeding 2MB or non-JPG/PNG MIME types are rejected by Firebase Storage rules.
- **Hidden Reviews:** Reviews set to `status: 'hidden'` in Admin (`/admin/reviews`) are excluded from `/api/shop/reviews` and `/api/garage/reviews`.
- **Geolocation Edge Cases:** Queries with missing coordinates or zero results gracefully return an empty list without throwing 500 errors.
