<?php

namespace Tests\Unit;

use App\Services\Firebase\FirebaseVehicleOwnerVehicleService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Google\Cloud\Firestore\QuerySnapshot;
use Google\Cloud\Firestore\Transaction;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class FirebaseVehicleOwnerVehicleServiceTest extends TestCase
{
    private function ownerContext(): array
    {
        return [
            'user_doc_id'    => '1042',
            'firebase_uid'   => 'uid-vo-1042',
            'email'          => 'kasun@test.local',
            'name'           => 'Kasun Perera',
            'role'           => 'Vehicle Owner',
            'status'         => 'active',
            'email_verified' => true,
        ];
    }

    public function test_get_vehicle_rejects_missing_and_cross_owner_documents(): void
    {
        $missingSnap = $this->createMock(DocumentSnapshot::class);
        $missingSnap->method('exists')->willReturn(false);
        $missingRef = $this->createMock(DocumentReference::class);
        $missingRef->method('snapshot')->willReturn($missingSnap);

        $otherSnap = $this->createMock(DocumentSnapshot::class);
        $otherSnap->method('exists')->willReturn(true);
        $otherSnap->method('data')->willReturn(['id' => 'veh_other', 'owner_uid' => 'other-uid']);
        $otherRef = $this->createMock(DocumentReference::class);
        $otherRef->method('snapshot')->willReturn($otherSnap);

        $vehiclesCol = $this->createMock(CollectionReference::class);
        $vehiclesCol->method('document')->willReturnCallback(fn (string $id) => $id === 'missing' ? $missingRef : $otherRef);

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->with('vehicles')->willReturn($vehiclesCol);
        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        $service = new FirebaseVehicleOwnerVehicleService($firestore);

        try {
            $service->getVehicle($this->ownerContext(), 'missing');
            $this->fail('Expected 404 for missing vehicle.');
        } catch (HttpException $e) {
            $this->assertSame(404, $e->getStatusCode());
        }

        try {
            $service->getVehicle($this->ownerContext(), 'veh_other');
            $this->fail('Expected 403 for cross-owner vehicle.');
        } catch (HttpException $e) {
            $this->assertSame(403, $e->getStatusCode());
        }
    }

    public function test_create_first_vehicle_sets_default_and_updates_user_pointer_in_transaction(): void
    {
        $emptyQuerySnap = $this->createMock(QuerySnapshot::class);
        $emptyQuerySnap->method('getIterator')->willReturn(new \ArrayIterator([]));
        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn($emptyQuerySnap);

        $userSnap = $this->createMock(DocumentSnapshot::class);
        $userSnap->method('exists')->willReturn(true);
        $userRef = $this->createMock(DocumentReference::class);

        $newVehRef = $this->createMock(DocumentReference::class);

        $vehiclesCol = $this->createMock(CollectionReference::class);
        $vehiclesCol->method('where')->with('owner_uid', '=', 'uid-vo-1042')->willReturn($query);
        $vehiclesCol->method('document')->willReturn($newVehRef);

        $usersCol = $this->createMock(CollectionReference::class);
        $usersCol->method('document')->with('1042')->willReturn($userRef);

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('snapshot')->with($userRef)->willReturn($userSnap);
        $transaction->expects($this->exactly(2))->method('set');

        $emptyQuerySnap = $this->createMock(QuerySnapshot::class);
        $emptyQuerySnap->method('getIterator')->willReturn(new \ArrayIterator([]));
        $emptyQuery = $this->createMock(Query::class);
        $emptyQuery->method('where')->willReturnSelf();
        $emptyQuery->method('limit')->willReturnSelf();
        $emptyQuery->method('documents')->willReturn($emptyQuerySnap);
        $emptyCol = $this->createMock(CollectionReference::class);
        $emptyCol->method('where')->willReturn($emptyQuery);

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->willReturnCallback(function (string $name) use ($usersCol, $vehiclesCol, $emptyCol) {
            return match ($name) {
                'users'    => $usersCol,
                'vehicles' => $vehiclesCol,
                default    => $emptyCol,
            };
        });
        $client->method('runTransaction')->willReturnCallback(fn (callable $cb) => $cb($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        $service = new FirebaseVehicleOwnerVehicleService($firestore);
        $created = $service->createVehicle($this->ownerContext(), [
            'vehicle_type'      => 'Car',
            'brand'             => 'Toyota',
            'model'             => 'Corolla Axio',
            'year'              => 2018,
            'fuel_type'         => 'Petrol',
            'transmission_type' => 'Automatic',
            'is_default'        => false, // First vehicle must still become default
        ]);

        $this->assertTrue($created['is_default']);
        $this->assertStringStartsWith('veh_', $created['id']);
    }

    public function test_delete_default_vehicle_promotes_next_vehicle_atomically(): void
    {
        $doc1 = $this->createMock(DocumentSnapshot::class);
        $doc1->method('exists')->willReturn(true);
        $doc1->method('id')->willReturn('veh_1');
        $doc1->method('data')->willReturn(['id' => 'veh_1', 'owner_uid' => 'uid-vo-1042', 'is_default' => true]);

        $doc2 = $this->createMock(DocumentSnapshot::class);
        $doc2->method('exists')->willReturn(true);
        $doc2->method('id')->willReturn('veh_2');
        $doc2->method('data')->willReturn(['id' => 'veh_2', 'owner_uid' => 'uid-vo-1042', 'is_default' => false]);

        $querySnap = $this->createMock(QuerySnapshot::class);
        $querySnap->method('getIterator')->willReturn(new \ArrayIterator([$doc1, $doc2]));
        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn($querySnap);

        $ref1 = $this->createMock(DocumentReference::class);
        $ref2 = $this->createMock(DocumentReference::class);
        $userRef = $this->createMock(DocumentReference::class);

        $vehiclesCol = $this->createMock(CollectionReference::class);
        $vehiclesCol->method('where')->willReturn($query);
        $vehiclesCol->method('document')->willReturnCallback(fn (string $id) => $id === 'veh_1' ? $ref1 : $ref2);

        $usersCol = $this->createMock(CollectionReference::class);
        $usersCol->method('document')->with('1042')->willReturn($userRef);

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('snapshot')->willReturnCallback(fn ($r) => $r === $ref1 ? $doc1 : $doc2);
        $transaction->expects($this->exactly(2))->method('set'); // promote veh_2 + update user default_vehicle_id
        $transaction->expects($this->once())->method('delete')->with($ref1);

        $emptyQuerySnap = $this->createMock(QuerySnapshot::class);
        $emptyQuerySnap->method('getIterator')->willReturn(new \ArrayIterator([]));
        $emptyQuery = $this->createMock(Query::class);
        $emptyQuery->method('where')->willReturnSelf();
        $emptyQuery->method('limit')->willReturnSelf();
        $emptyQuery->method('documents')->willReturn($emptyQuerySnap);
        $emptyCol = $this->createMock(CollectionReference::class);
        $emptyCol->method('where')->willReturn($emptyQuery);

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->willReturnCallback(function (string $name) use ($usersCol, $vehiclesCol, $emptyCol) {
            return match ($name) {
                'users'    => $usersCol,
                'vehicles' => $vehiclesCol,
                default    => $emptyCol,
            };
        });
        $client->method('runTransaction')->willReturnCallback(fn (callable $cb) => $cb($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        $service = new FirebaseVehicleOwnerVehicleService($firestore);
        $result = $service->deleteVehicle($this->ownerContext(), 'veh_1');

        $this->assertTrue($result['deleted']);
        $this->assertSame('veh_2', $result['replacement_default_id']);
    }

    public function test_delete_vehicle_with_historical_activity_archives_instead_of_deleting(): void
    {
        $doc1 = $this->createMock(DocumentSnapshot::class);
        $doc1->method('exists')->willReturn(true);
        $doc1->method('id')->willReturn('veh_1');
        $doc1->method('data')->willReturn(['id' => 'veh_1', 'owner_uid' => 'uid-vo-1042', 'is_default' => false]);

        $diagDoc = $this->createMock(DocumentSnapshot::class);
        $diagDoc->method('exists')->willReturn(true);
        $diagDoc->method('id')->willReturn('diag-1');
        $diagDoc->method('data')->willReturn(['id' => 'diag-1', 'owner_uid' => 'uid-vo-1042', 'vehicle_id' => 'veh_1']);

        $vehSnap = $this->createMock(QuerySnapshot::class);
        $vehSnap->method('getIterator')->willReturn(new \ArrayIterator([$doc1]));
        $vehQuery = $this->createMock(Query::class);
        $vehQuery->method('limit')->willReturnSelf();
        $vehQuery->method('documents')->willReturn($vehSnap);

        $diagSnap = $this->createMock(QuerySnapshot::class);
        $diagSnap->method('getIterator')->willReturn(new \ArrayIterator([$diagDoc]));
        $diagQuery = $this->createMock(Query::class);
        $diagQuery->method('where')->willReturnSelf();
        $diagQuery->method('limit')->willReturnSelf();
        $diagQuery->method('documents')->willReturn($diagSnap);

        $emptySnap = $this->createMock(QuerySnapshot::class);
        $emptySnap->method('getIterator')->willReturn(new \ArrayIterator([]));
        $emptyQuery = $this->createMock(Query::class);
        $emptyQuery->method('where')->willReturnSelf();
        $emptyQuery->method('limit')->willReturnSelf();
        $emptyQuery->method('documents')->willReturn($emptySnap);

        $ref1 = $this->createMock(DocumentReference::class);
        $userRef = $this->createMock(DocumentReference::class);

        $vehiclesCol = $this->createMock(CollectionReference::class);
        $vehiclesCol->method('where')->willReturn($vehQuery);
        $vehiclesCol->method('document')->with('veh_1')->willReturn($ref1);

        $usersCol = $this->createMock(CollectionReference::class);
        $usersCol->method('document')->with('1042')->willReturn($userRef);

        $diagCol = $this->createMock(CollectionReference::class);
        $diagCol->method('where')->willReturn($diagQuery);

        $emptyCol = $this->createMock(CollectionReference::class);
        $emptyCol->method('where')->willReturn($emptyQuery);

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('snapshot')->willReturn($doc1);
        $transaction->expects($this->once())->method('set')->with($ref1, $this->arrayHasKey('is_archived'), ['merge' => true]);
        $transaction->expects($this->never())->method('delete');

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->willReturnCallback(function (string $name) use ($usersCol, $vehiclesCol, $diagCol, $emptyCol) {
            return match ($name) {
                'users'          => $usersCol,
                'vehicles'       => $vehiclesCol,
                'diagnosis_logs' => $diagCol,
                default          => $emptyCol,
            };
        });
        $client->method('runTransaction')->willReturnCallback(fn (callable $cb) => $cb($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        $service = new FirebaseVehicleOwnerVehicleService($firestore);
        $result = $service->deleteVehicle($this->ownerContext(), 'veh_1');

        $this->assertFalse($result['deleted']);
        $this->assertTrue($result['archived']);
    }

    public function test_vehicle_combination_validation(): void
    {
        $this->assertTrue(FirebaseVehicleOwnerVehicleService::isValidVehicleCombination('Car', 'Toyota', 'Corolla Axio'));
        $this->assertFalse(FirebaseVehicleOwnerVehicleService::isValidVehicleCombination('Motorbike', 'Toyota', 'Corolla Axio'));
        $this->assertFalse(FirebaseVehicleOwnerVehicleService::isValidVehicleCombination('Car', 'Toyota', 'Vezel'));
    }
}
