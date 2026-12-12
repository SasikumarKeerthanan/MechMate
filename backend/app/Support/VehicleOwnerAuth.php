<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Shared server-side identity, ownership, and response foundation
 * for Phase 06 Vehicle Owner backend endpoints.
 */
final class VehicleOwnerAuth
{
    private const ELIGIBLE_STATUSES = ['active', 'approved'];

    /**
     * Resolve trusted Vehicle Owner context strictly from Firebase-verified request attributes.
     *
     * @return array{user_doc_id: string, firebase_uid: string, email: string, name: string, role: string, status: string, email_verified: bool}
     */
    public static function resolve(Request $request): array
    {
        $authUser = $request->attributes->get('auth_user');

        if (!is_array($authUser) || !is_string($authUser['firebase_uid'] ?? null)) {
            throw new HttpException(401, 'Authentication required.');
        }

        $firebaseUid = trim($authUser['firebase_uid']);
        $rawDocId = $authUser['id'] ?? null;
        if ((!is_string($rawDocId) && !is_int($rawDocId)) || $firebaseUid === '') {
            throw new HttpException(401, 'Invalid authenticated Vehicle Owner identity.');
        }

        $userDocId = trim((string) $rawDocId);
        if ($userDocId === '') {
            throw new HttpException(401, 'Invalid authenticated Vehicle Owner identity.');
        }

        if (($authUser['role'] ?? '') !== 'Vehicle Owner') {
            throw new HttpException(403, 'Vehicle Owner access is required.');
        }

        if (($authUser['email_verified'] ?? false) !== true) {
            throw new HttpException(403, 'Please verify your email address before accessing this resource.');
        }

        $status = strtolower((string) ($authUser['status'] ?? ''));
        if (!in_array($status, self::ELIGIBLE_STATUSES, true)) {
            throw new HttpException(403, 'Your Vehicle Owner account is not active.');
        }

        return [
            'user_doc_id'    => $userDocId,
            'firebase_uid'   => $firebaseUid,
            'email'          => (string) ($authUser['email'] ?? ''),
            'name'           => (string) ($authUser['name'] ?? ''),
            'role'           => 'Vehicle Owner',
            'status'         => $status,
            'email_verified' => true,
        ];
    }

    /**
     * Extract and validate a non-empty scalar identifier when the key exists on a record.
     * Rejects null, empty, boolean, array, or object values with 403.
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
     * Enforce strict record ownership:
     * - If owner_uid (or firebase_uid) is present, it must be valid, non-empty, and match firebase_uid.
     * - If owner_id (or user_id) is also present, BOTH must match the trusted authenticated identity.
     * - Legacy owner_id-only checks are permitted ONLY when owner_uid/firebase_uid keys are genuinely absent.
     * - Malformed, null, empty, conflicting, or missing ownership fields are rejected with 403.
     */
    public static function assertOwnership(array $record, array $ownerContext): void
    {
        $recordUid = null;
        if (array_key_exists('owner_uid', $record)) {
            $recordUid = self::extractRequiredScalarId($record, 'owner_uid');
        }
        if (array_key_exists('firebase_uid', $record)) {
            $fbUid = self::extractRequiredScalarId($record, 'firebase_uid');
            if ($recordUid !== null && $recordUid !== $fbUid) {
                throw new HttpException(403, 'You do not have permission to access this record.');
            }
            $recordUid = $fbUid;
        }

        $recordOwnerId = null;
        if (array_key_exists('owner_id', $record)) {
            $recordOwnerId = self::extractRequiredScalarId($record, 'owner_id');
        }
        if (array_key_exists('user_id', $record)) {
            $userId = self::extractRequiredScalarId($record, 'user_id');
            if ($recordOwnerId !== null && $recordOwnerId !== $userId) {
                throw new HttpException(403, 'You do not have permission to access this record.');
            }
            $recordOwnerId = $userId;
        }

        if ($recordUid === null && $recordOwnerId === null) {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }

        if ($recordUid !== null && $recordUid !== $ownerContext['firebase_uid']) {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }

        if ($recordOwnerId !== null && $recordOwnerId !== $ownerContext['user_doc_id']) {
            throw new HttpException(403, 'You do not have permission to access this record.');
        }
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
