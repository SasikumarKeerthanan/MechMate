<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\ProviderServiceInterface;
use App\Services\Firebase\FirebaseAuthService;
use App\Services\Firebase\FirebaseProviderService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Google\Cloud\Firestore\Transaction;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Kreait\Firebase\Contract\Auth as FirebaseAuthContract;
use Kreait\Firebase\Contract\Firestore;
use Lcobucci\JWT\Token\DataSet;
use Lcobucci\JWT\UnencryptedToken;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class Phase04VerificationTest extends TestCase
{
    private function bindTokenUsers(array $tokenMap): void
    {
        $mockAuth = $this->createMock(AdminAuthServiceInterface::class);
        $mockAuth->method('resolveSessionFromToken')
            ->willReturnCallback(fn (string $token): ?array => $tokenMap[$token] ?? null);
        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
    }

    public function test_unverified_users_are_blocked_from_operational_apis_but_can_access_status_endpoints(): void
    {
        $this->bindTokenUsers([
            'unverified-shop' => [
                'id'                        => 'shop-u1',
                'provider_id'               => 'shop-u1',
                'name'                      => 'Unverified Shop',
                'email'                     => 'unverified@shop.lk',
                'role'                      => 'Shop Owner',
                'status'                    => 'approved',
                'approval_status'           => 'approved',
                'email_verified'            => false,
                'email_verification_status' => 'pending',
            ],
            'unverified-admin' => [
                'id'                        => 'admin-u1',
                'name'                      => 'Unverified Admin',
                'email'                     => 'unverified@admin.lk',
                'role'                      => 'Administrator',
                'status'                    => 'active',
                'approval_status'           => 'active',
                'email_verified'            => false,
                'email_verification_status' => 'pending',
            ],
        ]);

        $this->withHeader('Authorization', 'Bearer unverified-shop')
            ->getJson('/api/shop/profile')
            ->assertStatus(403)
            ->assertJsonPath('code', 'EMAIL_NOT_VERIFIED');

        $this->withHeader('Authorization', 'Bearer unverified-admin')
            ->getJson('/api/admin/providers')
            ->assertStatus(403)
            ->assertJsonPath('code', 'EMAIL_NOT_VERIFIED');

        // Allowed status endpoint
        $this->withHeader('Authorization', 'Bearer unverified-shop')
            ->getJson('/api/auth/email/status')
            ->assertStatus(200)
            ->assertJsonPath('email_verified', false);
    }

    public function test_email_sync_derives_verification_strictly_from_firebase_claims_and_updates_firestore(): void
    {
        $writtenDocs = [];

        $tokenMock = $this->createMock(UnencryptedToken::class);
        $tokenMock->method('claims')->willReturn(new DataSet([
            'sub'            => 'shop-uid-77',
            'email'          => 'shop77@mechmate.lk',
            'email_verified' => true,
        ], ''));

        $firebaseAuth = $this->createMock(FirebaseAuthContract::class);
        $firebaseAuth->method('verifyIdToken')->willReturn($tokenMock);

        $providerData = [
            'id'                        => 'shop-uid-77',
            'firebase_uid'              => 'shop-uid-77',
            'type'                      => 'shop',
            'business_name'             => 'Lanka Spares 77',
            'owner_name'                => 'Ruwan',
            'email'                     => 'shop77@mechmate.lk',
            'status'                    => 'pending',
            'approval_status'           => 'pending',
            'email_verified'            => false,
            'email_verification_status' => 'pending',
        ];

        $makeSnapshot = function (?array $data, string $id): DocumentSnapshot {
            $snap = $this->createMock(DocumentSnapshot::class);
            $snap->method('exists')->willReturn($data !== null);
            $snap->method('data')->willReturn($data);
            $snap->method('id')->willReturn($id);
            return $snap;
        };

        $makeCollection = function (string $colName) use ($providerData, $makeSnapshot): CollectionReference {
            $col = $this->createMock(CollectionReference::class);
            $col->method('where')->willReturnCallback(function (string $field, string $op, mixed $value) use ($colName, $providerData, $makeSnapshot) {
                $docs = [];
                if ($colName === 'providers' && $field === 'firebase_uid' && $value === 'shop-uid-77') {
                    $docs[] = $makeSnapshot($providerData, 'shop-uid-77');
                }
                $query = $this->createMock(Query::class);
                $query->method('limit')->willReturnSelf();
                $query->method('documents')->willReturn(new \ArrayIterator($docs));
                return $query;
            });
            $col->method('document')->willReturnCallback(function (string $docId) use ($colName, $makeSnapshot) {
                $ref = $this->createMock(DocumentReference::class);
                $ref->method('id')->willReturn($docId);
                $ref->method('path')->willReturn("{$colName}/{$docId}");
                $ref->method('snapshot')->willReturn($makeSnapshot(['id' => $docId], $docId));
                return $ref;
            });
            return $col;
        };

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('set')->willReturnCallback(function (DocumentReference $ref, array $data) use (&$writtenDocs, $transaction) {
            $writtenDocs[$ref->path()] = $data;
            return $transaction;
        });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->willReturnCallback($makeCollection);
        $db->method('runTransaction')->willReturnCallback(fn (callable $fn) => $fn($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $authService = new FirebaseAuthService($firebaseAuth, $firestore);
        $this->app->instance(AdminAuthServiceInterface::class, $authService);

        // Even if client tries passing email_verified=false/true, backend reads from Firebase token claims
        $this->withHeader('Authorization', 'Bearer valid-firebase-jwt')
            ->postJson('/api/auth/email/sync-verification', ['idToken' => 'valid-firebase-jwt'])
            ->assertStatus(200)
            ->assertJsonPath('email_verified', true)
            ->assertJsonPath('redirect_to', '/provider/status');

        $this->assertTrue($writtenDocs['providers/shop-uid-77']['email_verified']);
        $this->assertSame('verified', $writtenDocs['providers/shop-uid-77']['email_verification_status']);
        $this->assertTrue($writtenDocs['shops/shop-uid-77']['email_verified']);
    }

    public function test_provider_document_upload_validates_files_and_prevents_cross_provider_access(): void
    {
        Storage::fake('local');

        $this->bindTokenUsers([
            'provider-1' => [
                'id'              => 'prov-1',
                'provider_id'     => 'prov-1',
                'name'            => 'Provider One',
                'email'           => 'p1@test.lk',
                'role'            => 'Shop Owner',
                'status'          => 'pending',
                'approval_status' => 'pending',
                'email_verified'  => true,
                'provider_type'   => 'shop',
            ],
        ]);

        $mockProviderService = $this->createMock(ProviderServiceInterface::class);
        $mockProviderService->method('getProviderById')->willReturn([
            'id'              => 'prov-2',
            'type'            => 'garage',
            'business_name'   => 'Rejected Garage',
            'status'          => 'rejected',
            'approval_status' => 'rejected',
            'email_verified'  => true,
        ]);
        $mockProviderService->method('getProviderById')->willReturn([
            'id'             => 'prov-1',
            'type'           => 'shop',
            'status'         => 'pending',
            'email_verified' => true,
            'documents'      => [],
        ]);
        $mockProviderService->method('getRequiredDocumentsForType')->willReturn([
            ['doc_type' => 'business_registration', 'label' => 'Business Registration Certificate (BR)', 'mandatory' => true],
        ]);
        $mockProviderService->method('attachProviderDocument')->willReturnCallback(
            fn (string $id, string $docType, array $meta) => [
                'id'        => $id,
                'type'      => 'shop',
                'status'    => 'pending',
                'documents' => [$meta],
            ]
        );
        $mockProviderService->method('getProviderDocument')->willReturn(null);

        $this->app->instance(ProviderServiceInterface::class, $mockProviderService);

        // Reject executable/invalid file type
        $badFile = UploadedFile::fake()->create('malware.exe', 100, 'application/x-msdownload');
        $this->withHeader('Authorization', 'Bearer provider-1')
            ->post('/api/provider/onboarding/documents', [
                'doc_type' => 'business_registration',
                'document' => $badFile,
            ], ['Accept' => 'application/json'])
            ->assertStatus(422);

        // Reject oversized file (> 5 MB)
        $bigFile = UploadedFile::fake()->create('huge.pdf', 6000, 'application/pdf');
        $this->withHeader('Authorization', 'Bearer provider-1')
            ->post('/api/provider/onboarding/documents', [
                'doc_type' => 'business_registration',
                'document' => $bigFile,
            ], ['Accept' => 'application/json'])
            ->assertStatus(422);

        // Accept valid PDF and store privately
        $validPdf = UploadedFile::fake()->create('br_cert.pdf', 500, 'application/pdf');
        $res = $this->withHeader('Authorization', 'Bearer provider-1')
            ->post('/api/provider/onboarding/documents', [
                'doc_type' => 'business_registration',
                'document' => $validPdf,
            ], ['Accept' => 'application/json'])
            ->assertStatus(201);

        $docId = $res->json('document.id');
        $res->assertJsonMissing(['storage_path']);
        Storage::disk('local')->assertExists("provider-documents/prov-1/{$docId}.pdf");

        // Cross-provider / missing document access returns 404
        $this->withHeader('Authorization', 'Bearer provider-1')
            ->getJson('/api/provider/onboarding/documents/other-provider-doc-id')
            ->assertStatus(404);
    }

    public function test_legacy_numeric_document_id_email_sync_updates_existing_doc_without_duplicating(): void
    {
        $writtenDocs = [];

        $tokenMock = $this->createMock(UnencryptedToken::class);
        $tokenMock->method('claims')->willReturn(new DataSet([
            'sub'            => 'legacy-shop-uid-201',
            'email'          => 'sales@speedserve.lk',
            'email_verified' => true,
        ], ''));

        $firebaseAuth = $this->createMock(FirebaseAuthContract::class);
        $firebaseAuth->method('verifyIdToken')->willReturn($tokenMock);

        $legacyProvider = [
            'id'                        => '201',
            'firebase_uid'              => 'legacy-shop-uid-201',
            'type'                      => 'shop',
            'business_name'             => 'SpeedServe Auto Parts',
            'owner_name'                => 'Mahesh Fonseka',
            'email'                     => 'sales@speedserve.lk',
            'status'                    => 'approved',
            'approval_status'           => 'approved',
            'email_verified'            => false,
            'email_verification_status' => 'pending',
        ];

        $makeSnapshot = function (?array $data, string $id): DocumentSnapshot {
            $snap = $this->createMock(DocumentSnapshot::class);
            $snap->method('exists')->willReturn($data !== null);
            $snap->method('data')->willReturn($data);
            $snap->method('id')->willReturn($id);
            return $snap;
        };

        $makeCollection = function (string $colName) use ($legacyProvider, $makeSnapshot): CollectionReference {
            $col = $this->createMock(CollectionReference::class);
            $col->method('where')->willReturnCallback(function (string $field, string $op, mixed $value) use ($colName, $legacyProvider, $makeSnapshot) {
                $docs = [];
                if ($colName === 'providers' && $field === 'firebase_uid' && $value === 'legacy-shop-uid-201') {
                    $docs[] = $makeSnapshot($legacyProvider, '201');
                }
                $query = $this->createMock(Query::class);
                $query->method('limit')->willReturnSelf();
                $query->method('documents')->willReturn(new \ArrayIterator($docs));
                return $query;
            });
            $col->method('document')->willReturnCallback(function (string $docId) use ($colName, $makeSnapshot) {
                $ref = $this->createMock(DocumentReference::class);
                $ref->method('id')->willReturn($docId);
                $ref->method('path')->willReturn("{$colName}/{$docId}");
                $ref->method('snapshot')->willReturn($makeSnapshot(['id' => $docId], $docId));
                return $ref;
            });
            return $col;
        };

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('set')->willReturnCallback(function (DocumentReference $ref, array $data) use (&$writtenDocs, $transaction) {
            $writtenDocs[$ref->path()] = $data;
            return $transaction;
        });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->willReturnCallback($makeCollection);
        $db->method('runTransaction')->willReturnCallback(fn (callable $fn) => $fn($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $authService = new FirebaseAuthService($firebaseAuth, $firestore);
        $this->app->instance(AdminAuthServiceInterface::class, $authService);

        $this->withHeader('Authorization', 'Bearer legacy-jwt')
            ->postJson('/api/auth/email/sync-verification', ['idToken' => 'legacy-jwt'])
            ->assertStatus(200)
            ->assertJsonPath('email_verified', true)
            ->assertJsonPath('redirect_to', '/shop/dashboard');

        $this->assertArrayHasKey('providers/201', $writtenDocs);
        $this->assertArrayHasKey('shops/201', $writtenDocs);
        $this->assertArrayNotHasKey('providers/legacy-shop-uid-201', $writtenDocs);
    }

    public function test_missing_local_file_returns_controlled_404_and_unverified_or_pending_resubmit_is_rejected(): void
    {
        Storage::fake('local');

        $this->bindTokenUsers([
            'admin-token' => [
                'id'              => 'admin-1',
                'name'            => 'Admin',
                'email'           => 'admin@mechmate.lk',
                'role'            => 'Administrator',
                'status'          => 'active',
                'approval_status' => 'active',
                'email_verified'  => true,
            ],
            'unverified-provider' => [
                'id'              => 'prov-unv',
                'provider_id'     => 'prov-unv',
                'name'            => 'Unverified',
                'email'           => 'unv@test.lk',
                'role'            => 'Shop Owner',
                'status'          => 'pending',
                'approval_status' => 'pending',
                'email_verified'  => false,
            ],
            'pending-provider' => [
                'id'              => 'prov-pend',
                'provider_id'     => 'prov-pend',
                'name'            => 'Pending',
                'email'           => 'pend@test.lk',
                'role'            => 'Shop Owner',
                'status'          => 'pending',
                'approval_status' => 'pending',
                'email_verified'  => true,
            ],
        ]);

        $mockProviderService = $this->createMock(ProviderServiceInterface::class);
        $mockProviderService->method('getProviderById')->willReturn([
            'id'             => 'prov-pend',
            'type'           => 'shop',
            'status'         => 'pending',
            'email_verified' => true,
            'documents'      => [],
        ]);
        $mockProviderService->method('getProviderDocument')->willReturn([
            'id'           => 'doc-missing',
            'storage_path' => 'provider-documents/prov-pend/nonexistent.pdf',
        ]);
        $mockProviderService->method('resubmitProviderApplication')
            ->willThrowException(new HttpException(422, 'Only rejected provider applications can be resubmitted.'));

        $this->app->instance(ProviderServiceInterface::class, $mockProviderService);

        // Missing local file on admin download returns 404
        $this->withHeader('Authorization', 'Bearer admin-token')
            ->getJson('/api/admin/providers/prov-pend/documents/doc-missing')
            ->assertStatus(404);

        // Unverified provider cannot upload documents
        $pdf = UploadedFile::fake()->create('br.pdf', 100, 'application/pdf');
        $this->withHeader('Authorization', 'Bearer unverified-provider')
            ->post('/api/provider/onboarding/documents', [
                'doc_type' => 'business_registration',
                'document' => $pdf,
            ], ['Accept' => 'application/json'])
            ->assertStatus(403);

        // Pending (non-rejected) provider cannot call resubmit
        $this->withHeader('Authorization', 'Bearer pending-provider')
            ->postJson('/api/provider/onboarding/resubmit')
            ->assertStatus(422);
    }

    public function test_admin_approval_requires_verified_email_and_mandatory_docs_and_rejection_requires_reason(): void
    {
        $this->bindTokenUsers([
            'admin-token' => [
                'id'              => 'admin-1',
                'name'            => 'Admin',
                'email'           => 'admin@mechmate.lk',
                'role'            => 'Administrator',
                'status'          => 'active',
                'approval_status' => 'active',
                'email_verified'  => true,
            ],
            'rejected-provider' => [
                'id'              => 'prov-2',
                'provider_id'     => 'prov-2',
                'name'            => 'Rejected Garage',
                'email'           => 'garage2@test.lk',
                'role'            => 'Service Centre Owner',
                'status'          => 'rejected',
                'approval_status' => 'rejected',
                'email_verified'  => true,
                'provider_type'   => 'garage',
            ],
        ]);

        $mockProviderService = $this->createMock(ProviderServiceInterface::class);
        $mockProviderService->method('getProviderById')->willReturn([
            'id'              => 'prov-2',
            'type'            => 'garage',
            'business_name'   => 'Rejected Garage',
            'status'          => 'rejected',
            'approval_status' => 'rejected',
            'email_verified'  => true,
        ]);
        $mockProviderService->method('approveProvider')->willReturnCallback(function (string $id) {
            if ($id === 'unverified-prov') {
                throw new HttpException(422, 'Provider email address must be verified before approval.');
            }
            if ($id === 'no-docs-prov') {
                throw new HttpException(422, 'Mandatory verification documents must be submitted before approval.');
            }
            return [
                'id'              => $id,
                'business_name'   => 'Eligible Shop',
                'status'          => 'approved',
                'approval_status' => 'approved',
            ];
        });
        $mockProviderService->method('rejectProvider')->willReturn([
            'id'               => 'prov-2',
            'business_name'    => 'Rejected Garage',
            'status'           => 'rejected',
            'approval_status'  => 'rejected',
            'rejection_reason' => 'Blurry BR certificate',
        ]);
        $mockProviderService->method('resubmitProviderApplication')->willReturn([
            'id'              => 'prov-2',
            'business_name'   => 'Rejected Garage',
            'status'          => 'pending',
            'approval_status' => 'pending',
        ]);

        $this->app->instance(ProviderServiceInterface::class, $mockProviderService);

        // Approval blocked if email unverified or mandatory docs missing
        $this->withHeader('Authorization', 'Bearer admin-token')
            ->postJson('/api/admin/providers/unverified-prov/approve')
            ->assertStatus(422);

        $this->withHeader('Authorization', 'Bearer admin-token')
            ->postJson('/api/admin/providers/no-docs-prov/approve')
            ->assertStatus(422);

        // Eligible approval succeeds
        $this->withHeader('Authorization', 'Bearer admin-token')
            ->postJson('/api/admin/providers/eligible-prov/approve')
            ->assertStatus(200)
            ->assertJsonPath('provider.status', 'approved');

        // Rejection requires reason
        $this->withHeader('Authorization', 'Bearer admin-token')
            ->postJson('/api/admin/providers/prov-2/reject', ['reason' => ''])
            ->assertStatus(422);

        $this->withHeader('Authorization', 'Bearer admin-token')
            ->postJson('/api/admin/providers/prov-2/reject', ['reason' => 'Blurry BR certificate'])
            ->assertStatus(200)
            ->assertJsonPath('provider.status', 'rejected');

        // Rejected provider cannot access operational garage APIs
        $this->withHeader('Authorization', 'Bearer rejected-provider')
            ->getJson('/api/garage/profile')
            ->assertStatus(403);

        // Rejected provider CAN resubmit application back to pending
        $this->withHeader('Authorization', 'Bearer rejected-provider')
            ->postJson('/api/provider/onboarding/resubmit')
            ->assertStatus(200)
            ->assertJsonPath('provider.status', 'pending');
    }
}
