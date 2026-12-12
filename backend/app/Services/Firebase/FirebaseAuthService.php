<?php

namespace App\Services\Firebase;

use App\Services\Contracts\AdminAuthServiceInterface;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Transaction;
use Kreait\Firebase\Contract\Auth as FirebaseAuthContract;
use Kreait\Firebase\Contract\Firestore;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseAuthService implements AdminAuthServiceInterface
{
    private ?FirestoreClient $db = null;

    public function __construct(
        private readonly ?FirebaseAuthContract $firebaseAuth = null,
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
            Log::error('FirebaseAuthService: Failed to initialize Firestore.', [
                'error' => $e->getMessage(),
            ]);
            $this->db = null;
        }
    }

    private function getAuthClient(): FirebaseAuthContract
    {
        return $this->firebaseAuth ?? app(FirebaseAuthContract::class);
    }

    /**
     * Normalize role string to canonical MechMate role names.
     */
    private function normalizeRole(?string $rawRole, ?string $providerType = null): string
    {
        $role = strtolower(trim((string) $rawRole));
        if (in_array($role, ['admin', 'administrator'], true)) {
            return 'Administrator';
        }
        if (in_array($role, ['vehicle_owner', 'vehicle owner', 'owner', 'customer'], true)) {
            return 'Vehicle Owner';
        }
        if (in_array($role, ['shop', 'shop_owner', 'shop owner', 'spare_part_shop'], true)) {
            return 'Shop Owner';
        }
        if (in_array($role, ['garage', 'service_centre', 'service_centre_owner', 'service centre owner'], true)) {
            return 'Service Centre Owner';
        }
        if ($role === 'mechanic') {
            return 'Mechanic';
        }

        $type = strtolower(trim((string) $providerType));
        return match ($type) {
            'shop' => 'Shop Owner',
            'garage', 'service_centre' => 'Service Centre Owner',
            'mechanic' => 'Mechanic',
            default => 'Vehicle Owner',
        };
    }

    /**
     * Find a document in a Firestore collection strictly by verified firebase_uid.
     */
    private function findDocByUid(string $collectionName, string $uid): ?array
    {
        if (!$this->db || $uid === '') {
            return null;
        }

        $col = $this->db->collection($collectionName);
        $uidQuery = $col->where('firebase_uid', '=', $uid)->limit(1)->documents();
        foreach ($uidQuery as $doc) {
            if ($doc->exists()) {
                $data = $doc->data();
                $data['doc_id'] = $doc->id();
                return $data;
            }
        }

        if ($collectionName === 'providers') {
            $directSnap = $col->document($uid)->snapshot();
            if ($directSnap->exists()) {
                $data = $directSnap->data() ?? [];
                $existingUid = trim((string) ($data['firebase_uid'] ?? ''));
                if (!empty($data['type']) && ($existingUid === '' || $existingUid === $uid)) {
                    $data['doc_id'] = $directSnap->id();
                    return $data;
                }
            }
        }

        return null;
    }

    /**
     * Find a document by normalized email (used only for conflict / unlinked-account detection).
     */
    private function findDocByEmail(string $collectionName, string $email): ?array
    {
        if (!$this->db) {
            return null;
        }

        $normalizedEmail = strtolower(trim($email));
        if ($normalizedEmail === '') {
            return null;
        }

        $col = $this->db->collection($collectionName);
        $emailQuery = $col->where('email', '=', $normalizedEmail)->limit(1)->documents();
        foreach ($emailQuery as $doc) {
            if ($doc->exists()) {
                $data = $doc->data();
                $data['doc_id'] = $doc->id();
                return $data;
            }
        }

        return null;
    }

    /**
     * Verify a Firebase ID token and extract uid, email, and claims.
     */
    private function verifyTokenClaims(string $idToken): array
    {
        try {
            $verifiedToken = $this->getAuthClient()->verifyIdToken($idToken);
            $claims = $verifiedToken->claims()->all();

            $uid = (string) ($claims['sub'] ?? $claims['user_id'] ?? '');
            $email = strtolower(trim((string) ($claims['email'] ?? '')));

            if ($uid === '' || $email === '') {
                throw ValidationException::withMessages([
                    'token' => ['Invalid authentication token claims.'],
                ]);
            }

            return [
                'uid'            => $uid,
                'email'          => $email,
                'email_verified' => (bool) ($claims['email_verified'] ?? false),
                'name'           => (string) ($claims['name'] ?? ''),
                'claim_role'     => isset($claims['role']) ? (string) $claims['role'] : null,
            ];
        } catch (ValidationException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::warning('FirebaseAuthService: Token verification failed.', [
                'error' => $e->getMessage(),
            ]);
            throw ValidationException::withMessages([
                'token' => ['Authentication token is invalid or expired.'],
            ]);
        }
    }

    /**
     * Resolve MechMate user profile strictly from verified firebase_uid.
     * Never allows email-only matching to inherit existing Administrator or Provider privileges.
     */
    private function resolveUserFromClaims(array $claims): ?array
    {
        $uid = $claims['uid'];
        $email = $claims['email'];

        $userDoc = $this->findDocByUid('users', $uid);
        $providerDoc = $this->findDocByUid('providers', $uid);

        if ($userDoc) {
            $role = $this->normalizeRole($userDoc['role'] ?? null);
            $emailVerified = (bool) $claims['email_verified'];
            $isProviderRole = in_array($role, ['Shop Owner', 'Service Centre Owner', 'Mechanic'], true);
            $rawStatus = ($isProviderRole && $providerDoc)
                ? trim((string) ($providerDoc['status'] ?? $userDoc['status'] ?? ''))
                : trim((string) ($userDoc['status'] ?? 'active'));
            $rawApproval = ($isProviderRole && $providerDoc)
                ? trim((string) ($providerDoc['approval_status'] ?? ''))
                : trim((string) ($userDoc['approval_status'] ?? ''));
            $effectiveStatus = strtolower($rawStatus !== '' ? $rawStatus : ($rawApproval !== '' ? $rawApproval : 'pending'));
            $effectiveApproval = strtolower($rawApproval !== '' ? $rawApproval : $effectiveStatus);

            return [
                'id'                        => (string) ($userDoc['id'] ?? $userDoc['doc_id']),
                'firebase_uid'              => $uid,
                'name'                      => (string) ($userDoc['name'] ?? $claims['name'] ?: $email),
                'email'                     => $email,
                'role'                      => $role,
                'status'                    => $effectiveStatus,
                'approval_status'           => $effectiveApproval,
                'email_verified'            => $emailVerified,
                'email_verification_status' => $emailVerified ? 'verified' : 'pending',
                'provider_id'               => $providerDoc ? (string) ($providerDoc['id'] ?? $providerDoc['doc_id']) : ($userDoc['provider_id'] ?? null),
                'provider_type'             => $providerDoc['type'] ?? null,
            ];
        }

        if ($providerDoc) {
            $providerType = strtolower((string) ($providerDoc['type'] ?? 'shop'));
            $role = $this->normalizeRole(null, $providerType);
            $rawStatus = trim((string) ($providerDoc['status'] ?? ''));
            $rawApproval = trim((string) ($providerDoc['approval_status'] ?? ''));
            $status = strtolower($rawStatus !== '' ? $rawStatus : ($rawApproval !== '' ? $rawApproval : 'pending'));
            $approvalStatus = strtolower($rawApproval !== '' ? $rawApproval : $status);
            $emailVerified = (bool) $claims['email_verified'];
            return [
                'id'                        => (string) ($providerDoc['id'] ?? $providerDoc['doc_id']),
                'firebase_uid'              => $uid,
                'name'                      => (string) ($providerDoc['owner_name'] ?? $providerDoc['business_name'] ?? $email),
                'business_name'             => (string) ($providerDoc['business_name'] ?? ''),
                'email'                     => $email,
                'role'                      => $role,
                'status'                    => $status,
                'approval_status'           => $approvalStatus,
                'email_verified'            => $emailVerified,
                'email_verification_status' => $emailVerified ? 'verified' : 'pending',
                'rejection_reason'          => $providerDoc['rejection_reason'] ?? null,
                'provider_id'               => (string) ($providerDoc['id'] ?? $providerDoc['doc_id']),
                'provider_type'             => $providerType,
            ];
        }

        // Check for conflicting or unlinked existing records by email — never auto-inherit privileges
        $existingEmailUser = $this->findDocByEmail('users', $email);
        $existingEmailProvider = $this->findDocByEmail('providers', $email);
        $existingRecord = $existingEmailUser ?? $existingEmailProvider;

        if ($existingRecord) {
            $existingUid = trim((string) ($existingRecord['firebase_uid'] ?? ''));
            if ($existingUid !== '' && $existingUid !== $uid) {
                throw new HttpException(403, 'Firebase UID mismatch for this account. Access denied.');
            }
            throw new HttpException(403, 'This existing account has not been linked to a Firebase Authentication identity. Please contact an administrator.');
        }

        // Allow Firebase custom claim Administrator only when explicitly provisioned via Admin SDK
        if ($claims['claim_role'] && $this->normalizeRole($claims['claim_role']) === 'Administrator') {
            $emailVerified = (bool) $claims['email_verified'];
            return [
                'id'                        => $uid,
                'firebase_uid'              => $uid,
                'name'                      => $claims['name'] ?: 'MechMate Administrator',
                'email'                     => $email,
                'role'                      => 'Administrator',
                'status'                    => 'active',
                'approval_status'           => 'active',
                'email_verified'            => $emailVerified,
                'email_verification_status' => $emailVerified ? 'verified' : 'pending',
                'provider_id'               => null,
                'provider_type'             => null,
            ];
        }

        return null;
    }

    /**
     * Direct email/password login via Firebase Auth SDK (for Admin API compatibility).
     */
    public function login(string $email, string $password): array
    {
        try {
            $signInResult = $this->getAuthClient()->signInWithEmailAndPassword(trim($email), $password);
            $idToken = $signInResult->idToken();

            if (!$idToken) {
                throw ValidationException::withMessages([
                    'email' => ['Unable to obtain authentication token.'],
                ]);
            }

            $result = $this->loginWithFirebaseToken($idToken, 'admin');

            return [
                'token' => $result['token'],
                'admin' => $result['user'],
            ];
        } catch (ValidationException | HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::warning('FirebaseAuthService: Email/password sign-in failed.', [
                'email' => $email,
                'error' => $e->getMessage(),
            ]);
            throw ValidationException::withMessages([
                'email' => ['These credentials do not match our records.'],
            ]);
        }
    }

    /**
     * Verify a Firebase ID token and enforce portal-specific role & status checks.
     */
    public function loginWithFirebaseToken(string $idToken, string $portal = 'any'): array
    {
        $claims = $this->verifyTokenClaims($idToken);
        $user = $this->resolveUserFromClaims($claims);

        if (!$user) {
            throw new HttpException(404, 'No MechMate account profile found for this Firebase identity.');
        }

        // Account status checks (suspended/blocked are completely denied; rejected providers get restricted onboarding access)
        if (in_array($user['status'], ['suspended', 'inactive', 'deactivated', 'blocked'], true)) {
            throw new HttpException(403, 'Your account has been deactivated or suspended. Please contact an administrator.');
        }

        // Portal-specific role enforcement
        if ($portal === 'admin' && $user['role'] !== 'Administrator') {
            throw new HttpException(403, 'Administrator access is required for this portal.');
        }

        if ($portal === 'vehicle_owner' && $user['role'] !== 'Vehicle Owner') {
            throw new HttpException(403, 'This account is not registered as a Vehicle Owner.');
        }

        $isApprovedProvider = in_array($user['status'], ['approved', 'active'], true)
            && in_array($user['approval_status'], ['approved', 'active'], true);

        if ($portal === 'provider') {
            $providerRoles = ['Shop Owner', 'Service Centre Owner', 'Mechanic'];
            if (!in_array($user['role'], $providerRoles, true)) {
                throw new HttpException(403, 'This account is not registered as a Service Provider.');
            }
        }

        $redirectTo = $this->computeRedirectTarget($user, $isApprovedProvider);

        return [
            'token'       => $idToken,
            'user'        => $user,
            'redirect_to' => $redirectTo,
        ];
    }

    private function computeRedirectTarget(array $user, bool $isApprovedProvider): string
    {
        if (!($user['email_verified'] ?? false)) {
            return '/verify-email';
        }

        return match ($user['role']) {
            'Administrator'        => '/admin/dashboard',
            'Shop Owner'           => $isApprovedProvider ? '/shop/dashboard' : '/provider/status',
            'Service Centre Owner' => $isApprovedProvider ? '/garage/dashboard' : '/provider/status',
            'Mechanic'             => $isApprovedProvider ? '/mechanic/dashboard' : '/provider/status',
            'Vehicle Owner'        => '/vehicle-owner/dashboard',
            default                => '/',
        };
    }

    /**
     * Synchronise trusted email_verified status from Firebase ID token claims into Firestore.
     */
    public function syncEmailVerification(string $idToken): array
    {
        $claims = $this->verifyTokenClaims($idToken);
        $user = $this->resolveUserFromClaims($claims);

        if (!$user) {
            throw new HttpException(404, 'No MechMate account profile found for this Firebase identity.');
        }

        $emailVerified = (bool) $claims['email_verified'];

        if ($emailVerified && $this->db) {
            $verifiedAt = now()->toIso8601String();
            $syncPayload = [
                'email_verified'            => true,
                'email_verification_status' => 'verified',
                'email_verified_at'         => $verifiedAt,
            ];

            $uid = $claims['uid'];
            $userDoc = $this->findDocByUid('users', $uid);
            if ($userDoc) {
                $this->db->collection('users')->document($userDoc['doc_id'])->set($syncPayload, ['merge' => true]);
            }

            $providerDoc = $this->findDocByUid('providers', $uid);
            if ($providerDoc) {
                $docId = (string) $providerDoc['doc_id'];
                $type = strtolower((string) ($providerDoc['type'] ?? 'shop'));

                $this->db->runTransaction(function (Transaction $transaction) use ($docId, $type, $syncPayload) {
                    $transaction->set($this->db->collection('providers')->document($docId), $syncPayload, ['merge' => true]);
                    if ($type === 'shop') {
                        $shopRef = $this->db->collection('shops')->document($docId);
                        if ($shopRef->snapshot()->exists()) {
                            $transaction->set($shopRef, $syncPayload, ['merge' => true]);
                        }
                    } elseif (in_array($type, ['garage', 'service_centre', 'service_center'], true)) {
                        $centreRef = $this->db->collection('service_centres')->document($docId);
                        if ($centreRef->snapshot()->exists()) {
                            $transaction->set($centreRef, $syncPayload, ['merge' => true]);
                        }
                    }
                });
            }
        }

        $isApprovedProvider = in_array($user['status'], ['approved', 'active'], true)
            && in_array($user['approval_status'], ['approved', 'active'], true);

        return [
            'user'           => $user,
            'email_verified' => $emailVerified,
            'redirect_to'    => $this->computeRedirectTarget($user, $isApprovedProvider),
        ];
    }

    /**
     * Register a new Vehicle Owner in Firestore (idempotent for same firebase_uid retry).
     */
    public function registerVehicleOwner(string $idToken, array $data): array
    {
        if (!$this->db) {
            throw new HttpException(503, 'Database service is unavailable.');
        }

        $claims = $this->verifyTokenClaims($idToken);
        $uid = $claims['uid'];
        $email = $claims['email'];

        // Idempotent retry check for same firebase_uid
        $existingUidUser = $this->findDocByUid('users', $uid);
        if ($existingUidUser) {
            if ($this->normalizeRole($existingUidUser['role'] ?? null) === 'Vehicle Owner') {
                return [
                    'token' => $idToken,
                    'user'  => [
                        'id'           => (string) ($existingUidUser['id'] ?? $existingUidUser['doc_id']),
                        'firebase_uid' => $uid,
                        'name'         => (string) ($existingUidUser['name'] ?? ''),
                        'email'        => $email,
                        'role'         => 'Vehicle Owner',
                        'status'       => strtolower((string) ($existingUidUser['status'] ?? 'active')),
                    ],
                ];
            }
            throw new HttpException(409, 'This Firebase identity is already registered with a different role.');
        }

        if ($this->findDocByUid('providers', $uid)) {
            throw new HttpException(409, 'This Firebase identity is already registered as a provider.');
        }

        // Prevent overwriting or inheriting any existing record by email
        if (
            $this->findDocByEmail('users', $email) ||
            $this->findDocByEmail('providers', $email) ||
            $this->findDocByEmail('shops', $email) ||
            $this->findDocByEmail('service_centres', $email)
        ) {
            throw new HttpException(409, 'An account profile already exists for this email address.');
        }

        $now = date('Y-m-d H:i:s');
        $docData = [
            'id'             => $uid,
            'firebase_uid'   => $uid,
            'name'           => trim((string) ($data['name'] ?? $claims['name'])),
            'email'          => $email,
            'phone'          => trim((string) ($data['phone'] ?? '')),
            'city'           => trim((string) ($data['city'] ?? '')),
            'role'           => 'vehicle_owner',
            'status'         => 'active',
            'accepted_terms' => true,
            'vehicles'       => [],
            'created_at'     => date('Y-m-d'),
            'last_active'    => $now,
        ];

        $this->db->collection('users')->document($uid)->set($docData);

        return [
            'token' => $idToken,
            'user'  => [
                'id'           => $uid,
                'firebase_uid' => $uid,
                'name'         => $docData['name'],
                'email'        => $email,
                'role'         => 'Vehicle Owner',
                'status'       => 'active',
            ],
        ];
    }

    /**
     * Register a new Provider (shop, garage, mechanic) atomically across Firestore collections.
     */
    public function registerProvider(string $idToken, array $data): array
    {
        if (!$this->db) {
            throw new HttpException(503, 'Database service is unavailable.');
        }

        $claims = $this->verifyTokenClaims($idToken);
        $uid = $claims['uid'];
        $email = $claims['email'];

        $allowedTypes = ['shop', 'garage', 'mechanic'];
        $type = strtolower(trim((string) ($data['provider_type'] ?? '')));
        if (!in_array($type, $allowedTypes, true)) {
            throw ValidationException::withMessages([
                'provider_type' => ['Invalid provider category selected.'],
            ]);
        }

        // Idempotent retry check for same firebase_uid
        $existingUidProvider = $this->findDocByUid('providers', $uid);
        if ($existingUidProvider) {
            if (strtolower((string) ($existingUidProvider['type'] ?? '')) === $type) {
                $status = strtolower((string) ($existingUidProvider['status'] ?? 'pending'));
                return [
                    'status'  => $status,
                    'message' => 'Provider registration is already recorded and pending administrator approval.',
                    'user'    => [
                        'id'              => (string) ($existingUidProvider['id'] ?? $existingUidProvider['doc_id']),
                        'firebase_uid'    => $uid,
                        'name'            => (string) ($existingUidProvider['owner_name'] ?? ''),
                        'business_name'   => (string) ($existingUidProvider['business_name'] ?? ''),
                        'email'           => $email,
                        'role'            => $this->normalizeRole(null, $type),
                        'status'          => $status,
                        'approval_status' => strtolower((string) ($existingUidProvider['approval_status'] ?? $status)),
                        'provider_id'     => (string) ($existingUidProvider['id'] ?? $existingUidProvider['doc_id']),
                        'provider_type'   => $type,
                    ],
                ];
            }
            throw new HttpException(409, 'This Firebase identity is already registered with a different provider type.');
        }

        if ($this->findDocByUid('users', $uid)) {
            throw new HttpException(409, 'This Firebase identity is already registered as a user.');
        }

        // Prevent overwriting or inheriting any existing record by email
        if (
            $this->findDocByEmail('users', $email) ||
            $this->findDocByEmail('providers', $email) ||
            $this->findDocByEmail('shops', $email) ||
            $this->findDocByEmail('service_centres', $email)
        ) {
            throw new HttpException(409, 'A provider or user profile already exists for this email address.');
        }

        $ownerName = trim((string) ($data['owner_name'] ?? ''));
        $businessName = trim((string) ($data['business_name'] ?? '')) ?: $ownerName;
        $phone = trim((string) ($data['phone'] ?? ''));
        $city = trim((string) ($data['city'] ?? ''));
        $address = trim((string) ($data['address'] ?? ''));
        $createdAt = date('Y-m-d');

        $providerDoc = [
            'id'                        => $uid,
            'firebase_uid'              => $uid,
            'type'                      => $type,
            'business_name'             => $businessName,
            'owner_name'                => $ownerName,
            'email'                     => $email,
            'phone'                     => $phone,
            'city'                      => $city,
            'address'                   => $address,
            'status'                    => 'pending',
            'approval_status'           => 'pending',
            'accepted_terms'            => true,
            'email_verified'            => $claims['email_verified'],
            'email_verification_status' => $claims['email_verified'] ? 'verified' : 'pending',
            'created_at'                => $createdAt,
            'documents'                 => [],
        ];

        $shopDoc = null;
        if ($type === 'shop') {
            $shopDoc = [
                'id'              => $uid,
                'provider_id'     => $uid,
                'firebase_uid'    => $uid,
                'name'            => $businessName,
                'owner_name'      => $ownerName,
                'email'           => $email,
                'phone'           => $phone,
                'city'            => $city,
                'address'         => $address,
                'opening_hours'   => '',
                'description'     => '',
                'status'          => 'pending',
                'approval_status' => 'pending',
                'created_at'      => $createdAt,
            ];
        }

        $garageDoc = null;
        if ($type === 'garage') {
            $garageDoc = [
                'id'              => $uid,
                'provider_id'     => $uid,
                'firebase_uid'    => $uid,
                'business_name'   => $businessName,
                'owner_name'      => $ownerName,
                'email'           => $email,
                'phone'           => $phone,
                'city'            => $city,
                'address'         => $address,
                'working_hours'   => '',
                'business_type'   => 'Service Centre / Garage',
                'description'     => '',
                'status'          => 'pending',
                'approval_status' => 'pending',
                'created_at'      => $createdAt,
            ];
        }

        $providerRef = $this->db->collection('providers')->document($uid);
        $shopRef = $shopDoc ? $this->db->collection('shops')->document($uid) : null;
        $garageRef = $garageDoc ? $this->db->collection('service_centres')->document($uid) : null;

        $this->db->runTransaction(function (Transaction $transaction) use (
            $providerRef,
            $providerDoc,
            $shopRef,
            $shopDoc,
            $garageRef,
            $garageDoc
        ) {
            $transaction->set($providerRef, $providerDoc);
            if ($shopRef && $shopDoc) {
                $transaction->set($shopRef, $shopDoc);
            }
            if ($garageRef && $garageDoc) {
                $transaction->set($garageRef, $garageDoc);
            }
        });

        return [
            'status'  => 'pending',
            'message' => 'Provider registration submitted successfully. Your account is pending administrator approval.',
            'user'    => [
                'id'              => $uid,
                'firebase_uid'    => $uid,
                'name'            => $ownerName ?: $businessName,
                'business_name'   => $businessName,
                'email'           => $email,
                'role'            => $this->normalizeRole(null, $type),
                'status'          => 'pending',
                'approval_status' => 'pending',
                'provider_id'     => $uid,
                'provider_type'   => $type,
            ],
        ];
    }

    /**
     * Resolve authenticated user from a Bearer Firebase ID token.
     */
    public function resolveSessionFromToken(string $token): ?array
    {
        try {
            $claims = $this->verifyTokenClaims($token);
            $user = $this->resolveUserFromClaims($claims);
            if (!$user) {
                return null;
            }
            if (in_array($user['status'], ['suspended', 'inactive', 'deactivated', 'blocked'], true)) {
                return null;
            }
            return $user;
        } catch (Throwable) {
            return null;
        }
    }

    public function forgotPassword(string $email): array
    {
        throw new HttpException(501, 'Password recovery email delivery is not yet available.');
    }

    public function verifyResetCode(string $email, string $code): bool
    {
        return false;
    }

    public function resetPassword(array $data): string
    {
        throw new HttpException(501, 'Password recovery is not yet available.');
    }
}
