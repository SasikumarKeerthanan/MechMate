<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Shared server-side identity, eligibility, ownership, and assignment foundation
 * for Phase 08 Mechanic backend endpoints.
 */
final class MechanicAuth
{
    private const ELIGIBLE_STATUSES = ['approved', 'active'];

    private const ASSIGNED_OR_TERMINAL_JOB_STATUSES = [
        'accepted',
        'en_route',
        'arrived',
        'in_progress',
        'completed',
        'cancelled',
    ];

    /**
     * Resolve trusted Mechanic identity strictly from Firebase-verified request attributes.
     * Never trusts request body, query params, custom headers, or client-supplied roles/statuses.
     *
     * @return array{
     *   firebase_uid: string,
     *   provider_id: string,
     *   user_doc_id: ?string,
     *   email: string,
     *   name: string,
     *   role: string,
     *   provider_type: string,
     *   status: string,
     *   approval_status: string,
     *   email_verified: bool
     * }
     */
    public static function resolve(Request $request): array
    {
        $authUser = $request->attributes->get('auth_user');

        if (!is_array($authUser) || !is_string($authUser['firebase_uid'] ?? null)) {
            throw new HttpException(401, 'Authentication required.');
        }

        $firebaseUid = trim($authUser['firebase_uid']);
        if ($firebaseUid === '') {
            throw new HttpException(401, 'Invalid authenticated Mechanic identity.');
        }

        $rawProviderId = $authUser['provider_id'] ?? ($authUser['id'] ?? null);
        if (!is_string($rawProviderId) && !is_int($rawProviderId)) {
            throw new HttpException(401, 'Invalid authenticated Mechanic provider identity.');
        }

        $providerId = trim((string) $rawProviderId);
        if ($providerId === '') {
            throw new HttpException(401, 'Invalid authenticated Mechanic provider identity.');
        }

        $userDocId = null;
        if (array_key_exists('id', $authUser) && $authUser['id'] !== null) {
            if (!is_string($authUser['id']) && !is_int($authUser['id'])) {
                throw new HttpException(401, 'Invalid authenticated Mechanic user identity.');
            }
            $trimmedUserDocId = trim((string) $authUser['id']);
            if ($trimmedUserDocId !== '') {
                $userDocId = $trimmedUserDocId;
            }
        }

        if (($authUser['role'] ?? '') !== 'Mechanic') {
            throw new HttpException(403, 'Mechanic access is required.');
        }

        $rawType = $authUser['provider_type'] ?? ($authUser['type'] ?? 'mechanic');
        if (!is_string($rawType) || ProviderEligibility::normalizeType($rawType) !== 'mechanic') {
            throw new HttpException(403, 'Mechanic provider type is required.');
        }

        if (($authUser['email_verified'] ?? false) !== true) {
            throw new HttpException(403, 'Please verify your email address before accessing this resource.');
        }

        $status = strtolower(trim((string) ($authUser['status'] ?? '')));
        $approvalStatus = strtolower(trim((string) ($authUser['approval_status'] ?? '')));

        if (
            !in_array($status, self::ELIGIBLE_STATUSES, true) ||
            !in_array($approvalStatus, self::ELIGIBLE_STATUSES, true)
        ) {
            throw new HttpException(403, 'Your Mechanic account is not approved or active for operational access.');
        }

        return [
            'firebase_uid'    => $firebaseUid,
            'provider_id'     => $providerId,
            'user_doc_id'     => $userDocId,
            'email'           => (string) ($authUser['email'] ?? ''),
            'name'            => (string) ($authUser['name'] ?? ''),
            'role'            => 'Mechanic',
            'provider_type'   => 'mechanic',
            'status'          => $status,
            'approval_status' => $approvalStatus,
            'email_verified'  => true,
        ];
    }

    /**
     * Extract and validate a non-empty scalar identifier when the key exists on a record.
     */
    private static function extractRequiredScalarId(array $record, string $key): string
    {
        $value = $record[$key];
        if (!is_string($value) && !is_int($value)) {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }

        $normalized = trim((string) $value);
        if ($normalized === '') {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }

        return $normalized;
    }

    /**
     * Extract and ensure consistency across a list of candidate identifier keys.
     */
    private static function resolveConsistentKeyGroup(array $record, array $keys): ?string
    {
        $resolved = null;
        foreach ($keys as $key) {
            if (!array_key_exists($key, $record)) {
                continue;
            }
            $val = self::extractRequiredScalarId($record, $key);
            if ($resolved !== null && $resolved !== $val) {
                throw new HttpException(403, 'You do not have permission to access this record.');
            }
            $resolved = $val;
        }

        return $resolved;
    }

