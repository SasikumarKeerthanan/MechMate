<?php

use App\Http\Controllers\Api\Admin\CategoryController;
use App\Http\Controllers\Api\Admin\DashboardController;
use App\Http\Controllers\Api\Admin\DiagnosisDataController;
use App\Http\Controllers\Api\Admin\MonitoringController;
use App\Http\Controllers\Api\Admin\ProviderController;
use App\Http\Controllers\Api\Admin\ReportController;
use App\Http\Controllers\Api\Admin\ReviewController;
use App\Http\Controllers\Api\Admin\UserController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ProviderOnboardingController;
use App\Http\Controllers\Api\ServiceCentre\ServiceCentreController;
use App\Http\Controllers\Api\ShopOwner\ShopOwnerController;
use App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProfileController;
use App\Http\Controllers\Api\VehicleOwner\VehicleOwnerSparePartController;
use App\Http\Controllers\Api\VehicleOwner\VehicleOwnerVehicleController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| MechMate API Routes
|--------------------------------------------------------------------------
|
| All routes are prefixed with /api (configured in bootstrap/app.php).
|
| Authentication strategy:
|   - Currently: mock token validation (no middleware).
|   - Next step : add ->middleware('auth:sanctum') to the admin group once
|                 Firebase token verification middleware is implemented.
|
*/

// ── Auth / Registration / Email Verification / Password Reset ─────────────────
Route::prefix('auth')->group(function () {
    Route::post('/login',                    [AuthController::class, 'login']);
    Route::post('/admin/login',              [AuthController::class, 'adminLogin']);
    Route::post('/register/vehicle-owner',   [AuthController::class, 'registerVehicleOwner']);
    Route::post('/register/provider',        [AuthController::class, 'registerProvider']);
    Route::get('/me',                        [AuthController::class, 'me'])->middleware('firebase.auth');
    Route::get('/email/status',              [AuthController::class, 'emailStatus'])->middleware('firebase.auth');
    Route::post('/email/sync-verification',  [AuthController::class, 'syncEmailVerification'])->middleware('firebase.auth');
    Route::post('/forgot-password',          [AuthController::class, 'forgotPassword']);
    Route::post('/verify-code',              [AuthController::class, 'verifyResetCode']);
    Route::post('/reset-password',           [AuthController::class, 'resetPassword']);
});

// ── Provider Onboarding & Verification Documents (authenticated, pre-approval) ─
Route::prefix('provider/onboarding')->middleware('firebase.auth')->group(function () {
    Route::get('/',                   [ProviderOnboardingController::class, 'show']);
    Route::post('/documents',         [ProviderOnboardingController::class, 'uploadDocument']);
    Route::get('/documents/{docId}',  [ProviderOnboardingController::class, 'downloadOwnDocument']);
    Route::post('/resubmit',          [ProviderOnboardingController::class, 'resubmit']);
});

