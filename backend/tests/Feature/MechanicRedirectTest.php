<?php

namespace Tests\Feature;

use App\Services\Firebase\FirebaseAuthService;
use App\Services\Firebase\FirebaseProviderService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Google\Cloud\Firestore\QuerySnapshot;
use Google\Cloud\Firestore\Transaction;
use Illuminate\Support\Facades\Storage;
use Kreait\Firebase\Contract\Auth as FirebaseAuthContract;
use Kreait\Firebase\Contract\Firestore;
use Lcobucci\JWT\Token\DataSet;
use Lcobucci\JWT\UnencryptedToken;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class MechanicRedirectTest extends TestCase
{
    public function test_compute_redirect_target_routes_approved_verified_mechanic_to_dashboard(): void
    {
        $service = new FirebaseAuthService(
            $this->createMock(FirebaseAuthContract::class),
            $this->createMock(Firestore::class)
        );

        $ref = new \ReflectionMethod($service, 'computeRedirectTarget');
        $ref->setAccessible(true);

        $this->assertSame('/mechanic/dashboard', $ref->invoke($service, [
            'role'           => 'Mechanic',
            'email_verified' => true,
        ], true));

        $this->assertSame('/provider/status', $ref->invoke($service, [
            'role'           => 'Mechanic',
            'email_verified' => true,
        ], false));

        $this->assertSame('/verify-email', $ref->invoke($service, [
            'role'           => 'Mechanic',
            'email_verified' => false,
        ], true));

        $this->assertSame('/shop/dashboard', $ref->invoke($service, ['role' => 'Shop Owner', 'email_verified' => true], true));
        $this->assertSame('/garage/dashboard', $ref->invoke($service, ['role' => 'Service Centre Owner', 'email_verified' => true], true));
        $this->assertSame('/vehicle-owner/dashboard', $ref->invoke($service, ['role' => 'Vehicle Owner', 'email_verified' => true], false));
        $this->assertSame('/admin/dashboard', $ref->invoke($service, ['role' => 'Administrator', 'email_verified' => true], false));
    }

    private function mockTokenVerifier(string $uid, string $email, bool $verified): FirebaseAuthContract
    {
        $claims = new DataSet([
            'sub'            => $uid,
            'email'          => $email,
            'email_verified' => $verified,
            'name'           => 'Nimal Mechanic',
        ], '');

        $token = $this->createMock(UnencryptedToken::class);
        $token->method('claims')->willReturn($claims);

        $auth = $this->createMock(FirebaseAuthContract::class);
        $auth->method('verifyIdToken')->willReturn($token);

        return $auth;
    }

    private function makeFirestoreMock(?array $userData, ?array $providerData): Firestore
    {
        $buildCol = function (?array $data, string $id): CollectionReference {
            $snap = $this->createMock(DocumentSnapshot::class);
            $snap->method('exists')->willReturn($data !== null);
            $snap->method('id')->willReturn($id);
            $snap->method('data')->willReturn($data ?? []);

            $qSnap = $this->createMock(QuerySnapshot::class);
            $qSnap->method('getIterator')->willReturn(new \ArrayIterator($data !== null ? [$snap] : []));

            $query = $this->createMock(Query::class);
            $query->method('limit')->willReturnSelf();
            $query->method('documents')->willReturn($qSnap);

            $docRef = $this->createMock(DocumentReference::class);
            $docRef->method('snapshot')->willReturn($snap);

            $col = $this->createMock(CollectionReference::class);
            $col->method('where')->willReturn($query);
            $col->method('document')->willReturn($docRef);

            return $col;
        };

        $usersCol = $buildCol($userData, 'uid-mech-1');
        $provCol = $buildCol($providerData, 'uid-mech-1');

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->willReturnCallback(fn (string $name) => $name === 'users' ? $usersCol : $provCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        return $firestore;
    }

    public function test_login_with_firebase_token_routes_approved_mechanic_including_empty_approval_and_dual_docs(): void
    {
        $auth = $this->mockTokenVerifier('uid-mech-1', 'mech@test.local', true);

        // Case 1: provider-only doc with status=approved and empty approval_status
        $firestore1 = $this->makeFirestoreMock(null, [
            'id'              => 'uid-mech-1',
            'firebase_uid'    => 'uid-mech-1',
            'type'            => 'mechanic',
            'owner_name'      => 'Nimal',
            'status'          => 'approved',
            'approval_status' => '',
            'email_verified'  => true,
        ]);
        $svc1 = new FirebaseAuthService($auth, $firestore1);
        $res1 = $svc1->loginWithFirebaseToken('fake-token', 'provider');
        $this->assertSame('Mechanic', $res1['user']['role']);
        $this->assertSame('approved', $res1['user']['approval_status']);
        $this->assertSame('/mechanic/dashboard', $res1['redirect_to']);

        // Case 2: dual users (stale pending) + providers (approved) doc
        $firestore2 = $this->makeFirestoreMock(
            ['id' => 'uid-mech-1', 'firebase_uid' => 'uid-mech-1', 'role' => 'Mechanic', 'status' => 'pending', 'approval_status' => 'pending'],
            ['id' => 'uid-mech-1', 'firebase_uid' => 'uid-mech-1', 'type' => 'mechanic', 'status' => 'approved', 'approval_status' => 'approved']
        );
        $svc2 = new FirebaseAuthService($auth, $firestore2);
        $res2 = $svc2->loginWithFirebaseToken('fake-token', 'provider');
        $this->assertSame('/mechanic/dashboard', $res2['redirect_to']);

        // Case 3: pending mechanic stays on /provider/status
        $firestore3 = $this->makeFirestoreMock(null, [
            'id'              => 'uid-mech-1',
            'firebase_uid'    => 'uid-mech-1',
            'type'            => 'mechanic',
            'status'          => 'pending',
            'approval_status' => 'pending',
        ]);
        $svc3 = new FirebaseAuthService($auth, $firestore3);
        $res3 = $svc3->loginWithFirebaseToken('fake-token', 'provider');
        $this->assertSame('/provider/status', $res3['redirect_to']);

        // Case 4: suspended mechanic throws 403
        $firestore4 = $this->makeFirestoreMock(null, [
            'id'              => 'uid-mech-1',
            'firebase_uid'    => 'uid-mech-1',
            'type'            => 'mechanic',
            'status'          => 'suspended',
            'approval_status' => 'approved',
        ]);
        $svc4 = new FirebaseAuthService($auth, $firestore4);
        $this->expectException(HttpException::class);
        $svc4->loginWithFirebaseToken('fake-token', 'provider');
    }

    public function test_provider_approval_and_status_updates_synchronize_both_status_and_approval_status_atomically(): void
    {
        Storage::fake('local');
        Storage::disk('local')->put('provider_documents/mech-uid-9/id.pdf', 'dummy-pdf');

        $writtenPayloads = [];
        $providerData = [
            'id'                        => 'mech-uid-9',
            'firebase_uid'              => 'mech-uid-9',
            'type'                      => 'mechanic',
            'business_name'             => 'Nugegoda Mechanic',
            'email'                     => 'mech9@test.local',
            'status'                    => 'pending',
            'approval_status'           => 'pending',
            'email_verified'            => true,
            'email_verification_status' => 'verified',
            'documents'                 => [
                ['id' => 'doc-1', 'doc_type' => 'identity_verification', 'storage_path' => 'provider_documents/mech-uid-9/id.pdf'],
            ],
        ];

        $provSnap = $this->createMock(DocumentSnapshot::class);
        $provSnap->method('exists')->willReturn(true);
        $provSnap->method('id')->willReturn('mech-uid-9');
        $provSnap->method('data')->willReturnCallback(function () use (&$providerData) {
            return $providerData;
        });

        $missingSnap = $this->createMock(DocumentSnapshot::class);
        $missingSnap->method('exists')->willReturn(false);
        $missingSnap->method('data')->willReturn([]);

        $provRef = $this->createMock(DocumentReference::class);
        $provRef->method('id')->willReturn('mech-uid-9');
        $provRef->method('snapshot')->willReturn($provSnap);

        $userRef = $this->createMock(DocumentReference::class);
        $userRef->method('snapshot')->willReturn($missingSnap);

        $provCol = $this->createMock(CollectionReference::class);
        $provCol->method('document')->willReturn($provRef);
        $usersCol = $this->createMock(CollectionReference::class);
        $usersCol->method('document')->willReturn($userRef);

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('snapshot')->willReturn($missingSnap);
        $transaction->method('set')->willReturnCallback(function ($ref, array $payload) use (&$writtenPayloads, &$providerData) {
            $writtenPayloads[] = $payload;
            $providerData = array_merge($providerData, $payload);
        });

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->willReturnCallback(fn (string $name) => $name === 'providers' ? $provCol : $usersCol);
        $client->method('runTransaction')->willReturnCallback(fn (callable $cb) => $cb($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        $service = new FirebaseProviderService($firestore);

        $approved = $service->approveProvider('mech-uid-9');
        $this->assertSame('approved', $approved['status']);
        $this->assertSame('approved', $approved['approval_status']);

        $suspended = $service->updateProviderStatus('mech-uid-9', 'suspended');
        $this->assertSame('suspended', $suspended['status']);
        $this->assertSame('suspended', $suspended['approval_status']);

        $reactivated = $service->updateProviderStatus('mech-uid-9', 'active');
        $this->assertSame('active', $reactivated['status']);
        $this->assertSame('approved', $reactivated['approval_status']);

        $rejected = $service->rejectProvider('mech-uid-9', 'Document scan is unclear.');
        $this->assertSame('rejected', $rejected['status']);
        $this->assertSame('rejected', $rejected['approval_status']);
        $this->assertCount(4, $writtenPayloads);
    }
}