    /**
     * Enforce ownership for Mechanic-owned resources (profile, preferences, availability, support tickets).
     * Rejects missing, malformed, or conflicting UID/provider_id/role fields with 403.
     */
    public static function assertOwnedResource(array $record, array $mechanicContext): void
    {
        if (array_key_exists('owner_role', $record)) {
            $ownerRole = trim((string) ($record['owner_role'] ?? ''));
            if ($ownerRole !== 'Mechanic') {
                throw new HttpException(403, 'You do not have permission to access this record.');
            }
        }

        $recordUid = self::resolveConsistentKeyGroup($record, ['firebase_uid', 'owner_uid', 'mechanic_uid']);
        $recordProviderId = self::resolveConsistentKeyGroup($record, ['provider_id']);

        $recordOwnerId = null;
        if (array_key_exists('owner_id', $record)) {
            $recordOwnerId = self::extractRequiredScalarId($record, 'owner_id');
        }

        if ($recordUid === null && $recordProviderId === null && $recordOwnerId === null) {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }

        if ($recordUid !== null && $recordUid !== $mechanicContext['firebase_uid']) {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }

        if ($recordProviderId !== null && $recordProviderId !== $mechanicContext['provider_id']) {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }

        if ($recordOwnerId !== null) {
            $allowedIds = array_values(array_filter([
                $mechanicContext['user_doc_id'] ?? null,
                $mechanicContext['provider_id'] ?? null,
            ]));
            if (!in_array($recordOwnerId, $allowedIds, true)) {
                throw new HttpException(403, 'You do not have permission to access this record.');
            }
        }
    }

    /**
     * Enforce participant assignment for operational Mechanic requests and jobs.
     * Unassigned (pending) or rejected requests cannot pass assigned-job authorisation.
     */
    public static function assertAssignedRequest(array $record, array $mechanicContext): void
    {
        $status = strtolower(trim((string) ($record['status'] ?? '')));
        $status = str_replace([' ', '-'], '_', $status);
        if (!in_array($status, self::ASSIGNED_OR_TERMINAL_JOB_STATUSES, true)) {
            throw new HttpException(403, 'You do not have permission to access this request.');
        }

        $assignedUid = self::resolveConsistentKeyGroup($record, ['assigned_mechanic_uid', 'mechanic_uid']);
        $assignedProviderId = self::resolveConsistentKeyGroup(
            $record,
            ['assigned_mechanic_id', 'mechanic_id', 'provider_id']
        );

        if ($assignedUid === null && $assignedProviderId === null) {
            throw new HttpException(403, 'You do not have permission to access this request.');
        }

        if ($assignedUid !== null && $assignedUid !== $mechanicContext['firebase_uid']) {
            throw new HttpException(403, 'You do not have permission to access this request.');
        }

        if ($assignedProviderId !== null && $assignedProviderId !== $mechanicContext['provider_id']) {
            throw new HttpException(403, 'You do not have permission to access this request.');
        }
    }

    /**
     * Enforce provider ownership for Mechanic-targeted reviews.
     */
    public static function assertProviderReviewTarget(array $record, array $mechanicContext): void
    {
        if (isset($record['target_type']) && trim((string) $record['target_type']) !== '') {
            if (strtolower(trim((string) $record['target_type'])) !== 'mechanic') {
                throw new HttpException(403, 'You do not have permission to access this review.');
            }
        }

        if (isset($record['activity_type']) && trim((string) $record['activity_type']) !== '') {
            if (strtolower(trim((string) $record['activity_type'])) !== 'mechanic_request') {
                throw new HttpException(403, 'You do not have permission to access this review.');
            }
        }

        $reviewProviderId = self::resolveConsistentKeyGroup($record, ['provider_id', 'mechanic_id']);
        $reviewProviderUid = self::resolveConsistentKeyGroup($record, ['provider_uid', 'mechanic_uid']);

        if ($reviewProviderId === null && $reviewProviderUid === null) {
            throw new HttpException(403, 'You do not have permission to access this review.');
        }

        if ($reviewProviderId !== null && $reviewProviderId !== $mechanicContext['provider_id']) {
            throw new HttpException(403, 'You do not have permission to access this review.');
        }

        if ($reviewProviderUid !== null && $reviewProviderUid !== $mechanicContext['firebase_uid']) {
            throw new HttpException(403, 'You do not have permission to access this review.');
        }
    }

    /**
     * Resolve a single unambiguous canonical request record from candidate matches.
     * Rejects ambiguous multi-record or cross-field identifier collisions.
     *
     * @param array<int, array<string, mixed>> $records
     */
    public static function resolveUniqueRequestRecord(array $records, string $identifier): array
    {
        $cleanId = trim($identifier);
        if ($cleanId === '') {
            throw new HttpException(404, 'Request record not found.');
        }

        $matches = [];
        foreach ($records as $rec) {
            if (!is_array($rec)) {
                continue;
            }
            $docId = isset($rec['doc_id']) ? trim((string) $rec['doc_id']) : '';
            $reqId = isset($rec['request_id']) ? trim((string) $rec['request_id']) : '';
            $legacyId = isset($rec['id']) ? trim((string) $rec['id']) : '';

            if ($docId === $cleanId || $reqId === $cleanId || $legacyId === $cleanId) {
                $matches[] = $rec;
            }
        }

        if (count($matches) === 0) {
            throw new HttpException(404, 'Request record not found.');
        }

        if (count($matches) > 1) {
            throw new HttpException(409, 'Ambiguous request identifier detected.');
        }

        return $matches[0];
    }

    public static function success(array $data = [], int $statusCode = 200): JsonResponse
    {
        return response()->json(array_merge([
            'status'  => 'ok',
            'success' => true,
        ], $data), $statusCode);
    }

    public static function error(string $message, int $statusCode = 400, array $extra = []): JsonResponse
    {
        return response()->json(array_merge([
            'status'  => 'error',
            'success' => false,
            'message' => $message,
        ], $extra), $statusCode);
    }
}