// ── Admin routes ──────────────────────────────────────────────────────────────
Route::prefix('admin')->middleware(['firebase.auth', 'role:Administrator'])->group(function () {

    // Dashboard
    Route::get('/dashboard-stats', [DashboardController::class, 'stats']);

    // User management
    Route::get('/users',                  [UserController::class, 'index']);
    Route::get('/users/{id}',             [UserController::class, 'show']);
    Route::put('/users/{id}',             [UserController::class, 'update']);
    Route::put('/users/{id}/status',      [UserController::class, 'updateStatus']);
    Route::delete('/users/{id}',          [UserController::class, 'destroy']);
    Route::patch('/users/{id}/deactivate', [UserController::class, 'deactivate']);
    Route::patch('/users/{id}/activate',   [UserController::class, 'activate']);

    // Provider management
    Route::get('/providers',                           [ProviderController::class, 'index']);
    Route::get('/providers/pending',                   [ProviderController::class, 'pending']);
    Route::get('/providers/email-verification-status', [ProviderController::class, 'emailVerificationStatus']);
    Route::get('/providers/{id}',                      [ProviderController::class, 'show']);
    Route::post('/providers/{id}/approve',             [ProviderController::class, 'approve']);
    Route::post('/providers/{id}/reject',              [ProviderController::class, 'reject']);
    Route::post('/providers/{id}/request-info',        [ProviderController::class, 'requestInfo']);
    Route::get('/providers/{id}/documents/{docId}',    [ProviderController::class, 'downloadDocument']);
    Route::put('/providers/{id}/status',               [ProviderController::class, 'updateStatus']);

    // Categories (Spare Parts & Garage Services)
    Route::get('/categories',                  [CategoryController::class, 'index']);
    Route::get('/categories/parts',            [CategoryController::class, 'getParts']);
    Route::post('/categories/parts',           [CategoryController::class, 'storePart']);
    Route::put('/categories/parts/{id}',       [CategoryController::class, 'updatePart']);
    Route::delete('/categories/parts/{id}',    [CategoryController::class, 'destroyPart']);
    Route::get('/categories/services',         [CategoryController::class, 'getServices']);
    Route::post('/categories/services',        [CategoryController::class, 'storeService']);
    Route::put('/categories/services/{id}',    [CategoryController::class, 'updateService']);
    Route::delete('/categories/services/{id}', [CategoryController::class, 'destroyService']);

    // Diagnosis Reference Data & Search History
    Route::get('/diagnosis-data',         [DiagnosisDataController::class, 'index']);
    Route::post('/diagnosis-data',        [DiagnosisDataController::class, 'store']);
    Route::put('/diagnosis-data/{id}',    [DiagnosisDataController::class, 'update']);
    Route::delete('/diagnosis-data/{id}', [DiagnosisDataController::class, 'destroy']);
    Route::get('/diagnosis-history',      [DiagnosisDataController::class, 'history']);

    // Reports & System Analytics
    Route::get('/reports',         [ReportController::class, 'index']);
    Route::get('/reports/summary', [ReportController::class, 'summary']);
    Route::get('/reports/export',  [ReportController::class, 'export']);

    // Ratings & Reviews Moderation
    Route::get('/reviews',                 [ReviewController::class, 'index']);
    Route::put('/reviews/{id}/status',     [ReviewController::class, 'updateStatus']);
    Route::delete('/reviews/{id}',         [ReviewController::class, 'destroy']);
    Route::get('/reviews/flagged',         [ReviewController::class, 'flagged']);
    Route::patch('/reviews/{id}/approve',  [ReviewController::class, 'approve']);

    // API Usage & System Health Monitoring
    Route::get('/monitoring',          [MonitoringController::class, 'live']);
    Route::get('/monitoring/api-logs', [MonitoringController::class, 'apiLogs']);
    Route::get('/monitoring/alerts',   [MonitoringController::class, 'alerts']);
});

// ── Spare Part Shop Owner routes ──────────────────────────────────────────────
Route::prefix('shop')->middleware(['firebase.auth', 'role:Shop Owner,Administrator'])->group(function () {
    // Profile
    Route::get('/profile',  [ShopOwnerController::class, 'getProfile']);
    Route::put('/profile',  [ShopOwnerController::class, 'updateProfile']);

    // Spare parts catalog & inventory
    Route::get('/parts',              [ShopOwnerController::class, 'parts']);
    Route::post('/parts',             [ShopOwnerController::class, 'storePart']);
    Route::put('/parts/{id}',         [ShopOwnerController::class, 'updatePart']);
    Route::delete('/parts/{id}',      [ShopOwnerController::class, 'destroyPart']);
    Route::get('/parts/{id}/history', [ShopOwnerController::class, 'partHistory']);

    // Inquiries
    Route::get('/inquiries',             [ShopOwnerController::class, 'inquiries']);
    Route::post('/inquiries/{id}/reply', [ShopOwnerController::class, 'replyInquiry']);

    // Reviews & Ratings
    Route::get('/reviews', [ShopOwnerController::class, 'reviews']);

    // Analytics
    Route::get('/analytics', [ShopOwnerController::class, 'analytics']);
});

