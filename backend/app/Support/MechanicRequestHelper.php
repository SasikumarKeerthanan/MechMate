<?php

namespace App\Support;

use App\Services\Firebase\FirebaseVehicleOwnerActivityService;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Shared canonical request query, assignment-alias consistency, and status helper
 * used by both Phase 08.3 availability verification and Phase 08.4 activity retrieval.
 */
final class MechanicRequestHelper
{
    public const ACTIVE_STATUSES = ['accepted', 'en_route', 'arrived', 'in_progress'];
    public const HISTORY_STATUSES = ['completed', 'cancelled'];
    public const TERMINAL_STATUSES = ['completed', 'cancelled', 'rejected'];
    public const NON_ACTIVE_STATUSES = ['pending', 'rejected', 'completed', 'cancelled'];
    public const QUERY_LIMIT = 100;

    public static function normalizeStatus(?string $raw): string
    {
        return FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus($raw);
    }

    /**
     * Safely parse numeric monetary/quantity fields, returning null for missing,
     * non-numeric, NaN, or infinite values while preserving genuine 0.
     */
    public static function sanitizeFiniteNumber(mixed $value): ?float
    {
        if ($value === null || $value === '' || !is_numeric($value)) {
            return null;
        }
        $num = (float) $value;
        if (!is_finite($num) || $num < 0) {
            return null;
        }

        return $num;
    }

    /**
     * Check whether assignment aliases on a single `mechanic_requests` document are internally consistent
     * and match the authenticated Mechanic context.
     */
    public static function hasConsistentAssignment(array $docData, array $mechanicContext): array
    {
        $uid = $mechanicContext['firebase_uid'];
        $providerId = $mechanicContext['provider_id'];

        $uidAliases = [];
        foreach (['assigned_mechanic_uid', 'mechanic_uid'] as $k) {
            if (array_key_exists($k, $docData) && $docData[$k] !== null && trim((string) $docData[$k]) !== '') {
                if (!is_string($docData[$k]) && !is_int($docData[$k])) {
                    return ['valid' => false, 'reason' => 'Malformed Mechanic UID assignment field.'];
                }
                $uidAliases[$k] = trim((string) $docData[$k]);
            }
        }
        $uniqueUids = array_values(array_unique(array_values($uidAliases)));
        if (count($uniqueUids) > 1) {
            return ['valid' => false, 'reason' => 'Conflicting Mechanic UID assignment aliases detected.'];
        }
        if (count($uniqueUids) === 1 && $uniqueUids[0] !== $uid) {
            return ['valid' => false, 'reason' => 'Request is assigned to a different Mechanic UID.'];
        }

        $idAliases = [];
        foreach (['assigned_mechanic_id', 'mechanic_id', 'provider_id'] as $k) {
            if (array_key_exists($k, $docData) && $docData[$k] !== null && trim((string) $docData[$k]) !== '') {
                if (!is_string($docData[$k]) && !is_int($docData[$k])) {
                    return ['valid' => false, 'reason' => 'Malformed Mechanic provider ID assignment field.'];
                }
                $idAliases[$k] = trim((string) $docData[$k]);
            }
        }
        $uniqueIds = array_values(array_unique(array_values($idAliases)));
        if (count($uniqueIds) > 1) {
            return ['valid' => false, 'reason' => 'Conflicting Mechanic provider ID assignment aliases detected.'];
        }
        if (count($uniqueIds) === 1 && $uniqueIds[0] !== $providerId) {
            return ['valid' => false, 'reason' => 'Request is assigned to a different Mechanic provider ID.'];
        }

        if (count($uniqueUids) === 0 && count($uniqueIds) === 0) {
            return ['valid' => false, 'reason' => 'Missing Mechanic assignment identifiers.'];
        }

        return ['valid' => true, 'reason' => null];
    }

    /**
     * Fetch bounded `mechanic_requests` across all supported assignment aliases and deduplicate by doc_id.
     * Reports `query_failed` and `is_truncated` so callers can fail closed when completeness is required.
     *
     * @return array{
     *   records: array<string, array<string, mixed>>,
     *   query_failed: bool,
     *   is_truncated: bool,
     *   error_reason: ?string
     * }
     */
    public static function fetchMechanicAssignedCandidates(FirestoreClient $db, array $mechanicContext): array
    {
        $uid = $mechanicContext['firebase_uid'];
        $providerId = $mechanicContext['provider_id'];
        $collection = $db->collection('mechanic_requests');

        $queries = [
            ['field' => 'assigned_mechanic_uid', 'value' => $uid],
            ['field' => 'mechanic_uid', 'value' => $uid],
            ['field' => 'assigned_mechanic_id', 'value' => $providerId],
            ['field' => 'mechanic_id', 'value' => $providerId],
            ['field' => 'provider_id', 'value' => $providerId],
        ];

        $records = [];
        $isTruncated = false;

        try {
            foreach ($queries as $q) {
                $docs = $collection->where($q['field'], '=', $q['value'])->limit(self::QUERY_LIMIT)->documents();
                $count = 0;
                foreach ($docs as $snap) {
                    $count++;
                    if (!$snap->exists()) {
                        continue;
                    }
                    $docId = $snap->id();
                    $data = $snap->data() ?? [];
                    $data['doc_id'] = $docId;
                    if (!isset($data['id']) || trim((string) $data['id']) === '') {
                        $data['id'] = $docId;
                    }
                    $records[$docId] = $data;
                }
                if ($count >= self::QUERY_LIMIT) {
                    $isTruncated = true;
                }
            }
        } catch (Throwable $e) {
            Log::error('MechanicRequestHelper: Failed to query mechanic_requests.', [
                'error' => $e->getMessage(),
            ]);

            return [
                'records'      => [],
                'query_failed' => true,
                'is_truncated' => false,
                'error_reason' => 'Authoritative mechanic request verification is temporarily unavailable.',
            ];
        }

        return [
            'records'      => $records,
            'query_failed' => false,
            'is_truncated' => $isTruncated,
            'error_reason' => null,
        ];
    }
}
