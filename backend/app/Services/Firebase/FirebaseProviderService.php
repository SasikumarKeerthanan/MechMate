<?php

namespace App\Services\Firebase;

use App\Services\Contracts\ProviderServiceInterface;
use App\Services\Mock\MockProviderService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Transaction;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseProviderService implements ProviderServiceInterface
{
    private ?FirestoreClient $db = null;
    private ?CollectionReference $collection = null;
    private MockProviderService $mockFallback;

    public function __construct(
        private readonly ?Firestore $firestore = null
    ) {
        $this->mockFallback = new MockProviderService();
        $this->initializeFirestore();
    }

    /**
     * Safely initialize Firestore client and collection.
     */
    private function initializeFirestore(): void
    {
        try {
            if ($this->firestore) {
                $this->db = $this->firestore->database();
            } else {
                $this->db = app(Firestore::class)->database();
            }

            if ($this->db) {
                $this->collection = $this->db->collection('providers');
            }
        } catch (Throwable $e) {
            Log::error('FirebaseProviderService: Failed to initialize Firestore connection. Using fallback mock.', [
                'error' => $e->getMessage()
            ]);
            $this->db = null;
            $this->collection = null;
        }
    }

    /**
     * Check if live Firestore is connected and usable.
     */
    public function isConnected(): bool
    {
        return $this->db !== null && $this->collection !== null;
    }

    /**
     * Map a raw Firestore document snapshot to a structured provider array.
     */
    private function formatDocument($snapshot): array
    {
        $data = $snapshot->data() ?? [];
        $data['id'] = (string) ($data['id'] ?? $snapshot->id());

        // Standardize status and approval_status
        $status = $data['status'] ?? $data['approval_status'] ?? 'pending';
        $data['status'] = $status;
        $data['approval_status'] = $data['approval_status'] ?? $status;

        // Ensure key fields exist with clean defaults
        $data['type'] = $data['type'] ?? 'shop';
        $data['business_name'] = $data['business_name'] ?? 'Unnamed Provider';
        $data['owner_name'] = $data['owner_name'] ?? '';
        $data['email'] = $data['email'] ?? '';
        $data['phone'] = $data['phone'] ?? '';
        $data['city'] = $data['city'] ?? '';
        $data['address'] = $data['address'] ?? '';
        $data['specialty'] = $data['specialty'] ?? '';
        $data['license_number'] = $data['license_number'] ?? '';
        $data['tax_id'] = $data['tax_id'] ?? '';
        $data['email_verified'] = (bool) ($data['email_verified'] ?? false);
        $data['email_verification_status'] = $data['email_verification_status'] ?? ($data['email_verified'] ? 'verified' : 'pending');
        $data['rejection_reason'] = $data['rejection_reason'] ?? null;
        $data['verification_code_dispatched_at'] = $data['verification_code_dispatched_at'] ?? null;
        $data['created_at'] = $data['created_at'] ?? date('Y-m-d');
        $rawDocs = isset($data['documents']) && is_array($data['documents']) ? $data['documents'] : [];
        $data['documents'] = array_map(function ($doc) {
            if (!is_array($doc)) {
                return $doc;
            }
            unset($doc['storage_path']);
            return $doc;
        }, $rawDocs);

        return $data;
    }

    /**
     * Query all providers from Firestore with optional filtering.
     *
     * @param array $filters [type, status, approval_status, email_verification_status, search]
     * @return array
     */
    public function getAllProviders(array $filters = []): array
    {
        if (!$this->isConnected()) {
            return $this->mockFallback->getAllProviders($filters);
        }

        try {
            $documents = $this->collection->documents();
            $providers = [];

            foreach ($documents as $doc) {
                if ($doc->exists()) {
                    $providers[] = $this->formatDocument($doc);
                }
            }

            // Filter by provider type: shop, service_center, mechanic
            if (!empty($filters['type']) && $filters['type'] !== 'all') {
                $providers = array_filter($providers, fn($p) => ($p['type'] ?? '') === $filters['type']);
            }

            // Filter by status: pending, approved, rejected, suspended, active
            $statusFilter = $filters['status'] ?? $filters['approval_status'] ?? null;
            if (!empty($statusFilter) && $statusFilter !== 'all') {
                $providers = array_filter($providers, function ($p) use ($statusFilter) {
                    if ($statusFilter === 'active') {
                        return in_array($p['status'], ['approved', 'active']);
                    }
                    return ($p['status'] ?? '') === $statusFilter || ($p['approval_status'] ?? '') === $statusFilter;
                });
            }

            // Filter by email verification status: verified, pending
            if (!empty($filters['email_verification_status']) && $filters['email_verification_status'] !== 'all') {
                $providers = array_filter($providers, fn($p) => ($p['email_verification_status'] ?? 'pending') === $filters['email_verification_status']);
            }

            // Filter by search term
            if (!empty($filters['search'])) {
                $term = strtolower(trim($filters['search']));
                $providers = array_filter($providers, function ($p) use ($term) {
                    return str_contains(strtolower($p['business_name'] ?? ''), $term) ||
                           str_contains(strtolower($p['owner_name'] ?? ''), $term) ||
                           str_contains(strtolower($p['email'] ?? ''), $term) ||
                           str_contains(strtolower($p['phone'] ?? ''), $term) ||
                           str_contains(strtolower($p['city'] ?? ''), $term) ||
                           str_contains(strtolower($p['specialty'] ?? ''), $term);
                });
            }

            return array_values($providers);
        } catch (Throwable $e) {
            Log::error('FirebaseProviderService: getAllProviders failed', ['error' => $e->getMessage()]);
            return $this->mockFallback->getAllProviders($filters);
        }
    }

    /**
     * Fetch providers with pending approval status.
     *
     * @return array
     */
    public function getPendingProviders(): array
    {
        return $this->getAllProviders(['status' => 'pending']);
    }

    /**
     * Find single provider document by Firestore ID or internal ID.
     *
     * @param string $id
     * @return array|null
     */
    public function getProviderById(string $id): ?array
    {
        if (!$this->isConnected()) {
            return $this->mockFallback->getProviderById($id);
        }

        try {
            // First check direct document ID
            $docRef = $this->collection->document((string) $id);
            $snapshot = $docRef->snapshot();

            if ($snapshot->exists()) {
                return $this->formatDocument($snapshot);
            }

            // Next check numeric id field
            $queryDocs = $this->collection->where('id', '=', is_numeric($id) ? (int)$id : $id)->documents();
            foreach ($queryDocs as $doc) {
                if ($doc->exists()) {
                    return $this->formatDocument($doc);
                }
            }

            // Next check string id field
            $queryDocsStr = $this->collection->where('id', '=', (string)$id)->documents();
            foreach ($queryDocsStr as $doc) {
                if ($doc->exists()) {
                    return $this->formatDocument($doc);
                }
            }

            return null;
        } catch (Throwable $e) {
            Log::error("FirebaseProviderService: getProviderById failed for {$id}", ['error' => $e->getMessage()]);
            return $this->mockFallback->getProviderById($id);
        }
    }

    /**
     * Helper to find a document reference by ID or matching 'id' field.
     */
    private function findDocRef(string $id): ?\Google\Cloud\Firestore\DocumentReference
    {
        $docRef = $this->collection->document((string) $id);
        if ($docRef->snapshot()->exists()) {
            return $docRef;
        }

        $query = $this->collection->where('id', '=', is_numeric($id) ? (int)$id : $id)->documents();
        foreach ($query as $doc) {
            if ($doc->exists()) {
                return $doc->reference();
            }
        }

        $queryStr = $this->collection->where('id', '=', (string)$id)->documents();
        foreach ($queryStr as $doc) {
            if ($doc->exists()) {
                return $doc->reference();
            }
        }

        return null;
    }

    /**
     * Define mandatory and optional verification document requirements per provider category.
     */
    public function getRequiredDocumentsForType(string $type): array
    {
        $normalized = strtolower(trim($type));
        return match ($normalized) {
            'shop', 'spare_parts_shop' => [
                ['doc_type' => 'business_registration', 'label' => 'Business Registration Certificate (BR)', 'mandatory' => true],
                ['doc_type' => 'owner_id', 'label' => 'Owner Identity Verification (NIC / Passport)', 'mandatory' => false],
                ['doc_type' => 'tax_certificate', 'label' => 'Tax / Additional Business Document', 'mandatory' => false],
            ],
            'garage', 'service_centre', 'service_center' => [
                ['doc_type' => 'business_registration', 'label' => 'Business Registration Certificate (BR)', 'mandatory' => true],
                ['doc_type' => 'owner_id', 'label' => 'Owner Identity Verification (NIC / Passport)', 'mandatory' => false],
                ['doc_type' => 'safety_certification', 'label' => 'Professional / Safety Certification', 'mandatory' => false],
            ],
            'mechanic' => [
                ['doc_type' => 'identity_verification', 'label' => 'Identity Verification (NIC / Driving Licence)', 'mandatory' => true],
                ['doc_type' => 'qualification_certificate', 'label' => 'NVQ / Technical Training Certificate', 'mandatory' => false],
                ['doc_type' => 'experience_evidence', 'label' => 'Experience / Employment Evidence', 'mandatory' => false],
            ],
            default => [],
        };
    }

    /**
     * Check whether a provider has submitted all mandatory documents for their category.
     */
    private function hasMandatoryDocuments(string $type, array $documents): bool
    {
        $required = array_filter($this->getRequiredDocumentsForType($type), fn ($d) => $d['mandatory'] === true);
        if (empty($required)) {
            return true;
        }

        $submittedTypes = [];
        foreach ($documents as $doc) {
            if (is_array($doc)) {
                if (!empty($doc['doc_type'])) {
                    // For uploaded documents with a storage_path, ensure the private file actually exists
                    if (!empty($doc['storage_path']) && !Storage::disk('local')->exists((string) $doc['storage_path'])) {
                        continue;
                    }
                    $submittedTypes[] = strtolower((string) $doc['doc_type']);
                } elseif (!empty($doc['name']) || !empty($doc['file'])) {
                    // Legacy seeded documents
                    $submittedTypes[] = 'legacy_verified';
                }
            }
        }

        if (in_array('legacy_verified', $submittedTypes, true)) {
            return true;
        }

        foreach ($required as $req) {
            if (!in_array($req['doc_type'], $submittedTypes, true)) {
                return false;
            }
        }

        return true;
    }

    /**
     * Approve provider registration after verifying email verification and mandatory documents.
     */
    public function approveProvider(string $id): ?array
    {
        if (!$this->isConnected()) {
            return $this->mockFallback->approveProvider($id);
        }

        $docRef = $this->findDocRef($id);
        if (!$docRef) {
            return null;
        }

        $currentData = $docRef->snapshot()->data() ?? [];
        $isEmailVerified = (bool) ($currentData['email_verified'] ?? false)
            || ($currentData['email_verification_status'] ?? '') === 'verified';

        if (!$isEmailVerified) {
            throw new HttpException(422, 'Provider email address must be verified before approval.');
        }

        $type = (string) ($currentData['type'] ?? 'shop');
        $documents = isset($currentData['documents']) && is_array($currentData['documents'])
            ? $currentData['documents']
            : [];

        if (!$this->hasMandatoryDocuments($type, $documents)) {
            throw new HttpException(422, 'Mandatory verification documents must be submitted before approval.');
        }

        $approvedAt = now()->toIso8601String();
        $updatePayload = [
            'status'           => 'approved',
            'approval_status'  => 'approved',
            'rejection_reason' => null,
            'admin_feedback'   => null,
            'approved_at'      => $approvedAt,
            'updated_at'       => $approvedAt,
        ];

        $this->syncProviderTransaction($docRef->id(), $type, $updatePayload);

        return $this->formatDocument($docRef->snapshot());
    }

    /**
     * Reject provider registration with a mandatory reason and update Firestore atomically.
     */
    public function rejectProvider(string $id, ?string $reason = null): ?array
    {
        if (!$this->isConnected()) {
            return $this->mockFallback->rejectProvider($id, $reason);
        }

        $trimmedReason = trim((string) ($reason ?? ''));
        if ($trimmedReason === '') {
            throw new HttpException(422, 'A rejection reason is required.');
        }

        $docRef = $this->findDocRef($id);
        if (!$docRef) {
            return null;
        }

        $currentData = $docRef->snapshot()->data() ?? [];
        $type = (string) ($currentData['type'] ?? 'shop');

        $updatePayload = [
            'status'           => 'rejected',
            'approval_status'  => 'rejected',
            'rejection_reason' => $trimmedReason,
            'rejected_at'      => now()->toIso8601String(),
        ];

        $this->syncProviderTransaction($docRef->id(), $type, $updatePayload);

        Log::warning("[PROVIDER REGISTRATION REJECTED] Provider ID {$id} rejected. Reason: {$trimmedReason}");

        return $this->formatDocument($docRef->snapshot());
    }

    /**
     * Request additional information or documents from a provider.
     */
    public function requestProviderInfo(string $id, string $feedback): ?array
    {
        if (!$this->isConnected()) {
            return null;
        }

        $docRef = $this->findDocRef($id);
        if (!$docRef) {
            return null;
        }

        $docRef->set([
            'admin_feedback'    => trim($feedback),
            'info_requested_at' => now()->toIso8601String(),
        ], ['merge' => true]);

        return $this->formatDocument($docRef->snapshot());
    }

    /**
     * Attach or replace a verification document metadata entry on a provider record.
     */
    public function attachProviderDocument(string $id, string $docType, array $documentMeta): ?array
    {
        if (!$this->isConnected()) {
            return null;
        }

        $docRef = $this->findDocRef($id);
        if (!$docRef) {
            return null;
        }

        $currentData = $docRef->snapshot()->data() ?? [];
        $existingDocs = isset($currentData['documents']) && is_array($currentData['documents'])
            ? $currentData['documents']
            : [];

        $filteredDocs = array_values(array_filter(
            $existingDocs,
            fn ($d) => !is_array($d) || ($d['doc_type'] ?? null) !== $docType
        ));
        $filteredDocs[] = $documentMeta;

        $docRef->set(['documents' => $filteredDocs], ['merge' => true]);

        return $this->formatDocument($docRef->snapshot());
    }

    /**
     * Retrieve a specific document metadata entry from a provider record (including internal storage_path).
     */
    public function getProviderDocument(string $id, string $docId): ?array
    {
        if (!$this->isConnected()) {
            return null;
        }

        $docRef = $this->findDocRef($id);
        if (!$docRef) {
            return null;
        }

        $data = $docRef->snapshot()->data() ?? [];
        foreach (($data['documents'] ?? []) as $doc) {
            if (is_array($doc) && (string) ($doc['id'] ?? '') === $docId) {
                return $doc;
            }
        }

        return null;
    }

    /**
     * Resubmit a rejected provider application back to pending review.
     */
    public function resubmitProviderApplication(string $id, array $updates = []): ?array
    {
        if (!$this->isConnected()) {
            return null;
        }

        $docRef = $this->findDocRef($id);
        if (!$docRef) {
            return null;
        }

        $currentData = $docRef->snapshot()->data() ?? [];
        $currentStatus = strtolower((string) ($currentData['status'] ?? $currentData['approval_status'] ?? ''));
        if ($currentStatus !== 'rejected') {
            throw new HttpException(422, 'Only rejected provider applications can be resubmitted.');
        }

        $isEmailVerified = (bool) ($currentData['email_verified'] ?? false)
            || ($currentData['email_verification_status'] ?? '') === 'verified';
        if (!$isEmailVerified) {
            throw new HttpException(422, 'Please verify your email address before resubmitting.');
        }

        $type = (string) ($currentData['type'] ?? 'shop');
        $documents = isset($currentData['documents']) && is_array($currentData['documents'])
            ? $currentData['documents']
            : [];
        if (!$this->hasMandatoryDocuments($type, $documents)) {
            throw new HttpException(422, 'Please upload all mandatory verification documents before resubmitting.');
        }

        $payload = [
            'status'                    => 'pending',
            'approval_status'           => 'pending',
            'previous_rejection_reason' => $currentData['rejection_reason'] ?? null,
            'rejection_reason'          => null,
            'resubmitted_at'            => now()->toIso8601String(),
        ];

        foreach (['business_name', 'phone', 'city', 'address'] as $field) {
            if (isset($updates[$field]) && trim((string) $updates[$field]) !== '') {
                $payload[$field] = trim((string) $updates[$field]);
            }
        }

        $this->syncProviderTransaction($docRef->id(), $type, $payload);

        return $this->formatDocument($docRef->snapshot());
    }

    /**
     * Update status (e.g., active, suspended, approved, pending, rejected).
     */
    public function updateProviderStatus(string $id, string $status): ?array
    {
        if (!$this->isConnected()) {
            return $this->mockFallback->updateProviderStatus($id, $status);
        }

        $docRef = $this->findDocRef($id);
        if (!$docRef) {
            return null;
        }

        $currentData = $docRef->snapshot()->data() ?? [];
        $type = (string) ($currentData['type'] ?? 'shop');
        $normalizedStatus = strtolower(trim($status));
        $now = now()->toIso8601String();

        $updatePayload = [
            'status'          => $normalizedStatus,
            'approval_status' => $normalizedStatus === 'active' ? 'approved' : $normalizedStatus,
            'updated_at'      => $now,
        ];

        $this->syncProviderTransaction($docRef->id(), $type, $updatePayload);

        return $this->formatDocument($docRef->snapshot());
    }

    /**
     * Atomically update provider document and its associated shop, service_centres, or users document.
     */
    private function syncProviderTransaction(string $docId, string $type, array $payload): void
    {
        if (!$this->db) {
            return;
        }

        $normalizedType = strtolower(trim($type));
        $providerRef = $this->collection->document($docId);
        $targetRef = null;
        $targetPayload = $payload;
        $userRef = $this->db->collection('users')->document($docId);

        if (in_array($normalizedType, ['shop', 'spare_part_shop', 'spare_parts_shop', 'shop_owner'], true)) {
            $targetRef = $this->db->collection('shops')->document($docId);
            if (isset($payload['business_name'])) {
                $targetPayload['name'] = $payload['business_name'];
            }
        } elseif (in_array($normalizedType, ['service_center', 'service_centre', 'garage', 'service_centre_owner'], true)) {
            $targetRef = $this->db->collection('service_centres')->document($docId);
        }

        $this->db->runTransaction(function (Transaction $transaction) use ($providerRef, $payload, $targetRef, $targetPayload, $userRef) {
            $targetSnap = $targetRef ? $transaction->snapshot($targetRef) : null;
            $userSnap = $transaction->snapshot($userRef);

            $transaction->set($providerRef, $payload, ['merge' => true]);
            if ($targetRef && $targetSnap && $targetSnap->exists()) {
                $transaction->set($targetRef, $targetPayload, ['merge' => true]);
            }
            if ($userSnap->exists()) {
                $transaction->set($userRef, [
                    'status'          => $payload['status'] ?? null,
                    'approval_status' => $payload['approval_status'] ?? null,
                    'updated_at'      => $payload['updated_at'] ?? now()->toIso8601String(),
                ], ['merge' => true]);
            }
        });
    }


    /**
     * Alias for updateProviderStatus.
     *
     * @param string $id
     * @param string $status
     * @return array|null
     */
    public function updateStatus(string $id, string $status): ?array
    {
        return $this->updateProviderStatus($id, $status);
    }

    /**
     * Compute email verification statistics across providers in Firestore.
     *
     * @return array
     */
    public function getEmailVerificationStats(): array
    {
        if (!$this->isConnected()) {
            return $this->mockFallback->getEmailVerificationStats();
        }

        try {
            $providers = $this->getAllProviders();

            // Count only approved, active, or suspended providers
            $approvedProviders = array_filter($providers, fn($p) => in_array($p['status'] ?? '', ['approved', 'active', 'suspended']));
            $totalApproved = count($approvedProviders);

            $verified = 0;
            $pending = 0;
            $byType = [
                'shop' => ['total' => 0, 'verified' => 0, 'pending' => 0],
                'service_center' => ['total' => 0, 'verified' => 0, 'pending' => 0],
                'mechanic' => ['total' => 0, 'verified' => 0, 'pending' => 0],
            ];

            foreach ($approvedProviders as $p) {
                $isVerified = ($p['email_verification_status'] ?? '') === 'verified' || ($p['email_verified'] ?? false);
                $type = $p['type'] ?? 'shop';

                if (!isset($byType[$type])) {
                    $byType[$type] = ['total' => 0, 'verified' => 0, 'pending' => 0];
                }

                $byType[$type]['total']++;

                if ($isVerified) {
                    $verified++;
                    $byType[$type]['verified']++;
                } else {
                    $pending++;
                    $byType[$type]['pending']++;
                }
            }

            $rate = $totalApproved > 0 ? round(($verified / $totalApproved) * 100, 1) : 0.0;

            return [
                'total_approved' => $totalApproved,
                'verified_count' => $verified,
                'pending_verification_count' => $pending,
                'verification_rate' => $rate,
                'by_type' => $byType,
            ];
        } catch (Throwable $e) {
            Log::error('FirebaseProviderService: getEmailVerificationStats failed', ['error' => $e->getMessage()]);
            return $this->mockFallback->getEmailVerificationStats();
        }
    }
}