// ── Service Centre / Garage Owner routes ──────────────────────────────────────
Route::prefix('garage')->middleware(['firebase.auth', 'role:Service Centre Owner,Administrator'])->group(function () {
    // Profile
    Route::get('/profile', [ServiceCentreController::class, 'getProfile']);
    Route::put('/profile', [ServiceCentreController::class, 'updateProfile']);

    // Supported vehicle types
    Route::get('/vehicles', [ServiceCentreController::class, 'getVehicles']);
    Route::put('/vehicles', [ServiceCentreController::class, 'updateVehicles']);

    // Services catalog
    Route::get('/services',         [ServiceCentreController::class, 'services']);
    Route::post('/services',        [ServiceCentreController::class, 'storeService']);
    Route::put('/services/{id}',    [ServiceCentreController::class, 'updateService']);
    Route::delete('/services/{id}', [ServiceCentreController::class, 'destroyService']);

    // Inquiries
    Route::get('/inquiries',             [ServiceCentreController::class, 'inquiries']);
    Route::post('/inquiries/{id}/reply', [ServiceCentreController::class, 'replyInquiry']);

    // Reviews & Ratings
    Route::get('/reviews', [ServiceCentreController::class, 'reviews']);

    // Analytics
    Route::get('/analytics', [ServiceCentreController::class, 'analytics']);
});

