<?php

namespace Tests\Unit;

use App\Services\Firebase\FirebaseVehicleOwnerProfileService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Transaction;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class FirebaseVehicleOwnerProfileServiceTest extends TestCase
{
    private function ownerContext(string $docId = '1042', string $uid = 'uid-vo-1042'): array
    {
        return [
            'user_doc_id'    => $docId,
            'firebase_uid'   => $uid,
            'email'          => 'kasun@test.local',
            'name'           => 'Kasun Perera',
            'role'           => 'Vehicle Owner',
            'status'         => 'active',
            'email_verified' => true,
        ];
    }

    private function mockFirestoreWithDocument(bool $exists, array $docData = [], ?DocumentReference $customRef = null): array
    {
        $snap = $this->createMock(DocumentSnapshot::class);
        $snap->method('exists')->willReturn($exists);
        $snap->method('data')->willReturn($docData);

        $docRef = $customRef ?? $this->createMock(DocumentReference::class);
        $docRef->method('id')->willReturn('1042');
        $docRef->method('snapshot')->willReturn($snap);

        $collection = $this->createMock(CollectionReference::class);
        $collection->method('document')->with('1042')->willReturn($docRef);

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->with('users')->willReturn($collection);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        return [$firestore, $client, $docRef, $snap];
    }

    public function test_missing_user_document_throws_404_without_fallback(): void
    {
        [$firestore] = $this->mockFirestoreWithDocument(false);
        $service = new FirebaseVehicleOwnerProfileService($firestore);

        try {
            $service->getProfile($this->ownerContext());
            $this->fail('Expected 404 HttpException for missing user document.');
        } catch (HttpException $e) {
            $this->assertSame(404, $e->getStatusCode());
        }
    }

    public function test_conflicting_uid_or_id_on_user_document_throws_403(): void
    {
        [$firestore] = $this->mockFirestoreWithDocument(true, [
            'id'           => '1042',
            'firebase_uid' => 'other-uid-999',
            'name'         => 'Other User',
        ]);
        $service = new FirebaseVehicleOwnerProfileService($firestore);

        try {
            $service->getProfile($this->ownerContext());
            $this->fail('Expected 403 HttpException for conflicting firebase_uid.');
        } catch (HttpException $e) {
            $this->assertSame(403, $e->getStatusCode());
        }
    }

    public function test_get_profile_uses_strict_allowlist_and_get_preferences_returns_defaults_without_writing(): void
    {
        [$firestore, , $docRef] = $this->mockFirestoreWithDocument(true, [
            'id'           => '1042',
            'firebase_uid' => 'uid-vo-1042',
            'name'         => 'Kasun Perera',
            'password'     => 'should-never-appear',
            'avatar'       => [
                'storage_path' => 'vehicle-owner-avatars/uid-vo-1042/secret.png',
                'updated_at'   => '2026-12-12T10:00:00+00:00',
            ],
        ]);
        $docRef->expects($this->never())->method('set');

        $service = new FirebaseVehicleOwnerProfileService($firestore);
        $profile = $service->getProfile($this->ownerContext());

        $this->assertArrayNotHasKey('password', $profile);
        $this->assertArrayNotHasKey('avatar', $profile);
        $this->assertTrue($profile['has_avatar']);

        $prefs = $service->getPreferences($this->ownerContext());
        $this->assertTrue($prefs['is_default']);
        $this->assertSame(FirebaseVehicleOwnerProfileService::DEFAULT_PREFERENCES, $prefs['preferences']);
    }

    public function test_update_avatar_metadata_runs_in_transaction_and_returns_superseded_path(): void
    {
        $snap = $this->createMock(DocumentSnapshot::class);
        $snap->method('exists')->willReturn(true);
        $snap->method('data')->willReturn([
            'id'           => '1042',
            'firebase_uid' => 'uid-vo-1042',
            'name'         => 'Kasun Perera',
            'avatar'       => ['storage_path' => 'vehicle-owner-avatars/uid-vo-1042/old.png'],
        ]);

        $docRef = $this->createMock(DocumentReference::class);
        $collection = $this->createMock(CollectionReference::class);
        $collection->method('document')->with('1042')->willReturn($docRef);

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('snapshot')->with($docRef)->willReturn($snap);
        $transaction->expects($this->once())->method('set');

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->with('users')->willReturn($collection);
        $client->method('runTransaction')->willReturnCallback(fn (callable $cb) => $cb($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        $service = new FirebaseVehicleOwnerProfileService($firestore);
        $result = $service->updateAvatarMetadata($this->ownerContext(), [
            'storage_path' => 'vehicle-owner-avatars/uid-vo-1042/new.png',
            'mime_type'    => 'image/png',
            'size_bytes'   => 120,
            'uploaded_at'  => '2026-12-12T10:10:00+00:00',
            'updated_at'   => '2026-12-12T10:10:00+00:00',
        ]);

        $this->assertSame('vehicle-owner-avatars/uid-vo-1042/old.png', $result['superseded_storage_path']);
        $this->assertTrue($result['profile']['has_avatar']);
    }
}
