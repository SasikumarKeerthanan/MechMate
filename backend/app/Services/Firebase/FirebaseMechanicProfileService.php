<?php

namespace App\Services\Firebase;

use App\Services\Contracts\MechanicProfileServiceInterface;
use App\Support\ProviderEligibility;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseMechanicProfileService implements MechanicProfileServiceInterface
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
            Log::error('FirebaseMechanicProfileService: Firestore initialization failed.', [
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
     * Resolve the exact authenticated Mechanic document in `providers` by trusted provider_id.
     * Never falls back to email matching or arbitrary documents.
     *
     * @return array{ref: DocumentReference, data: array}
     */
    private function resolveProviderDocument(array $mechanicContext): array
    {
        $db = $this->ensureDb();
        $providerId = $mechanicContext['provider_id'];
        $uid = $mechanicContext['firebase_uid'];

        try {
            $ref = $db->collection('providers')->document($providerId);
            $snap = $ref->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicProfileService: Failed to read provider document.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to access profile storage.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Mechanic profile not found.');
        }

        $data = $snap->data() ?? [];
        $this->assertProviderIdentity($data, $providerId, $uid);

        return ['ref' => $ref, 'data' => $data];
    }

    private function assertProviderIdentity(array $data, string $expectedProviderId, string $expectedUid): void
    {
        $storedUid = trim((string) ($data['firebase_uid'] ?? ''));
        if ($storedUid === '' || $storedUid !== $expectedUid) {
            throw new HttpException(403, 'Mechanic account identity mismatch.');
        }

        if (isset($data['id']) && trim((string) $data['id']) !== '' && trim((string) $data['id']) !== $expectedProviderId) {
            throw new HttpException(403, 'Mechanic provider document identifier mismatch.');
        }

        if (ProviderEligibility::normalizeType($data['type'] ?? null) !== 'mechanic') {
            throw new HttpException(403, 'Provider account is not a Mechanic profile.');
        }
    }

    /**
     * Strict personal profile allowlist — excludes verification documents, internal admin notes, and storage paths.
     */
    private function formatSafePersonalProfile(array $docData, array $mechanicContext, string $providerId): array
    {
        $avatar = is_array($docData['avatar'] ?? null) ? $docData['avatar'] : null;
        $hasAvatar = !empty($avatar['storage_path']);

        return [
            'provider_id'       => (string) ($docData['id'] ?? $providerId),
            'firebase_uid'      => $mechanicContext['firebase_uid'],
            'full_name'         => (string) ($docData['owner_name'] ?? $docData['name'] ?? $mechanicContext['name']),
            'email'             => $mechanicContext['email'],
            'phone'             => $docData['phone'] ?? null,
            'address'           => $docData['address'] ?? null,
            'district'          => $docData['district'] ?? null,
            'city'              => $docData['city'] ?? null,
            'postal_code'       => $docData['postal_code'] ?? null,
            'role'              => $mechanicContext['role'],
            'provider_type'     => $mechanicContext['provider_type'],
            'status'            => $mechanicContext['status'],
            'approval_status'   => $mechanicContext['approval_status'],
            'email_verified'    => $mechanicContext['email_verified'],
            'has_avatar'        => $hasAvatar,
            'avatar_url'        => $hasAvatar ? '/api/mechanic/profile/avatar' : null,
            'avatar_updated_at' => $hasAvatar ? ($avatar['updated_at'] ?? $avatar['uploaded_at'] ?? null) : null,
            'created_at'        => $docData['created_at'] ?? null,
            'updated_at'        => $docData['updated_at'] ?? null,
        ];
    }

    /**
     * Strict professional profile allowlist — keeps self-declared fields separate from verified onboarding docs.
     */
    private function formatSafeProfessionalDetails(array $docData): array
    {
        return [
            'professional_title'      => $docData['professional_title'] ?? null,
            'experience_years'        => array_key_exists('experience_years', $docData) && $docData['experience_years'] !== null
                ? (int) $docData['experience_years']
                : null,
            'bio'                     => $docData['bio'] ?? null,
            'qualifications'          => $docData['qualifications'] ?? null,
            'is_self_declared'        => true,
            'professional_updated_at' => $docData['professional_updated_at'] ?? ($docData['updated_at'] ?? null),
        ];
    }

    public function getProfile(array $mechanicContext): ?array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);

        return $this->formatSafePersonalProfile($resolved['data'], $mechanicContext, $resolved['ref']->id());
    }

    public function updateProfile(array $mechanicContext, array $fields): array
    {
        $db = $this->ensureDb();
        $providerId = $mechanicContext['provider_id'];
        $uid = $mechanicContext['firebase_uid'];
        $userDocId = $mechanicContext['user_doc_id'] ?? null;

        $providerRef = $db->collection('providers')->document($providerId);
        $userRef = ($userDocId && $userDocId !== '') ? $db->collection('users')->document($userDocId) : null;
        $now = now()->toIso8601String();

        $providerPayload = ['updated_at' => $now];
        $userPayload = ['updated_at' => $now];

        if (array_key_exists('full_name', $fields)) {
            $providerPayload['owner_name'] = $fields['full_name'];
            $userPayload['name'] = $fields['full_name'];
        }
        foreach (['phone', 'address', 'district', 'city', 'postal_code'] as $key) {
            if (array_key_exists($key, $fields)) {
                $providerPayload[$key] = $fields[$key];
                $userPayload[$key] = $fields[$key];
            }
        }

        try {
            $mergedData = $db->runTransaction(function ($transaction) use (
                $providerRef,
                $userRef,
                $providerId,
                $uid,
                $providerPayload,
                $userPayload
            ) {
                $providerSnap = $transaction->snapshot($providerRef);
                if (!$providerSnap->exists()) {
                    throw new HttpException(404, 'Mechanic profile not found.');
                }

                $providerData = $providerSnap->data() ?? [];
                $this->assertProviderIdentity($providerData, $providerId, $uid);

                $userSnap = $userRef ? $transaction->snapshot($userRef) : null;
                if ($userSnap && $userSnap->exists()) {
                    $userData = $userSnap->data() ?? [];
                    $userUid = trim((string) ($userData['firebase_uid'] ?? ''));
                    if ($userUid === '' || $userUid !== $uid) {
                        throw new HttpException(403, 'Linked user account identity mismatch.');
                    }
                    $transaction->set($userRef, $userPayload, ['merge' => true]);
                }

                $transaction->set($providerRef, $providerPayload, ['merge' => true]);

                return array_merge($providerData, $providerPayload);
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicProfileService: Failed to update personal profile.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save Mechanic profile changes.');
        }

        return $this->formatSafePersonalProfile($mergedData, $mechanicContext, $providerId);
    }

    public function getProfessionalDetails(array $mechanicContext): ?array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);

        return $this->formatSafeProfessionalDetails($resolved['data']);
    }

    public function updateProfessionalDetails(array $mechanicContext, array $fields): array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);
        $now = now()->toIso8601String();
        $payload = array_merge($fields, [
            'professional_updated_at' => $now,
            'updated_at'              => $now,
        ]);

        try {
            $resolved['ref']->set($payload, ['merge' => true]);
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicProfileService: Failed to update professional details.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save professional details.');
        }

        $merged = array_merge($resolved['data'], $payload);

        return $this->formatSafeProfessionalDetails($merged);
    }

    public function getAvatarMetadata(array $mechanicContext): ?array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);
        $avatar = $resolved['data']['avatar'] ?? null;

        return is_array($avatar) && !empty($avatar['storage_path']) ? $avatar : null;
    }

    public function updateAvatarMetadata(array $mechanicContext, array $avatarMeta): array
    {
        $db = $this->ensureDb();
        $providerId = $mechanicContext['provider_id'];
        $uid = $mechanicContext['firebase_uid'];
        $ref = $db->collection('providers')->document($providerId);
        $now = now()->toIso8601String();

        try {
            $result = $db->runTransaction(function ($transaction) use ($ref, $providerId, $uid, $mechanicContext, $avatarMeta, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Mechanic profile not found.');
                }

                $data = $snap->data() ?? [];
                $this->assertProviderIdentity($data, $providerId, $uid);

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
                    'profile'                 => $this->formatSafePersonalProfile($merged, $mechanicContext, $providerId),
                    'superseded_storage_path' => $supersededPath,
                ];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicProfileService: Failed to save avatar metadata.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to update profile image metadata.');
        }

        return $result;
    }

    public function clearAvatarMetadata(array $mechanicContext): array
    {
        $db = $this->ensureDb();
        $providerId = $mechanicContext['provider_id'];
        $uid = $mechanicContext['firebase_uid'];
        $ref = $db->collection('providers')->document($providerId);
        $now = now()->toIso8601String();

        try {
            $result = $db->runTransaction(function ($transaction) use ($ref, $providerId, $uid, $mechanicContext, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Mechanic profile not found.');
                }

                $data = $snap->data() ?? [];
                $this->assertProviderIdentity($data, $providerId, $uid);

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
                    'profile'                 => $this->formatSafePersonalProfile($merged, $mechanicContext, $providerId),
                    'superseded_storage_path' => $supersededPath,
                ];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicProfileService: Failed to clear avatar metadata.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to remove profile image metadata.');
        }

        return $result;
    }
}