// ── Vehicle Owner routes (Phase 06.2: Profile, Avatar & Preferences) ──────────
Route::prefix('vehicle-owner')->middleware(['firebase.auth', 'role:Vehicle Owner'])->group(function () {
    Route::get('/profile',           [VehicleOwnerProfileController::class, 'show']);
    Route::patch('/profile',         [VehicleOwnerProfileController::class, 'update']);
    Route::post('/profile/avatar',   [VehicleOwnerProfileController::class, 'uploadAvatar']);
    Route::get('/profile/avatar',    [VehicleOwnerProfileController::class, 'showAvatar']);
    Route::delete('/profile/avatar', [VehicleOwnerProfileController::class, 'destroyAvatar']);
    Route::get('/preferences',       [VehicleOwnerProfileController::class, 'getPreferences']);
    Route::patch('/preferences',     [VehicleOwnerProfileController::class, 'updatePreferences']);

    // Phase 06.3: Vehicle Management, Reference Data & Vehicle Images
    Route::get('/vehicle-reference-data',  [VehicleOwnerVehicleController::class, 'referenceData']);
    Route::get('/vehicles',                [VehicleOwnerVehicleController::class, 'index']);
    Route::post('/vehicles',               [VehicleOwnerVehicleController::class, 'store']);
    Route::get('/vehicles/{id}',           [VehicleOwnerVehicleController::class, 'show']);
    Route::patch('/vehicles/{id}',         [VehicleOwnerVehicleController::class, 'update']);
    Route::delete('/vehicles/{id}',        [VehicleOwnerVehicleController::class, 'destroy']);
    Route::patch('/vehicles/{id}/default', [VehicleOwnerVehicleController::class, 'setDefault']);
    Route::post('/vehicles/{id}/image',    [VehicleOwnerVehicleController::class, 'uploadImage']);
    Route::get('/vehicles/{id}/image',     [VehicleOwnerVehicleController::class, 'showImage']);
    Route::delete('/vehicles/{id}/image',  [VehicleOwnerVehicleController::class, 'destroyImage']);

    // Phase 06.4: Customer-Facing Spare Part Discovery, Compatibility & Price Comparison
    Route::get('/part-categories',        [VehicleOwnerSparePartController::class, 'categories']);
    Route::get('/spare-parts/filters',    [VehicleOwnerSparePartController::class, 'filterOptions']);
    Route::post('/spare-parts/compare',   [VehicleOwnerSparePartController::class, 'compare']);
    Route::get('/spare-parts',            [VehicleOwnerSparePartController::class, 'index']);
    Route::get('/spare-parts/{id}',       [VehicleOwnerSparePartController::class, 'show']);
    Route::get('/spare-part-shops/{id}',  [VehicleOwnerSparePartController::class, 'showShop']);

    // Phase 06.5: Provider Discovery & Service Catalogue
    Route::get('/service-categories',                 [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProviderController::class, 'categories']);
    Route::get('/providers/filters',                  [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProviderController::class, 'filterOptions']);
    Route::get('/providers',                          [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProviderController::class, 'index']);
    Route::get('/providers/{id}',                     [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProviderController::class, 'show']);
    Route::get('/providers/{id}/services',            [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProviderController::class, 'services']);
    Route::get('/providers/{id}/supported-vehicles',  [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProviderController::class, 'supportedVehicles']);
    Route::get('/providers/{id}/reviews',             [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerProviderController::class, 'reviews']);

    // Phase 06.6: Read-Only Diagnosis, Service Booking & Mechanic Request History
    Route::get('/diagnoses',                          [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerActivityController::class, 'diagnoses']);
    Route::get('/diagnoses/{id}',                     [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerActivityController::class, 'showDiagnosis']);
    Route::get('/service-bookings',                   [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerActivityController::class, 'serviceBookings']);
    Route::get('/service-bookings/{id}',              [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerActivityController::class, 'showServiceBooking']);
    Route::get('/mechanic-requests',                  [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerActivityController::class, 'mechanicRequests']);
    Route::get('/mechanic-requests/{id}',             [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerActivityController::class, 'showMechanicRequest']);

    // Phase 06.7: Reviews, Provider Inquiries & Support Tickets
    Route::get('/reviews',                            [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerReviewController::class, 'index']);
    Route::post('/reviews',                           [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerReviewController::class, 'store']);
    Route::get('/reviews/{id}',                       [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerReviewController::class, 'show']);
    Route::patch('/reviews/{id}',                     [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerReviewController::class, 'update']);
    Route::delete('/reviews/{id}',                    [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerReviewController::class, 'destroy']);

    Route::get('/inquiries',                          [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'inquiries']);
    Route::post('/inquiries',                         [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'storeInquiry']);
    Route::get('/inquiries/{id}',                     [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'showInquiry']);
    Route::post('/inquiries/{id}/replies',            [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'replyToInquiry']);
    Route::patch('/inquiries/{id}/close',             [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'closeInquiry']);

    Route::get('/support-tickets',                    [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'supportTickets']);
    Route::post('/support-tickets',                   [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'storeSupportTicket']);
    Route::get('/support-tickets/{id}',               [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'showSupportTicket']);
    Route::post('/support-tickets/{id}/replies',      [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'replyToSupportTicket']);
    Route::patch('/support-tickets/{id}/close',       [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerCommunicationController::class, 'closeSupportTicket']);

    // Phase 06.8: Dashboard Summary & Recent Activities (Read-Only)
    Route::get('/dashboard',                          [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerDashboardController::class, 'summary']);
    Route::get('/dashboard/recent-activities',        [\App\Http\Controllers\Api\VehicleOwner\VehicleOwnerDashboardController::class, 'recentActivities']);
});

