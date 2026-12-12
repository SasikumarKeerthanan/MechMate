<?php

namespace App\Services\Firebase;

use App\Services\Contracts\MechanicActivityServiceInterface;
use App\Support\MechanicAuth;
use App\Support\MechanicRequestHelper;
use App\Support\ProviderEligibility;
use DateTimeImmutable;
use DateTimeZone;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseMechanicActivityService implements MechanicActivityServiceInterface
{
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
            Log::error('FirebaseMechanicActivityService: Firestore initialization failed.', [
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

    /**
     * Pending assistance request discovery & dispatch matching are assigned to Phase 17.
     * Fails closed without exposing unrestricted customer emergency requests.
     */
    public function getAssistanceRequests(array $mechanicContext, array $filters = []): array
    {
        return [
            'requests'            => [],
            'visibility_available'=> false,
            'visibility_reason'   => 'Pending assistance request discovery and dispatch matching are scheduled for Phase 17.',
            'total_available'     => false,
            'has_more'            => false,
            'next_cursor'         => null,
        ];
    }

    public function getAssistanceRequest(array $mechanicContext, string $id): array
    {
        $db = $this->ensureDb();
        $resolved = $this->resolveCanonicalRequest($db, $id);
        $status = MechanicRequestHelper::normalizeStatus($resolved['status'] ?? null);

        // Pending offers are not visible until Phase 17 dispatch matching exists
        if ($status === 'pending') {
            throw new HttpException(404, 'Assistance request not found.');
        }

        // Only assigned active jobs may be viewed here; hide unauthorized existence as 404
        try {
            MechanicAuth::assertAssignedRequest($resolved, $mechanicContext);
        } catch (HttpException) {
            throw new HttpException(404, 'Assistance request not found.');
        }

        if (!in_array($status, MechanicRequestHelper::ACTIVE_STATUSES, true)) {
            throw new HttpException(404, 'Assistance request is no longer active.');
        }

        return $this->formatAssignedJob($resolved);
    }

    public function getActiveJobs(array $mechanicContext, array $filters = []): array
    {
        $db = $this->ensureDb();
        $fetched = MechanicRequestHelper::fetchMechanicAssignedCandidates($db, $mechanicContext);

        if ($fetched['query_failed']) {
            throw new HttpException(503, $fetched['error_reason'] ?? 'Unable to retrieve active jobs.');
        }

        $authorizedActive = [];
        foreach ($fetched['records'] as $record) {
            $status = MechanicRequestHelper::normalizeStatus($record['status'] ?? null);
            if (!in_array($status, MechanicRequestHelper::ACTIVE_STATUSES, true)) {
                continue;
            }
            $assignment = MechanicRequestHelper::hasConsistentAssignment($record, $mechanicContext);
            if (!$assignment['valid']) {
                continue;
            }
            $authorizedActive[] = $this->formatAssignedJob($record);
        }

        $totalActiveCount = count($authorizedActive);
        $hasMultipleActive = $totalActiveCount > 1;

        $filtered = $this->applyFilters($authorizedActive, $filters);
        $sorted = $this->applySort($filtered, (string) ($filters['sort'] ?? 'newest'));

        $limit = max(1, min(50, (int) ($filters['limit'] ?? 20)));
        $cursor = isset($filters['cursor']) && trim((string) $filters['cursor']) !== ''
            ? trim((string) $filters['cursor'])
            : null;

        $startIdx = 0;
        if ($cursor !== null) {
            $foundCursor = false;
            foreach ($sorted as $idx => $item) {
                if ($item['id'] === $cursor) {
                    $startIdx = $idx + 1;
                    $foundCursor = true;
                    break;
                }
            }
            if (!$foundCursor) {
                throw new HttpException(422, 'Invalid pagination cursor.');
            }
        }

        $page = array_slice($sorted, $startIdx, $limit);
        $hasMore = ($startIdx + count($page)) < count($sorted);
        $nextCursor = $hasMore && count($page) > 0 ? $page[count($page) - 1]['id'] : null;
        $isTruncated = (bool) $fetched['is_truncated'];

        return [
            'active_jobs'             => array_values($page),
            'active_jobs_count'       => $isTruncated ? null : $totalActiveCount,
            'total_available'         => !$isTruncated,
            'has_multiple_active_jobs'=> $hasMultipleActive,
            'is_truncated'            => $isTruncated,
            'has_more'                => $hasMore,
            'next_cursor'             => $nextCursor,
        ];
    }

    public function getActiveJob(array $mechanicContext, string $id): array
    {
        $db = $this->ensureDb();
        $resolved = $this->resolveCanonicalRequest($db, $id);
        $status = MechanicRequestHelper::normalizeStatus($resolved['status'] ?? null);

        try {
            MechanicAuth::assertAssignedRequest($resolved, $mechanicContext);
        } catch (HttpException) {
            throw new HttpException(404, 'Active job not found.');
        }

        if (!in_array($status, MechanicRequestHelper::ACTIVE_STATUSES, true)) {
            throw new HttpException(404, 'Active job not found.');
        }

        return $this->formatAssignedJob($resolved);
    }

    public function getJobHistory(array $mechanicContext, array $filters = []): array
    {
        $db = $this->ensureDb();
        $fetched = MechanicRequestHelper::fetchMechanicAssignedCandidates($db, $mechanicContext);

        if ($fetched['query_failed']) {
            throw new HttpException(503, $fetched['error_reason'] ?? 'Unable to retrieve job history.');
        }

        $authorizedTerminal = [];
        $completedCount = 0;
        $cancelledCount = 0;

        foreach ($fetched['records'] as $record) {
            $status = MechanicRequestHelper::normalizeStatus($record['status'] ?? null);
            if (!in_array($status, MechanicRequestHelper::HISTORY_STATUSES, true)) {
                continue;
            }
            $assignment = MechanicRequestHelper::hasConsistentAssignment($record, $mechanicContext);
            if (!$assignment['valid']) {
                continue;
            }

            if ($status === 'completed') {
                $completedCount++;
            } elseif ($status === 'cancelled') {
                $cancelledCount++;
            }

            $authorizedTerminal[] = $this->formatHistoricalSummary($record);
        }

        $filtered = $this->applyHistoryFilters($authorizedTerminal, $filters);
        $sorted = $this->applyHistorySort($filtered, (string) ($filters['sort'] ?? 'newest'));

        $limit = max(1, min(50, (int) ($filters['limit'] ?? 20)));
        $cursor = isset($filters['cursor']) && trim((string) $filters['cursor']) !== ''
            ? trim((string) $filters['cursor'])
            : null;

        $startIdx = 0;
        if ($cursor !== null) {
            $foundCursor = false;
            foreach ($sorted as $idx => $item) {
                if ($item['id'] === $cursor) {
                    $startIdx = $idx + 1;
                    $foundCursor = true;
                    break;
                }
            }
            if (!$foundCursor) {
                throw new HttpException(422, 'Invalid pagination cursor.');
            }
        }

        $page = array_slice($sorted, $startIdx, $limit);
        $hasMore = ($startIdx + count($page)) < count($sorted);
        $nextCursor = $hasMore && count($page) > 0 ? $page[count($page) - 1]['id'] : null;
        $isTruncated = (bool) $fetched['is_truncated'];

        return [
            'jobs'            => array_values($page),
            'total'           => $isTruncated ? null : count($filtered),
            'total_available' => !$isTruncated,
            'is_truncated'    => $isTruncated,
            'has_more'        => $hasMore,
            'next_cursor'     => $nextCursor,
            'summary'         => [
                'completed_jobs_count' => $isTruncated ? null : $completedCount,
                'cancelled_jobs_count' => $isTruncated ? null : $cancelledCount,
                'total_available'      => !$isTruncated,
                'is_truncated'         => $isTruncated,
            ],
        ];
    }

    public function getJobHistoryDetails(array $mechanicContext, string $id): array
    {
        $db = $this->ensureDb();
        $resolved = $this->resolveCanonicalRequest($db, $id);
        $status = MechanicRequestHelper::normalizeStatus($resolved['status'] ?? null);

        try {
            MechanicAuth::assertAssignedRequest($resolved, $mechanicContext);
        } catch (HttpException) {
            throw new HttpException(404, 'Historical job record not found.');
        }

        if (!in_array($status, MechanicRequestHelper::HISTORY_STATUSES, true)) {
            throw new HttpException(404, 'Historical job record not found.');
        }

        return $this->formatHistoricalDetails($resolved);
    }

    private function resolveCanonicalRequest(FirestoreClient $db, string $id): array
    {
        $cleanId = trim($id);
        if ($cleanId === '' || str_contains($cleanId, '/')) {
            throw new HttpException(404, 'Request record not found.');
        }

        try {
            $directSnap = $db->collection('mechanic_requests')->document($cleanId)->snapshot();
            if ($directSnap->exists()) {
                $data = $directSnap->data() ?? [];
                $data['doc_id'] = $directSnap->id();
                if (!isset($data['id']) || trim((string) $data['id']) === '') {
                    $data['id'] = $directSnap->id();
                }

                return $data;
            }

            // Bounded legacy fallback on request_id / id, rejecting cross-field collisions with 409
            $matches = [];
            foreach (['request_id', 'id'] as $field) {
                $docs = $db->collection('mechanic_requests')->where($field, '=', $cleanId)->limit(2)->documents();
                foreach ($docs as $snap) {
                    if ($snap->exists()) {
                        $d = $snap->data() ?? [];
                        $d['doc_id'] = $snap->id();
                        $matches[$snap->id()] = $d;
                    }
                }
            }

            if (count($matches) === 0) {
                throw new HttpException(404, 'Request record not found.');
            }
            if (count($matches) > 1) {
                throw new HttpException(409, 'Ambiguous request identifier detected.');
            }

            return array_values($matches)[0];
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicActivityService: Failed to resolve request record.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to access request storage.');
        }
    }

    private function formatAssignedJob(array $data): array
    {
        $docId = (string) ($data['doc_id'] ?? $data['id']);
        $status = MechanicRequestHelper::normalizeStatus($data['status'] ?? null);
        $snap = is_array($data['vehicle_snapshot'] ?? null) ? $data['vehicle_snapshot'] : [];
        $loc = is_array($data['location'] ?? null) ? $data['location'] : (is_array($data['location_details'] ?? null) ? $data['location_details'] : []);

        $lat = isset($loc['lat']) && is_numeric($loc['lat']) ? (float) $loc['lat'] : (isset($loc['latitude']) && is_numeric($loc['latitude']) ? (float) $loc['latitude'] : null);
        $lng = isset($loc['lng']) && is_numeric($loc['lng']) ? (float) $loc['lng'] : (isset($loc['longitude']) && is_numeric($loc['longitude']) ? (float) $loc['longitude'] : null);

        $notes = [];
        if (is_array($data['repair_notes'] ?? null)) {
            foreach ($data['repair_notes'] as $n) {
                if (!is_array($n) || !isset($n['note'])) {
                    continue;
                }
                $notes[] = [
                    'id'         => (string) ($n['id'] ?? ''),
                    'note'       => (string) $n['note'],
                    'created_at' => $n['created_at'] ?? null,
                    'updated_at' => $n['updated_at'] ?? null,
                ];
            }
        }

        $materials = [];
        if (is_array($data['materials'] ?? null)) {
            foreach ($data['materials'] as $m) {
                if (!is_array($m) || !isset($m['name'])) {
                    continue;
                }
                $qty = isset($m['quantity']) && is_numeric($m['quantity']) ? (float) $m['quantity'] : 0;
                $unit = isset($m['unit_price']) && is_numeric($m['unit_price']) ? (float) $m['unit_price'] : 0;
                $materials[] = [
                    'id'          => (string) ($m['id'] ?? ''),
                    'name'        => (string) $m['name'],
                    'quantity'    => $qty,
                    'unit_price'  => $unit,
                    'line_total'  => isset($m['line_total']) && is_numeric($m['line_total']) ? (float) $m['line_total'] : round($qty * $unit, 2),
                    'description' => isset($m['description']) ? (string) $m['description'] : '',
                ];
            }
        }

        $history = [];
        if (is_array($data['status_history'] ?? null)) {
            foreach ($data['status_history'] as $ev) {
                if (!is_array($ev)) {
                    continue;
                }
                $history[] = [
                    'previous_status' => $ev['previous_status'] ?? null,
                    'status'          => MechanicRequestHelper::normalizeStatus($ev['status'] ?? null),
                    'timestamp'       => $ev['timestamp'] ?? null,
                    'actor_role'      => $ev['actor_role'] ?? null,
                    'note'            => $ev['note'] ?? null,
                ];
            }
        }

        return [
            'id'                    => $docId,
            'request_id'            => $docId,
            'reference_no'          => (string) ($data['reference_no'] ?? $docId),
            'customer_display_name' => (string) ($data['owner_display_name'] ?? $data['customer_display_name'] ?? 'Vehicle Owner'),
            'contact_phone'         => $data['contact_phone'] ?? null,
            'vehicle_snapshot'      => [
                'vehicle_type'      => $snap['vehicle_type'] ?? ($data['vehicle_type'] ?? null),
                'brand'             => $snap['brand'] ?? ($data['vehicle_brand'] ?? null),
                'model'             => $snap['model'] ?? ($data['vehicle_model'] ?? null),
                'year'              => $snap['year'] ?? ($data['vehicle_year'] ?? null),
                'fuel_type'         => $snap['fuel_type'] ?? null,
                'transmission_type' => $snap['transmission_type'] ?? null,
            ],
            'vehicle_condition'     => $data['vehicle_condition'] ?? null,
            'urgency'               => $data['urgency'] ?? null,
            'breakdown_category'    => $data['breakdown_category'] ?? null,
            'breakdown_description' => $data['breakdown_description'] ?? null,
            'breakdown_image'       => ProviderEligibility::sanitizePublicUrl($data['breakdown_image'] ?? null),
            'location_summary'      => $data['location_summary'] ?? trim(implode(', ', array_filter([$loc['city'] ?? null, $loc['district'] ?? null]))),
            'location_details'      => [
                'district'    => $loc['district'] ?? null,
                'city'        => $loc['city'] ?? null,
                'area'        => $loc['area'] ?? ($loc['landmark'] ?? null),
                'description' => $loc['address'] ?? ($loc['description'] ?? null),
                'coordinates' => ($lat !== null && $lng !== null && abs($lat) <= 90 && abs($lng) <= 180)
                    ? ['lat' => $lat, 'lng' => $lng]
                    : null,
            ],
            'status'                => $status,
            'repair_summary'        => $data['final_summary'] ?? ($data['repair_summary'] ?? null),
            'repair_notes'          => $notes,
            'materials'             => $materials,
            'labour_charge'         => isset($data['labour_charge']) && is_numeric($data['labour_charge']) ? (float) $data['labour_charge'] : null,
            'other_charges'         => isset($data['other_charges']) && is_numeric($data['other_charges']) ? (float) $data['other_charges'] : null,
            'estimated_price'       => isset($data['estimated_price']) && is_numeric($data['estimated_price']) ? (float) $data['estimated_price'] : null,
            'final_price'           => isset($data['final_price']) && is_numeric($data['final_price']) ? (float) $data['final_price'] : null,
            'currency'              => (string) ($data['currency'] ?? 'LKR'),
            'status_history'        => $history,
            'created_at'            => $data['created_at'] ?? null,
            'updated_at'            => $data['updated_at'] ?? null,
            'accepted_at'           => $data['accepted_at'] ?? null,
            'en_route_at'           => $data['en_route_at'] ?? null,
            'arrived_at'            => $data['arrived_at'] ?? null,
            'started_at'            => $data['started_at'] ?? null,
        ];
    }

    private function applyFilters(array $items, array $filters): array
    {
        $q = strtolower(trim((string) ($filters['q'] ?? '')));
        $status = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $fromDate = isset($filters['from_date']) && trim((string) $filters['from_date']) !== '' ? trim((string) $filters['from_date']) : null;
        $toDate = isset($filters['to_date']) && trim((string) $filters['to_date']) !== '' ? trim((string) $filters['to_date']) : null;

        return array_values(array_filter($items, function ($item) use ($q, $status, $fromDate, $toDate) {
            if ($status !== '' && $status !== 'all' && $item['status'] !== $status) {
                return false;
            }
            if ($fromDate !== null || $toDate !== null) {
                if (!$this->matchesColomboDateRange($item['created_at'] ?? null, $fromDate, $toDate)) {
                    return false;
                }
            }
            if ($q === '') {
                return true;
            }
            $hay = strtolower(implode(' ', array_filter([
                $item['reference_no'] ?? '',
                $item['id'] ?? '',
                $item['vehicle_snapshot']['brand'] ?? '',
                $item['vehicle_snapshot']['model'] ?? '',
                $item['breakdown_category'] ?? '',
                $item['location_summary'] ?? '',
            ])));

            return str_contains($hay, $q);
        }));
    }

    private function applySort(array $items, string $sort): array
    {
        usort($items, function ($a, $b) use ($sort) {
            $ta = $a['updated_at'] ?? ($a['created_at'] ?? '');
            $tb = $b['updated_at'] ?? ($b['created_at'] ?? '');
            $cmp = $sort === 'oldest' ? strcmp((string) $ta, (string) $tb) : strcmp((string) $tb, (string) $ta);
            if ($cmp !== 0) {
                return $cmp;
            }

            return strcmp((string) ($a['id'] ?? ''), (string) ($b['id'] ?? ''));
        });

        return $items;
    }

    private function matchesColomboDateRange(?string $timestamp, ?string $fromDate, ?string $toDate): bool
    {
        if (!$timestamp || trim($timestamp) === '') {
            return false;
        }
        try {
            $tz = new DateTimeZone('Asia/Colombo');
            $dt = (new DateTimeImmutable($timestamp))->setTimezone($tz);
            $dayKey = $dt->format('Y-m-d');
            if ($fromDate !== null && $dayKey < $fromDate) {
                return false;
            }
            if ($toDate !== null && $dayKey > $toDate) {
                return false;
            }

            return true;
        } catch (Throwable) {
            return false;
        }
    }

    private function formatHistoricalSummary(array $data): array
    {
        $docId = (string) ($data['doc_id'] ?? $data['id']);
        $status = MechanicRequestHelper::normalizeStatus($data['status'] ?? null);
        $snap = is_array($data['vehicle_snapshot'] ?? null) ? $data['vehicle_snapshot'] : [];
        $loc = is_array($data['location'] ?? null) ? $data['location'] : (is_array($data['location_details'] ?? null) ? $data['location_details'] : []);

        $summary = [
            'id'                    => $docId,
            'request_id'            => $docId,
            'reference_no'          => (string) ($data['reference_no'] ?? $docId),
            'status'                => $status,
            'customer_display_name' => (string) ($data['owner_display_name'] ?? $data['customer_display_name'] ?? 'Vehicle Owner'),
            'vehicle_snapshot'      => [
                'vehicle_type'      => $snap['vehicle_type'] ?? ($data['vehicle_type'] ?? null),
                'brand'             => $snap['brand'] ?? ($data['vehicle_brand'] ?? null),
                'model'             => $snap['model'] ?? ($data['vehicle_model'] ?? null),
                'year'              => $snap['year'] ?? ($data['vehicle_year'] ?? null),
                'fuel_type'         => $snap['fuel_type'] ?? null,
                'transmission_type' => $snap['transmission_type'] ?? null,
            ],
            'breakdown_category'    => $data['breakdown_category'] ?? null,
            'urgency'               => $data['urgency'] ?? null,
            'location_summary'      => $data['location_summary'] ?? trim(implode(', ', array_filter([$loc['city'] ?? null, $loc['district'] ?? null]))),
            'repair_summary'        => $data['final_summary'] ?? ($data['repair_summary'] ?? null),
            'estimated_price'       => MechanicRequestHelper::sanitizeFiniteNumber($data['estimated_price'] ?? null),
            'final_price'           => MechanicRequestHelper::sanitizeFiniteNumber($data['final_price'] ?? null),
            'currency'              => (string) ($data['currency'] ?? 'LKR'),
            'created_at'            => $data['created_at'] ?? null,
            'accepted_at'           => $data['accepted_at'] ?? null,
            'updated_at'            => $data['updated_at'] ?? null,
            'completed_at'          => $status === 'completed' ? ($data['completed_at'] ?? null) : null,
            'cancelled_at'          => $status === 'cancelled' ? ($data['cancelled_at'] ?? null) : null,
            'cancellation_reason'   => $status === 'cancelled' ? ($data['cancellation_reason'] ?? null) : null,
            'cancelled_from_status' => $status === 'cancelled'
                ? (isset($data['cancelled_from_status']) ? MechanicRequestHelper::normalizeStatus((string) $data['cancelled_from_status']) : null)
                : null,
        ];

        return $summary;
    }

    private function formatHistoricalDetails(array $data): array
    {
        $summary = $this->formatHistoricalSummary($data);
        $status = $summary['status'];

        $notes = [];
        if (is_array($data['repair_notes'] ?? null)) {
            foreach ($data['repair_notes'] as $n) {
                if (!is_array($n) || !isset($n['note'])) {
                    continue;
                }
                $notes[] = [
                    'id'         => (string) ($n['id'] ?? ''),
                    'note'       => (string) $n['note'],
                    'created_at' => $n['created_at'] ?? null,
                    'updated_at' => $n['updated_at'] ?? null,
                ];
            }
        }

        $materials = [];
        $materialSubtotal = 0.0;
        $hasValidMaterialPrice = false;
        if (is_array($data['materials'] ?? null)) {
            foreach ($data['materials'] as $m) {
                if (!is_array($m) || !isset($m['name'])) {
                    continue;
                }
                $qty = MechanicRequestHelper::sanitizeFiniteNumber($m['quantity'] ?? null);
                $unit = MechanicRequestHelper::sanitizeFiniteNumber($m['unit_price'] ?? null);
                $line = MechanicRequestHelper::sanitizeFiniteNumber($m['line_total'] ?? null);
                if ($line === null && $qty !== null && $unit !== null) {
                    $line = round($qty * $unit, 2);
                }
                if ($line !== null) {
                    $materialSubtotal += $line;
                    $hasValidMaterialPrice = true;
                }
                $materials[] = [
                    'id'          => (string) ($m['id'] ?? ''),
                    'name'        => (string) $m['name'],
                    'quantity'    => $qty,
                    'unit_price'  => $unit,
                    'line_total'  => $line,
                    'currency'    => (string) ($m['currency'] ?? $summary['currency']),
                    'description' => isset($m['description']) ? (string) $m['description'] : '',
                ];
            }
        }

        $history = [];
        if (is_array($data['status_history'] ?? null)) {
            foreach ($data['status_history'] as $ev) {
                if (!is_array($ev)) {
                    continue;
                }
                $history[] = [
                    'previous_status' => isset($ev['previous_status']) && $ev['previous_status'] !== ''
                        ? MechanicRequestHelper::normalizeStatus((string) $ev['previous_status'])
                        : null,
                    'status'          => MechanicRequestHelper::normalizeStatus($ev['status'] ?? null),
                    'timestamp'       => $ev['timestamp'] ?? null,
                    'actor_role'      => $ev['actor_role'] ?? null,
                    'note'            => $ev['note'] ?? null,
                ];
            }
        }

        $explicitSubtotal = MechanicRequestHelper::sanitizeFiniteNumber($data['material_subtotal'] ?? null);

        return array_merge($summary, [
            'vehicle_condition'     => $data['vehicle_condition'] ?? null,
            'breakdown_description' => $data['breakdown_description'] ?? null,
            'breakdown_image'       => ProviderEligibility::sanitizePublicUrl($data['breakdown_image'] ?? null),
            'repair_notes'          => $notes,
            'materials'             => $materials,
            'material_subtotal'     => $explicitSubtotal ?? ($hasValidMaterialPrice ? round($materialSubtotal, 2) : null),
            'labour_charge'         => MechanicRequestHelper::sanitizeFiniteNumber($data['labour_charge'] ?? null),
            'other_charges'         => MechanicRequestHelper::sanitizeFiniteNumber($data['other_charges'] ?? null),
            'status_history'        => $history,
            'en_route_at'           => $data['en_route_at'] ?? null,
            'arrived_at'            => $data['arrived_at'] ?? null,
            'started_at'            => $data['started_at'] ?? null,
            'cancelled_by_role'     => $status === 'cancelled' ? ($data['cancelled_by_role'] ?? null) : null,
            'is_read_only'          => true,
        ]);
    }

    private function applyHistoryFilters(array $items, array $filters): array
    {
        $q = strtolower(trim((string) ($filters['q'] ?? '')));
        $status = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $vehicleType = trim((string) ($filters['vehicle_type'] ?? ''));
        $category = trim((string) ($filters['breakdown_category'] ?? ''));
        $fromDate = isset($filters['from_date']) && trim((string) $filters['from_date']) !== '' ? trim((string) $filters['from_date']) : null;
        $toDate = isset($filters['to_date']) && trim((string) $filters['to_date']) !== '' ? trim((string) $filters['to_date']) : null;

        return array_values(array_filter($items, function ($item) use ($q, $status, $vehicleType, $category, $fromDate, $toDate) {
            if ($status !== '' && $status !== 'all' && $item['status'] !== $status) {
                return false;
            }
            if ($vehicleType !== '' && $vehicleType !== 'all') {
                if (strcasecmp((string) ($item['vehicle_snapshot']['vehicle_type'] ?? ''), $vehicleType) !== 0) {
                    return false;
                }
            }
            if ($category !== '' && $category !== 'all') {
                if (strcasecmp((string) ($item['breakdown_category'] ?? ''), $category) !== 0) {
                    return false;
                }
            }
            if ($fromDate !== null || $toDate !== null) {
                $dateField = $item['status'] === 'cancelled' ? ($item['cancelled_at'] ?? null) : ($item['completed_at'] ?? null);
                if (!$this->matchesColomboDateRange($dateField, $fromDate, $toDate)) {
                    return false;
                }
            }
            if ($q === '') {
                return true;
            }
            $hay = strtolower(implode(' ', array_filter([
                $item['reference_no'] ?? '',
                $item['id'] ?? '',
                $item['customer_display_name'] ?? '',
                $item['vehicle_snapshot']['brand'] ?? '',
                $item['vehicle_snapshot']['model'] ?? '',
                $item['vehicle_snapshot']['vehicle_type'] ?? '',
                $item['breakdown_category'] ?? '',
                $item['location_summary'] ?? '',
            ])));

            return str_contains($hay, $q);
        }));
    }

    private function applyHistorySort(array $items, string $sort): array
    {
        usort($items, function ($a, $b) use ($sort) {
            if ($sort === 'cost_desc' || $sort === 'cost_asc') {
                $ca = $a['final_price'];
                $cb = $b['final_price'];
                $aMissing = $ca === null;
                $bMissing = $cb === null;
                if ($aMissing !== $bMissing) {
                    return $aMissing ? 1 : -1;
                }
                if (!$aMissing && !$bMissing && $ca !== $cb) {
                    return $sort === 'cost_asc' ? ($ca <=> $cb) : ($cb <=> $ca);
                }
            } elseif ($sort === 'vehicle_asc') {
                $va = strtolower(trim(implode(' ', array_filter([
                    $a['vehicle_snapshot']['brand'] ?? '',
                    $a['vehicle_snapshot']['model'] ?? '',
                    $a['vehicle_snapshot']['year'] ?? '',
                    $a['vehicle_snapshot']['vehicle_type'] ?? '',
                ]))));
                $vb = strtolower(trim(implode(' ', array_filter([
                    $b['vehicle_snapshot']['brand'] ?? '',
                    $b['vehicle_snapshot']['model'] ?? '',
                    $b['vehicle_snapshot']['year'] ?? '',
                    $b['vehicle_snapshot']['vehicle_type'] ?? '',
                ]))));
                $cmp = strcmp($va, $vb);
                if ($cmp !== 0) {
                    return $cmp;
                }
            } else {
                $ta = $a['status'] === 'cancelled'
                    ? ($a['cancelled_at'] ?? ($a['updated_at'] ?? ($a['created_at'] ?? '')))
                    : ($a['completed_at'] ?? ($a['updated_at'] ?? ($a['created_at'] ?? '')));
                $tb = $b['status'] === 'cancelled'
                    ? ($b['cancelled_at'] ?? ($b['updated_at'] ?? ($b['created_at'] ?? '')))
                    : ($b['completed_at'] ?? ($b['updated_at'] ?? ($b['created_at'] ?? '')));
                $cmp = $sort === 'oldest' ? strcmp((string) $ta, (string) $tb) : strcmp((string) $tb, (string) $ta);
                if ($cmp !== 0) {
                    return $cmp;
                }
            }

            return strcmp((string) ($a['id'] ?? ''), (string) ($b['id'] ?? ''));
        });

        return $items;
    }
}
