<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerProfileServiceInterface;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerProfileService implements VehicleOwnerProfileServiceInterface
{
    public const DEFAULT_PREFERENCES = [
        'booking_updates'       => true,
        'emergency_updates'     => true,
        'inquiry_replies'       => true,
        'ticket_updates'        => true,
        'review_updates'        => true,
        'maintenance_reminders' => false,
        'in_app_notifications'  => true,
        'email_updates'         => false,
    ];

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
            Log::error('FirebaseVehicleOwnerProfileService: Firestore initialization failed.', [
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
     * Resolve the exact authenticated Vehicle Owner document in `users` by trusted user_doc_id.
     * Never falls back to another document or email matching, and rejects conflicting UID/ID fields.
     *
     * @return array{ref: DocumentReference, data: array}
     */
    private function resolveUserDocument(array $ownerContext): array
    {
        $db = $this->ensureDb();
        $docId = $ownerContext['user_doc_id'];
        $uid = $ownerContext['firebase_uid'];

        try {
            $directRef = $db->collection('users')->document($docId);
            $directSnap = $directRef->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerProfileService: Failed to read user document.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to access profile storage.');
        }

        if (!$directSnap->exists()) {
            throw new HttpException(404, 'Vehicle Owner profile not found.');
        }

        $data = $directSnap->data() ?? [];
        $this->assertDocumentIdentity($data, $docId, $uid);

        return ['ref' => $directRef, 'data' => $data];
    }

    private function assertDocumentIdentity(array $data, string $expectedDocId, string $expectedUid): void
    {
        $storedUid = trim((string) ($data['firebase_uid'] ?? ''));
        if ($storedUid === '' || $storedUid !== $expectedUid) {
            throw new HttpException(403, 'Account identity mismatch.');
        }

        if (isset($data['id']) && trim((string) $data['id']) !== '' && trim((string) $data['id']) !== $expectedDocId) {
            throw new HttpException(403, 'Account document identifier mismatch.');
        }
    }

    /**
     * Strict response allowlist — never exposes passwords, tokens, or internal storage paths.
     */
    private function formatSafeProfile(array $docData, array $ownerContext, string $docId): array
    {
        $avatar = is_array($docData['avatar'] ?? null) ? $docData['avatar'] : null;
        $hasAvatar = !empty($avatar['storage_path']);

        return [
            'id'                => (string) ($docData['id'] ?? $docId),
            'firebase_uid'      => $ownerContext['firebase_uid'],
            'name'              => (string) ($docData['name'] ?? $ownerContext['name']),
            'email'             => $ownerContext['email'],
            'role'              => $ownerContext['role'],
            'status'            => $ownerContext['status'],
            'email_verified'    => $ownerContext['email_verified'],
            'phone'             => $docData['phone'] ?? null,
            'city'              => $docData['city'] ?? null,
            'district'          => $docData['district'] ?? null,
            'address'           => $docData['address'] ?? null,
            'postal_code'       => $docData['postal_code'] ?? null,
            'has_avatar'        => $hasAvatar,
            'avatar_updated_at' => $hasAvatar ? ($avatar['updated_at'] ?? $avatar['uploaded_at'] ?? null) : null,
            'created_at'        => $docData['created_at'] ?? null,
            'updated_at'        => $docData['updated_at'] ?? null,
        ];
    }

    public function getProfile(array $ownerContext): ?array
    {
        $resolved = $this->resolveUserDocument($ownerContext);

        return $this->formatSafeProfile($resolved['data'], $ownerContext, $resolved['ref']->id());
    }

    public function updateProfile(array $ownerContext, array $fields): array
    {
        $resolved = $this->resolveUserDocument($ownerContext);
        $now = now()->toIso8601String();
        $payload = array_merge($fields, ['updated_at' => $now]);

        try {
            $resolved['ref']->set($payload, ['merge' => true]);
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerProfileService: Failed to update profile.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save profile changes.');
        }

        $merged = array_merge($resolved['data'], $payload);

        return $this->formatSafeProfile($merged, $ownerContext, $resolved['ref']->id());
    }

    public function getAvatarMetadata(array $ownerContext): ?array
    {
        $resolved = $this->resolveUserDocument($ownerContext);
        $avatar = $resolved['data']['avatar'] ?? null;

        return is_array($avatar) && !empty($avatar['storage_path']) ? $avatar : null;
    }

    /**
     * Atomically update avatar metadata and return the actual superseded storage path.
     * No filesystem side effects occur inside the retryable transaction callback.
     */
    public function updateAvatarMetadata(array $ownerContext, array $avatarMeta): array
    {
        $db = $this->ensureDb();
        $docId = $ownerContext['user_doc_id'];
        $uid = $ownerContext['firebase_uid'];
        $ref = $db->collection('users')->document($docId);
        $now = now()->toIso8601String();

        try {
            $result = $db->runTransaction(function ($transaction) use ($ref, $docId, $uid, $ownerContext, $avatarMeta, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Vehicle Owner profile not found.');
                }

                $data = $snap->data() ?? [];
                $this->assertDocumentIdentity($data, $docId, $uid);

                $existingAvatar = is_array($data['avatar'] ?? null) ? $data['avatar'] : null;
                $supersededPath = is_string($existingAvatar['storage_path'] ?? null)
                    ? $existingAvatar['storage_path']
                    : null;

                $transaction->set($ref, [
                    'avatar'     => $avatarMeta,
                    'updated_at' => $now,
                ], ['merge' => true]);

                $merged = array_merge($data, [
                    'avatar'     => $avatarMeta,
                    'updated_at' => $now,
                ]);

                return [
                    'profile'                 => $this->formatSafeProfile($merged, $ownerContext, $docId),
                    'superseded_storage_path' => $supersededPath,
                ];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerProfileService: Failed to save avatar metadata.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to update profile image metadata.');
        }

        return $result;
    }

    /**
     * Atomically clear avatar metadata and return the actual superseded storage path.
     */
    public function clearAvatarMetadata(array $ownerContext): array
    {
        $db = $this->ensureDb();
        $docId = $ownerContext['user_doc_id'];
        $uid = $ownerContext['firebase_uid'];
        $ref = $db->collection('users')->document($docId);
        $now = now()->toIso8601String();

        try {
            $result = $db->runTransaction(function ($transaction) use ($ref, $docId, $uid, $ownerContext, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Vehicle Owner profile not found.');
                }

                $data = $snap->data() ?? [];
                $this->assertDocumentIdentity($data, $docId, $uid);

                $existingAvatar = is_array($data['avatar'] ?? null) ? $data['avatar'] : null;
                $supersededPath = is_string($existingAvatar['storage_path'] ?? null)
                    ? $existingAvatar['storage_path']
                    : null;

                $transaction->set($ref, [
                    'avatar'     => null,
                    'updated_at' => $now,
                ], ['merge' => true]);

                $merged = array_merge($data, [
                    'avatar'     => null,
                    'updated_at' => $now,
                ]);

                return [
                    'profile'                 => $this->formatSafeProfile($merged, $ownerContext, $docId),
                    'superseded_storage_path' => $supersededPath,
                ];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerProfileService: Failed to clear avatar metadata.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to remove profile image metadata.');
        }

        return $result;
    }

    public function getPreferences(array $ownerContext): array
    {
        $resolved = $this->resolveUserDocument($ownerContext);
        $stored = is_array($resolved['data']['preferences'] ?? null)
            ? $resolved['data']['preferences']
            : [];

        $merged = self::DEFAULT_PREFERENCES;
        foreach (self::DEFAULT_PREFERENCES as $key => $defaultVal) {
            if (array_key_exists($key, $stored) && is_bool($stored[$key])) {
                $merged[$key] = $stored[$key];
            }
        }

        return [
            'preferences' => $merged,
            'is_default'  => empty($stored),
        ];
    }

    public function updatePreferences(array $ownerContext, array $preferences): array
    {
        $db = $this->ensureDb();
        $docId = $ownerContext['user_doc_id'];
        $uid = $ownerContext['firebase_uid'];
        $ref = $db->collection('users')->document($docId);
        $now = now()->toIso8601String();

        try {
            $saved = $db->runTransaction(function ($transaction) use ($ref, $docId, $uid, $preferences, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Vehicle Owner profile not found.');
                }

                $data = $snap->data() ?? [];
                $this->assertDocumentIdentity($data, $docId, $uid);

                $existing = is_array($data['preferences'] ?? null) ? $data['preferences'] : [];
                $merged = self::DEFAULT_PREFERENCES;
                foreach (self::DEFAULT_PREFERENCES as $key => $defaultVal) {
                    if (array_key_exists($key, $existing) && is_bool($existing[$key])) {
                        $merged[$key] = $existing[$key];
                    }
                    if (array_key_exists($key, $preferences)) {
                        $merged[$key] = (bool) $preferences[$key];
                    }
                }

                $transaction->set($ref, [
                    'preferences' => $merged,
                    'updated_at'  => $now,
                ], ['merge' => true]);

                return $merged;
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerProfileService: Failed to update preferences.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save preferences.');
        }

        return [
            'preferences' => $saved,
            'is_default'  => false,
        ];
    }
}