// ── Mechanic routes (Phase 08.2: Profile, Professional Details & Avatar) ──────
Route::prefix('mechanic')->middleware(['firebase.auth', 'role:Mechanic'])->group(function () {
    Route::get('/profile',               [\App\Http\Controllers\Api\Mechanic\MechanicProfileController::class, 'show']);
    Route::patch('/profile',             [\App\Http\Controllers\Api\Mechanic\MechanicProfileController::class, 'update']);
    Route::get('/profile/professional',  [\App\Http\Controllers\Api\Mechanic\MechanicProfileController::class, 'showProfessional']);
    Route::patch('/profile/professional',[\App\Http\Controllers\Api\Mechanic\MechanicProfileController::class, 'updateProfessional']);
    Route::post('/profile/avatar',       [\App\Http\Controllers\Api\Mechanic\MechanicProfileController::class, 'uploadAvatar']);
    Route::get('/profile/avatar',        [\App\Http\Controllers\Api\Mechanic\MechanicProfileController::class, 'showAvatar']);
    Route::delete('/profile/avatar',     [\App\Http\Controllers\Api\Mechanic\MechanicProfileController::class, 'destroyAvatar']);

    // Phase 08.3: Skills, Supported Vehicles, Working Hours, Service Areas & Availability
    Route::get('/preferences',           [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'showPreferences']);
    Route::patch('/preferences',         [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'updatePreferences']);
    Route::get('/working-hours',         [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'showWorkingHours']);
    Route::patch('/working-hours',       [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'updateWorkingHours']);
    Route::get('/service-areas',         [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'showServiceAreas']);
    Route::patch('/service-areas',       [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'updateServiceAreas']);
    Route::get('/availability',          [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'showAvailability']);
    Route::patch('/availability',        [\App\Http\Controllers\Api\Mechanic\MechanicPreferencesController::class, 'updateAvailability']);

    // Phase 08.4: Assistance Requests & Active Jobs (Read-Only Retrieval)
    Route::get('/assistance-requests',      [\App\Http\Controllers\Api\Mechanic\MechanicActivityController::class, 'assistanceRequests']);
    Route::get('/assistance-requests/{id}', [\App\Http\Controllers\Api\Mechanic\MechanicActivityController::class, 'showAssistanceRequest']);
    Route::get('/active-jobs',              [\App\Http\Controllers\Api\Mechanic\MechanicActivityController::class, 'activeJobs']);
    Route::get('/active-jobs/{id}',         [\App\Http\Controllers\Api\Mechanic\MechanicActivityController::class, 'showActiveJob']);

    // Phase 08.5: Job History & Historical Repair Information (Read-Only Retrieval)
    Route::get('/job-history',              [\App\Http\Controllers\Api\Mechanic\MechanicActivityController::class, 'jobHistory']);
    Route::get('/job-history/{id}',         [\App\Http\Controllers\Api\Mechanic\MechanicActivityController::class, 'showJobHistory']);

    // Phase 08.6: Customer Reviews & Provider Replies
    Route::get('/reviews',                  [\App\Http\Controllers\Api\Mechanic\MechanicReviewController::class, 'index']);
    Route::get('/reviews/summary',          [\App\Http\Controllers\Api\Mechanic\MechanicReviewController::class, 'summary']);
    Route::get('/reviews/{id}',             [\App\Http\Controllers\Api\Mechanic\MechanicReviewController::class, 'show']);
    Route::post('/reviews/{id}/reply',      [\App\Http\Controllers\Api\Mechanic\MechanicReviewController::class, 'reply']);

    // Phase 08.7: Help & Support Tickets
    Route::get('/support-tickets',          [\App\Http\Controllers\Api\Mechanic\MechanicSupportController::class, 'index']);
    Route::get('/support-tickets/summary',  [\App\Http\Controllers\Api\Mechanic\MechanicSupportController::class, 'summary']);
    Route::get('/support-tickets/{id}',     [\App\Http\Controllers\Api\Mechanic\MechanicSupportController::class, 'show']);
    Route::post('/support-tickets',         [\App\Http\Controllers\Api\Mechanic\MechanicSupportController::class, 'store']);
    Route::post('/support-tickets/{id}/reply', [\App\Http\Controllers\Api\Mechanic\MechanicSupportController::class, 'reply']);
    Route::patch('/support-tickets/{id}/close', [\App\Http\Controllers\Api\Mechanic\MechanicSupportController::class, 'close']);

    // Phase 08.8: Dashboard Summary & Recent Activities (Read-Only)
    Route::get('/dashboard',                   [\App\Http\Controllers\Api\Mechanic\MechanicDashboardController::class, 'summary']);
    Route::get('/dashboard/recent-activities', [\App\Http\Controllers\Api\Mechanic\MechanicDashboardController::class, 'recentActivities']);
});
