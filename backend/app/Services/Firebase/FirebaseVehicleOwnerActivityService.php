<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerActivityServiceInterface;
use App\Support\VehicleOwnerAuth;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerActivityService implements VehicleOwnerActivityServiceInterface
{
    private const MAX_BATCH_SCAN = 150;

    private const INTERNAL_LOG_TYPES = [
        'monitoring',
        'api_log',
        'admin_log',
        'system_log',
        'ai_usage',
        'error_log',
    ];

    private const BOOKING_STATUS_LABELS = [
        'pending'            => 'Pending Confirmation',
        'confirmed'          => 'Confirmed',
        'in_progress'        => 'In Progress',
        'completed'          => 'Completed',
        'cancelled'          => 'Cancelled',
        'rejected'           => 'Rejected',
        'reschedule_pending' => 'Rescheduling Requested',
    ];

    private const REQUEST_STATUS_LABELS = [
        'pending'     => 'Pending',
        'accepted'    => 'Accepted',
        'en_route'    => 'Mechanic En Route',
        'arrived'     => 'Arrived',
        'in_progress' => 'In Progress',
        'completed'   => 'Completed',
        'cancelled'   => 'Cancelled',
        'rejected'    => 'Rejected',
    ];

    private const REQUEST_ACTIVE_STATUSES = ['pending', 'accepted', 'en_route', 'arrived', 'in_progress'];
    private const REQUEST_TERMINAL_STATUSES = ['completed', 'cancelled', 'rejected'];
    private const REQUEST_CANCELLABLE_STATUSES = ['pending', 'accepted', 'en_route'];

    private ?FirestoreClient $db = null;

    public function __construct(
        private readonly ?Firestore $firestore = null,
    ) {
        $this->initializeFirestore();
    }

    private function initializeFirestore(): void
    {
        try {
            $service = $this->firestore ?? app(Firestore::class);
            $this->db = $service->database();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerActivityService: Firestore initialization failed.', [
                'error' => $e->getMessage(),
            ]);
            $this->db = null;
        }
    }

    private function ensureDb(): FirestoreClient
    {
        if (!$this->db) {
            throw new HttpException(503, 'Database service is temporarily unavailable.');
        }

        return $this->db;
    }

    public static function normalizeBookingStatus(?string $raw): string
    {
        $key = strtolower(str_replace([' ', '-'], '_', trim((string) $raw)));
        return match ($key) {
            'pending', 'requested'                     => 'pending',
            'confirmed', 'approved', 'accepted'        => 'confirmed',
            'in_progress', 'ongoing', 'servicing'      => 'in_progress',
            'completed', 'done', 'finished'            => 'completed',
            'cancelled', 'canceled'                    => 'cancelled',
            'rejected', 'declined'                     => 'rejected',
            'reschedule_pending', 'rescheduling_requested' => 'reschedule_pending',
            default                                    => 'unknown',
        };
    }

    public static function normalizeMechanicRequestStatus(?string $raw): string
    {
        $key = strtolower(str_replace([' ', '-'], '_', trim((string) $raw)));
        return match ($key) {
            'pending', 'submitted'                              => 'pending',
            'accepted', 'mechanic_assigned', 'assigned'         => 'accepted',
            'en_route', 'mechanic_en_route', 'on_the_way'       => 'en_route',
            'arrived'                                           => 'arrived',
            'in_progress', 'ongoing'                            => 'in_progress',
            'completed', 'done', 'resolved'                     => 'completed',
            'cancelled', 'canceled'                             => 'cancelled',
            'rejected', 'declined'                              => 'rejected',
            default                                             => 'unknown',
        };
    }

    private function normalizeProcessingStatus(?string $raw): string
    {
        $key = strtolower(str_replace([' ', '-'], '_', trim((string) $raw)));
        return match ($key) {
            'completed', 'success', 'succeeded' => 'completed',
            'failed', 'error'                   => 'failed',
            'incomplete', 'partial'             => 'incomplete',
            'pending', 'processing', 'queued'   => 'pending',
            default                             => 'incomplete',
        };
    }

    private function queryOwnerCollection(FirestoreClient $db, string $collection, array $ownerContext): array
    {
        $uid = $ownerContext['firebase_uid'];

        try {
            $docs = $db->collection($collection)
                ->where('owner_uid', '=', $uid)
                ->limit(self::MAX_BATCH_SCAN)
                ->documents();
        } catch (Throwable $e) {
            Log::error("FirebaseVehicleOwnerActivityService: Failed to query {$collection}.", [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load activity history.');
        }

        $records = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $data = $doc->data() ?? [];
            VehicleOwnerAuth::assertOwnership($data, $ownerContext);
            $data['id'] = (string) ($data['id'] ?? $doc->id());
            $records[] = $data;
        }

        return $records;
    }

    private function getOwnerDocument(FirestoreClient $db, string $collection, array $ownerContext, string $id): array
    {
        try {
            $snap = $db->collection($collection)->document($id)->snapshot();
        } catch (Throwable $e) {
            Log::error("FirebaseVehicleOwnerActivityService: Failed to read {$collection}/{$id}.", [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load record details.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Record not found.');
        }

        $data = $snap->data() ?? [];
        VehicleOwnerAuth::assertOwnership($data, $ownerContext);
        $data['id'] = (string) ($data['id'] ?? $snap->id());

        return $data;
    }

    private function isEligibleCustomerDiagnosis(array $data): bool
    {
        $recordType = strtolower(trim((string) ($data['record_type'] ?? '')));
        if ($recordType !== '' && in_array($recordType, self::INTERNAL_LOG_TYPES, true)) {
            return false;
        }
        if ($recordType !== '' && $recordType !== 'customer_diagnosis') {
            return false;
        }
        // Admin-only seeded logs lack owner_uid/owner_id and cannot pass ownership,
        // but we also guard explicitly against internal monitoring payloads.
        if (empty($data['owner_uid'])) {
            return false;
        }

        return true;
    }

    private function formatVehicleSnapshot(array $data): ?array
    {
        $snap = is_array($data['vehicle_snapshot'] ?? null) ? $data['vehicle_snapshot'] : null;
        if (!$snap) {
            return null;
        }

        return [
            'vehicle_type'        => $snap['vehicle_type'] ?? null,
            'brand'               => $snap['brand'] ?? null,
            'model'               => $snap['model'] ?? null,
            'year'                => isset($snap['year']) && is_numeric($snap['year']) ? (int) $snap['year'] : null,
            'fuel_type'           => $snap['fuel_type'] ?? null,
            'transmission_type'   => $snap['transmission_type'] ?? null,
            'nickname'            => $snap['nickname'] ?? null,
            'registration_number' => $snap['registration_number'] ?? null,
        ];
    }

    private function formatDiagnosis(array $data): array
    {
        $processingStatus = $this->normalizeProcessingStatus($data['processing_status'] ?? $data['status'] ?? null);
        $hasValidResult = $processingStatus === 'completed';

        return [
            'id'                   => (string) $data['id'],
            'vehicle_id'           => isset($data['vehicle_id']) && $data['vehicle_id'] !== '' ? (string) $data['vehicle_id'] : null,
            'vehicle_context_type' => ($data['vehicle_context_type'] ?? (!empty($data['vehicle_id']) ? 'registered' : 'manual')),
            'vehicle_snapshot'     => $this->formatVehicleSnapshot($data),
            'symptom_description'  => (string) ($data['symptom_description'] ?? $data['query'] ?? ''),
            'additional_symptoms'  => $data['additional_symptoms'] ?? null,
            'input_type'           => (string) ($data['input_type'] ?? 'text'),
            'diagnosis_summary'    => $hasValidResult ? ($data['diagnosis_summary'] ?? null) : null,
            'possible_causes'      => $hasValidResult && is_array($data['possible_causes'] ?? null) ? array_values($data['possible_causes']) : [],
            'severity'             => $data['severity'] ?? null,
            'recommended_actions'  => $hasValidResult && is_array($data['recommended_actions'] ?? null) ? array_values($data['recommended_actions']) : [],
            'recommended_parts'    => $hasValidResult && is_array($data['recommended_parts'] ?? null) ? array_values($data['recommended_parts']) : [],
            'recommended_services' => $hasValidResult && is_array($data['recommended_services'] ?? null) ? array_values($data['recommended_services']) : [],
            'processing_status'    => $processingStatus,
            'created_at'           => $data['created_at'] ?? null,
            'updated_at'           => $data['updated_at'] ?? null,
        ];
    }

    private function findExistingReviewId(FirestoreClient $db, array $ownerContext, string $activityType, string $activityId): ?string
    {
        try {
            $docs = $db->collection('reviews')
                ->where('owner_uid', '=', $ownerContext['firebase_uid'])
                ->where('activity_type', '=', $activityType)
                ->where('activity_id', '=', $activityId)
                ->limit(1)
                ->documents();

            foreach ($docs as $doc) {
                if ($doc->exists()) {
                    $rdata = $doc->data() ?? [];
                    VehicleOwnerAuth::assertOwnership($rdata, $ownerContext);
                    return (string) ($rdata['id'] ?? $doc->id());
                }
            }
        } catch (Throwable $e) {
            Log::warning('FirebaseVehicleOwnerActivityService: Review eligibility lookup failed.', [
                'activity_type' => $activityType,
                'activity_id'   => $activityId,
                'error'         => $e->getMessage(),
            ]);
        }

        return null;
    }

    private function formatBooking(array $data, ?string $existingReviewId = null): array
    {
        $status = self::normalizeBookingStatus($data['status'] ?? null);
        $label = self::BOOKING_STATUS_LABELS[$status] ?? 'Unknown';
        $id = (string) $data['id'];
        $providerId = isset($data['provider_id']) ? (string) $data['provider_id'] : (isset($data['service_centre_id']) ? (string) $data['service_centre_id'] : null);

        $providerSnap = is_array($data['provider_snapshot'] ?? null) ? $data['provider_snapshot'] : null;
        $serviceSnap = is_array($data['service_snapshot'] ?? null) ? $data['service_snapshot'] : null;

        return [
            'id'                  => $id,
            'reference_no'        => (string) ($data['reference_no'] ?? $id),
            'vehicle_id'          => isset($data['vehicle_id']) && $data['vehicle_id'] !== '' ? (string) $data['vehicle_id'] : null,
            'vehicle_snapshot'    => $this->formatVehicleSnapshot($data),
            'provider_id'         => $providerId,
            'service_centre_id'   => isset($data['service_centre_id']) ? (string) $data['service_centre_id'] : $providerId,
            'provider_snapshot'   => $providerSnap ? [
                'id'            => $providerSnap['id'] ?? $providerId,
                'business_name' => $providerSnap['business_name'] ?? null,
                'city'          => $providerSnap['city'] ?? null,
                'district'      => $providerSnap['district'] ?? null,
            ] : null,
            'service_id'          => isset($data['service_id']) ? (string) $data['service_id'] : null,
            'service_snapshot'    => $serviceSnap ? [
                'id'              => $serviceSnap['id'] ?? ($data['service_id'] ?? null),
                'name'            => $serviceSnap['name'] ?? null,
                'category'        => $serviceSnap['category'] ?? null,
                'estimated_price' => isset($serviceSnap['estimated_price']) && is_numeric($serviceSnap['estimated_price'])
                    ? (float) $serviceSnap['estimated_price']
                    : null,
            ] : null,
            'preferred_date'      => $data['preferred_date'] ?? null,
            'preferred_time'      => $data['preferred_time'] ?? null,
            'confirmed_date'      => $data['confirmed_date'] ?? null,
            'confirmed_time'      => $data['confirmed_time'] ?? null,
            'contact_phone'       => $data['contact_phone'] ?? null,
            'description'         => $data['description'] ?? null,
            'notes'               => $data['notes'] ?? null,
            'estimated_price'     => isset($data['estimated_price']) && is_numeric($data['estimated_price']) ? (float) $data['estimated_price'] : null,
            'final_price'         => isset($data['final_price']) && is_numeric($data['final_price']) ? (float) $data['final_price'] : null,
            'currency'            => (string) ($data['currency'] ?? 'LKR'),
            'status'              => $status,
            'status_label'        => $label,
            'is_terminal'         => in_array($status, ['completed', 'cancelled', 'rejected'], true),
            'status_history'      => is_array($data['status_history'] ?? null) ? array_values($data['status_history']) : [],
            'cancellation_reason' => $data['cancellation_reason'] ?? null,
            'created_at'          => $data['created_at'] ?? null,
            'updated_at'          => $data['updated_at'] ?? null,
            'completed_at'        => $data['completed_at'] ?? null,
            'cancelled_at'        => $data['cancelled_at'] ?? null,
            'review_eligibility'  => [
                'activity_type'      => 'service_booking',
                'activity_id'        => $id,
                'provider_id'        => $providerId,
                'eligible'           => $status === 'completed' && $existingReviewId === null,
                'already_reviewed'   => $existingReviewId !== null,
                'existing_review_id' => $existingReviewId,
            ],
        ];
    }

    private function formatMechanicRequest(array $data, ?string $existingReviewId = null): array
    {
        $status = self::normalizeMechanicRequestStatus($data['status'] ?? null);
        $label = self::REQUEST_STATUS_LABELS[$status] ?? 'Unknown';
        $id = (string) $data['id'];
        $mechanicId = isset($data['mechanic_id']) && $data['mechanic_id'] !== '' ? (string) $data['mechanic_id'] : null;

        $mechSnap = is_array($data['mechanic_snapshot'] ?? null) ? $data['mechanic_snapshot'] : null;
        $location = is_array($data['location'] ?? null) ? [
            'city'     => $data['location']['city'] ?? null,
            'district' => $data['location']['district'] ?? null,
            'address'  => $data['location']['address'] ?? null,
            'landmark' => $data['location']['landmark'] ?? null,
        ] : null;

        return [
            'id'                    => $id,
            'reference_no'          => (string) ($data['reference_no'] ?? $id),
            'vehicle_id'            => isset($data['vehicle_id']) && $data['vehicle_id'] !== '' ? (string) $data['vehicle_id'] : null,
            'vehicle_snapshot'      => $this->formatVehicleSnapshot($data),
            'mechanic_id'           => $mechanicId,
            'mechanic_snapshot'     => $mechSnap ? [
                'id'            => $mechSnap['id'] ?? $mechanicId,
                'name'          => $mechSnap['name'] ?? ($mechSnap['business_name'] ?? null),
                'business_name' => $mechSnap['business_name'] ?? null,
                'service_area'  => $mechSnap['service_area'] ?? null,
            ] : null,
            'breakdown_category'    => $data['breakdown_category'] ?? null,
            'breakdown_description' => $data['breakdown_description'] ?? null,
            'urgency'               => $data['urgency'] ?? null,
            'vehicle_condition'     => $data['vehicle_condition'] ?? null,
            'location'              => $location,
            'contact_phone'         => $data['contact_phone'] ?? null,
            'status'                => $status,
            'status_label'          => $label,
            'is_active'             => in_array($status, self::REQUEST_ACTIVE_STATUSES, true),
            'is_terminal'           => in_array($status, self::REQUEST_TERMINAL_STATUSES, true),
            'is_cancellable'        => in_array($status, self::REQUEST_CANCELLABLE_STATUSES, true),
            'status_history'        => is_array($data['status_history'] ?? null) ? array_values($data['status_history']) : [],
            'estimated_price'       => isset($data['estimated_price']) && is_numeric($data['estimated_price']) ? (float) $data['estimated_price'] : null,
            'final_price'           => isset($data['final_price']) && is_numeric($data['final_price']) ? (float) $data['final_price'] : null,
            'currency'              => (string) ($data['currency'] ?? 'LKR'),
            'cancellation_reason'   => $data['cancellation_reason'] ?? null,
            'created_at'            => $data['created_at'] ?? null,
            'updated_at'            => $data['updated_at'] ?? null,
            'accepted_at'           => $data['accepted_at'] ?? null,
            'arrived_at'            => $data['arrived_at'] ?? null,
            'completed_at'          => $data['completed_at'] ?? null,
            'cancelled_at'          => $data['cancelled_at'] ?? null,
            'review_eligibility'    => [
                'activity_type'      => 'mechanic_request',
                'activity_id'        => $id,
                'provider_id'        => $mechanicId,
                'eligible'           => $status === 'completed' && $existingReviewId === null && $mechanicId !== null,
                'already_reviewed'   => $existingReviewId !== null,
                'existing_review_id' => $existingReviewId,
            ],
        ];
    }

    private function matchesDateRange(?string $timestamp, ?string $fromDate, ?string $toDate): bool
    {
        if ($fromDate === null && $toDate === null) {
            return true;
        }
        if ($timestamp === null || trim($timestamp) === '') {
            return false;
        }

        $parsed = strtotime($timestamp);
        if ($parsed === false) {
            return false;
        }

        if ($fromDate !== null && $fromDate !== '') {
            $fromTs = strtotime($fromDate . ' 00:00:00 UTC');
            if ($fromTs !== false && $parsed < $fromTs) {
                return false;
            }
        }
        if ($toDate !== null && $toDate !== '') {
            $toTs = strtotime($toDate . ' 23:59:59 UTC');
            if ($toTs !== false && $parsed > $toTs) {
                return false;
            }
        }

        return true;
    }

    private function paginateRecords(array $items, array $ownerContext, string $kind, array $filters): array
    {
        $limit = max(1, min(50, (int) ($filters['limit'] ?? 20)));
        $sort = (string) ($filters['sort'] ?? 'newest');

        usort($items, static function (array $a, array $b) use ($sort): int {
            $ta = $a['created_at'] ?? '';
            $tb = $b['created_at'] ?? '';
            if ($sort === 'oldest') {
                return ($ta <=> $tb) ?: strcmp($a['id'], $b['id']);
            }
            if ($sort === 'severity_desc') {
                $rank = ['critical' => 4, 'high' => 3, 'medium' => 2, 'low' => 1];
                $ra = $rank[strtolower((string) ($a['severity'] ?? ''))] ?? 0;
                $rb = $rank[strtolower((string) ($b['severity'] ?? ''))] ?? 0;
                if ($ra !== $rb) {
                    return $rb <=> $ra;
                }
            }

            return ($tb <=> $ta) ?: strcmp($b['id'], $a['id']);
        });

        $scopeHash = hash('sha256', json_encode([
            'uid'     => $ownerContext['firebase_uid'],
            'kind'    => $kind,
            'sort'    => $sort,
            'filters' => array_diff_key($filters, ['cursor' => true, 'limit' => true]),
        ]));

        $offset = 0;
        if (!empty($filters['cursor'])) {
            $decoded = json_decode(base64_decode((string) $filters['cursor'], true) ?: '', true);
            if (!is_array($decoded) || ($decoded['scope'] ?? '') !== $scopeHash || !isset($decoded['offset']) || !is_int($decoded['offset']) || $decoded['offset'] < 0) {
                throw new HttpException(422, 'Invalid pagination cursor.');
            }
            $offset = $decoded['offset'];
        }

        $slice = array_slice($items, $offset, $limit);
        $nextOffset = $offset + count($slice);
        $nextCursor = $nextOffset < count($items)
            ? base64_encode(json_encode(['scope' => $scopeHash, 'offset' => $nextOffset]))
            : null;

        return [
            'items'                => $slice,
            'next_cursor'          => $nextCursor,
            'search_coverage_note' => 'Bounded owner-scoped retrieval (up to ' . self::MAX_BATCH_SCAN . ' recent records).',
        ];
    }

    public function listDiagnoses(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $rawDocs = $this->queryOwnerCollection($db, 'diagnosis_logs', $ownerContext);

        $term = strtolower(trim((string) ($filters['q'] ?? '')));
        $vehicleId = trim((string) ($filters['vehicle_id'] ?? ''));
        $severity = strtolower(trim((string) ($filters['severity'] ?? 'all')));
        $procStatus = strtolower(trim((string) ($filters['processing_status'] ?? 'all')));
        $fromDate = $filters['from_date'] ?? null;
        $toDate = $filters['to_date'] ?? null;

        $items = [];
        foreach ($rawDocs as $raw) {
            if (!$this->isEligibleCustomerDiagnosis($raw)) {
                continue;
            }
            $formatted = $this->formatDiagnosis($raw);

            if ($vehicleId !== '' && $vehicleId !== 'all' && ($formatted['vehicle_id'] ?? '') !== $vehicleId) {
                continue;
            }
            if ($severity !== '' && $severity !== 'all' && strtolower((string) ($formatted['severity'] ?? '')) !== $severity) {
                continue;
            }
            if ($procStatus !== '' && $procStatus !== 'all' && $formatted['processing_status'] !== $procStatus) {
                continue;
            }
            if (!$this->matchesDateRange($formatted['created_at'], $fromDate, $toDate)) {
                continue;
            }
            if ($term !== '') {
                $haystack = strtolower(implode(' ', array_filter([
                    $formatted['symptom_description'],
                    $formatted['diagnosis_summary'],
                    $formatted['vehicle_snapshot']['brand'] ?? '',
                    $formatted['vehicle_snapshot']['model'] ?? '',
                ])));
                if (!str_contains($haystack, $term)) {
                    continue;
                }
            }

            $items[] = $formatted;
        }

        return $this->paginateRecords($items, $ownerContext, 'diagnoses', $filters);
    }

    public function getDiagnosis(array $ownerContext, string $diagnosisId): array
    {
        $db = $this->ensureDb();
        $raw = $this->getOwnerDocument($db, 'diagnosis_logs', $ownerContext, $diagnosisId);

        if (!$this->isEligibleCustomerDiagnosis($raw)) {
            throw new HttpException(404, 'Diagnosis record not found.');
        }

        return $this->formatDiagnosis($raw);
    }

    public function listServiceBookings(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $rawDocs = $this->queryOwnerCollection($db, 'service_bookings', $ownerContext);

        $term = strtolower(trim((string) ($filters['q'] ?? '')));
        $statusFilter = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $groupFilter = strtolower(trim((string) ($filters['group'] ?? 'all')));
        $vehicleId = trim((string) ($filters['vehicle_id'] ?? ''));
        $fromDate = $filters['from_date'] ?? null;
        $toDate = $filters['to_date'] ?? null;

        $items = [];
        foreach ($rawDocs as $raw) {
            $existingReviewId = $this->findExistingReviewId($db, $ownerContext, 'service_booking', (string) $raw['id']);
            $formatted = $this->formatBooking($raw, $existingReviewId);

            if ($statusFilter !== '' && $statusFilter !== 'all' && $formatted['status'] !== $statusFilter) {
                continue;
            }
            if ($groupFilter !== '' && $groupFilter !== 'all') {
                $matchesGroup = match ($groupFilter) {
                    'upcoming'  => in_array($formatted['status'], ['pending', 'confirmed', 'reschedule_pending'], true),
                    'active'    => in_array($formatted['status'], ['confirmed', 'in_progress'], true),
                    'completed' => $formatted['status'] === 'completed',
                    'cancelled' => $formatted['status'] === 'cancelled',
                    'rejected'  => $formatted['status'] === 'rejected',
                    default     => true,
                };
                if (!$matchesGroup) {
                    continue;
                }
            }
            if ($vehicleId !== '' && $vehicleId !== 'all' && ($formatted['vehicle_id'] ?? '') !== $vehicleId) {
                continue;
            }
            if (!$this->matchesDateRange($formatted['created_at'], $fromDate, $toDate)) {
                continue;
            }
            if ($term !== '') {
                $haystack = strtolower(implode(' ', array_filter([
                    $formatted['reference_no'],
                    $formatted['provider_snapshot']['business_name'] ?? '',
                    $formatted['service_snapshot']['name'] ?? '',
                ])));
                if (!str_contains($haystack, $term)) {
                    continue;
                }
            }

            $items[] = $formatted;
        }

        return $this->paginateRecords($items, $ownerContext, 'service_bookings', $filters);
    }

    public function getServiceBooking(array $ownerContext, string $bookingId): array
    {
        $db = $this->ensureDb();
        $raw = $this->getOwnerDocument($db, 'service_bookings', $ownerContext, $bookingId);
        $existingReviewId = $this->findExistingReviewId($db, $ownerContext, 'service_booking', (string) $raw['id']);

        return $this->formatBooking($raw, $existingReviewId);
    }

    public function listMechanicRequests(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $rawDocs = $this->queryOwnerCollection($db, 'mechanic_requests', $ownerContext);

        $term = strtolower(trim((string) ($filters['q'] ?? '')));
        $statusFilter = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $groupFilter = strtolower(trim((string) ($filters['group'] ?? 'all')));
        $vehicleId = trim((string) ($filters['vehicle_id'] ?? ''));
        $fromDate = $filters['from_date'] ?? null;
        $toDate = $filters['to_date'] ?? null;

        $items = [];
        foreach ($rawDocs as $raw) {
            $existingReviewId = $this->findExistingReviewId($db, $ownerContext, 'mechanic_request', (string) $raw['id']);
            $formatted = $this->formatMechanicRequest($raw, $existingReviewId);

            if ($statusFilter !== '' && $statusFilter !== 'all' && $formatted['status'] !== $statusFilter) {
                continue;
            }
            if ($groupFilter !== '' && $groupFilter !== 'all') {
                $matchesGroup = match ($groupFilter) {
                    'active'    => $formatted['is_active'] === true,
                    'completed' => $formatted['status'] === 'completed',
                    'cancelled' => $formatted['status'] === 'cancelled',
                    'rejected'  => $formatted['status'] === 'rejected',
                    default     => true,
                };
                if (!$matchesGroup) {
                    continue;
                }
            }
            if ($vehicleId !== '' && $vehicleId !== 'all' && ($formatted['vehicle_id'] ?? '') !== $vehicleId) {
                continue;
            }
            if (!$this->matchesDateRange($formatted['created_at'], $fromDate, $toDate)) {
                continue;
            }
            if ($term !== '') {
                $haystack = strtolower(implode(' ', array_filter([
                    $formatted['reference_no'],
                    $formatted['mechanic_snapshot']['name'] ?? '',
                    $formatted['mechanic_snapshot']['business_name'] ?? '',
                    $formatted['breakdown_category'] ?? '',
                ])));
                if (!str_contains($haystack, $term)) {
                    continue;
                }
            }

            $items[] = $formatted;
        }

        return $this->paginateRecords($items, $ownerContext, 'mechanic_requests', $filters);
    }

    public function getMechanicRequest(array $ownerContext, string $requestId): array
    {
        $db = $this->ensureDb();
        $raw = $this->getOwnerDocument($db, 'mechanic_requests', $ownerContext, $requestId);
        $existingReviewId = $this->findExistingReviewId($db, $ownerContext, 'mechanic_request', (string) $raw['id']);

        return $this->formatMechanicRequest($raw, $existingReviewId);
    }
}
