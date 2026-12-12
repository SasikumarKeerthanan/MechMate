<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerDashboardServiceInterface;
use App\Services\Contracts\VehicleOwnerVehicleServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerActivityService;
use App\Services\Firebase\FirebaseVehicleOwnerDashboardService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Google\Cloud\Firestore\QuerySnapshot;
use Kreait\Firebase\Contract\Firestore;
use Tests\TestCase;

class VehicleOwnerDashboardTest extends TestCase
{
    private function bindAuthMock(): void
    {
        $mockAuth = $this->createMock(AdminAuthServiceInterface::class);
        $mockAuth->method('resolveSessionFromToken')
            ->willReturnCallback(function (string $token): ?array {
                return match ($token) {
                    'valid-vo-token' => [
                        'id'              => '1042',
                        'firebase_uid'    => 'uid-vo-1042',
                        'name'            => 'Kasun Perera',
                        'email'           => 'kasun@test.local',
                        'role'            => 'Vehicle Owner',
                        'status'          => 'active',
                        'approval_status' => 'active',
                        'email_verified'  => true,
                    ],
                    'unverified-vo-token' => [
                        'id'              => '1043',
                        'firebase_uid'    => 'uid-vo-1043',
                        'name'            => 'Unverified Owner',
                        'email'           => 'unverified@test.local',
                        'role'            => 'Vehicle Owner',
                        'status'          => 'active',
                        'approval_status' => 'active',
                        'email_verified'  => false,
                    ],
                    'shop-token' => [
                        'id'              => 'shop-1',
                        'firebase_uid'    => 'uid-shop-1',
                        'name'            => 'Shop Owner',
                        'email'           => 'shop@test.local',
                        'role'            => 'Shop Owner',
                        'status'          => 'approved',
                        'approval_status' => 'approved',
                        'email_verified'  => true,
                    ],
                    default => null,
                };
            });

        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
    }

    public function test_dashboard_endpoints_enforce_auth_role_and_email_verification(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/dashboard')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/dashboard/recent-activities')->assertStatus(401);

        $this->withHeaders(['Authorization' => 'Bearer unverified-vo-token'])
            ->getJson('/api/vehicle-owner/dashboard')
            ->assertStatus(403);

        $this->withHeaders(['Authorization' => 'Bearer shop-token'])
            ->getJson('/api/vehicle-owner/dashboard')
            ->assertStatus(403);
    }

    public function test_dashboard_recent_activities_validates_limit_and_returns_payload(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerDashboardServiceInterface::class);
        $mockService->method('getSummary')->willReturn([
            'owner'             => ['name' => 'Kasun Perera', 'email' => 'kasun@test.local'],
            'vehicles'          => ['total_active' => 2, 'default_vehicle' => ['id' => 'veh-1'], 'is_bounded' => false],
            'mechanic_requests' => ['active_count' => 0, 'total_count' => 0, 'is_bounded' => false],
            'service_bookings'  => ['upcoming_count' => 0, 'pending_count' => 0, 'confirmed_count' => 0, 'total_count' => 0, 'is_bounded' => false],
            'diagnoses'         => ['eligible_count' => 0, 'completed_count' => 0, 'is_bounded' => false],
            'reviews'           => ['active_count' => 0, 'pending_count' => 0, 'published_count' => 0, 'is_bounded' => false],
            'inquiries'         => ['total_count' => 0, 'pending_count' => 0, 'replied_count' => 0, 'closed_count' => 0, 'unread_count' => null, 'unread_available' => false, 'is_bounded' => false],
            'support_tickets'   => ['open_count' => 0, 'in_progress_count' => 0, 'awaiting_response_count' => 0, 'resolved_count' => 0, 'closed_count' => 0, 'is_bounded' => false],
            'recommendations'   => ['available' => false, 'source' => 'pending_phases_14_16', 'reason' => 'Pending Phases 14–16.', 'items' => []],
            'notifications'     => ['available' => false, 'unread_count' => null, 'reason' => 'Pending Phase 18.'],
        ]);
        $mockService->method('getRecentActivities')->with($this->anything(), 5)->willReturn([
            'items' => [[
                'activity_type'     => 'vehicle',
                'activity_id'       => 'veh-1',
                'title'             => 'Toyota Axio',
                'description'       => 'Default registered vehicle',
                'timestamp'         => '2026-12-12T10:00:00Z',
                'status'            => 'Default',
                'navigation_target' => '/vehicle-owner/my-vehicles',
            ]],
        ]);

        $this->app->instance(VehicleOwnerDashboardServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/dashboard/recent-activities?limit=100')
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/dashboard')
            ->assertStatus(200)
            ->assertJsonPath('dashboard.vehicles.total_active', 2)
            ->assertJsonPath('dashboard.recommendations.available', false)
            ->assertJsonPath('dashboard.notifications.available', false);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/dashboard/recent-activities?limit=5')
            ->assertStatus(200)
            ->assertJsonPath('items.0.activity_id', 'veh-1');
    }

    public function test_dashboard_service_excludes_non_customer_diagnoses_and_removed_reviews_and_orders_activities(): void
    {
        $ownerContext = [
            'firebase_uid' => 'uid-vo-1042',
            'user_doc_id'  => '1042',
            'name'         => 'Kasun Perera',
            'email'        => 'kasun@test.local',
        ];

        $vehicleService = $this->createMock(VehicleOwnerVehicleServiceInterface::class);
        $vehicleService->method('listVehicles')->willReturn([
            ['id' => 'veh-1', 'brand' => 'Toyota', 'model' => 'Axio', 'is_default' => true, 'created_at' => '2026-12-10T08:00:00+05:30'],
        ]);

        $makeSnap = function (string $id, array $data): DocumentSnapshot {
            $s = $this->createMock(DocumentSnapshot::class);
            $s->method('exists')->willReturn(true);
            $s->method('id')->willReturn($id);
            $s->method('data')->willReturn($data);
            return $s;
        };

        $collectionsData = [
            'diagnosis_logs' => [
                $makeSnap('diag-admin', ['id' => 'diag-admin', 'owner_uid' => 'uid-vo-1042', 'owner_id' => '1042', 'record_type' => 'monitoring']),
                $makeSnap('diag-cust', ['id' => 'diag-cust', 'owner_uid' => 'uid-vo-1042', 'owner_id' => '1042', 'record_type' => 'customer_diagnosis', 'processing_status' => 'completed', 'symptom_description' => 'Brake squeal', 'created_at' => '2026-12-12T09:00:00+05:30']),
            ],
            'reviews' => [
                $makeSnap('rev-removed', ['id' => 'rev-removed', 'owner_uid' => 'uid-vo-1042', 'owner_id' => '1042', 'status' => 'removed', 'created_at' => '2026-12-12T11:00:00+05:30']),
                $makeSnap('rev-pending', ['id' => 'rev-pending', 'owner_uid' => 'uid-vo-1042', 'owner_id' => '1042', 'status' => 'pending', 'target_name' => 'Auto Care', 'title' => 'Good', 'created_at' => '2026-12-11T10:00:00+05:30']),
            ],
            'service_bookings' => [
                $makeSnap('bk-1', ['id' => 'bk-1', 'owner_uid' => 'uid-vo-1042', 'owner_id' => '1042', 'status' => 'pending', 'created_at' => '2026-12-12T10:00:00+05:30']),
                $makeSnap('bk-2', ['id' => 'bk-2', 'owner_uid' => 'uid-vo-1042', 'owner_id' => '1042', 'status' => 'cancelled', 'created_at' => '2026-12-09T10:00:00+05:30']),
            ],
        ];

        $client = $this->createMock(FirestoreClient::class);
        $client->method('collection')->willReturnCallback(function (string $name) use ($collectionsData) {
            $docs = $collectionsData[$name] ?? [];
            $qSnap = $this->createMock(QuerySnapshot::class);
            $qSnap->method('getIterator')->willReturn(new \ArrayIterator($docs));
            $query = $this->createMock(Query::class);
            $query->method('where')->willReturnSelf();
            $query->method('limit')->willReturnSelf();
            $query->method('documents')->willReturn($qSnap);
            $col = $this->createMock(CollectionReference::class);
            $col->method('where')->willReturn($query);
            return $col;
        });

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($client);

        $service = new FirebaseVehicleOwnerDashboardService($firestore, $vehicleService);
        $summary = $service->getSummary($ownerContext);

        $this->assertSame(1, $summary['vehicles']['total_active']);
        $this->assertSame(1, $summary['diagnoses']['eligible_count']);
        $this->assertSame(1, $summary['reviews']['active_count']);
        $this->assertSame(1, $summary['reviews']['pending_count']);
        $this->assertSame(1, $summary['service_bookings']['upcoming_count']);
        $this->assertSame(1, $summary['service_bookings']['pending_count']);
        $this->assertSame(0, $summary['service_bookings']['confirmed_count']);
        $this->assertNull($summary['inquiries']['unread_count']);
        $this->assertFalse($summary['recommendations']['available']);
        $this->assertFalse($summary['notifications']['available']);

        $recent = $service->getRecentActivities($ownerContext, 10)['items'];
        // Removed review and monitoring log excluded; sorted descending by timestamp
        $ids = array_column($recent, 'activity_id');
        $this->assertNotContains('rev-removed', $ids);
        $this->assertNotContains('diag-admin', $ids);
        $this->assertSame('bk-1', $ids[0]);
        $this->assertSame('diag-cust', $ids[1]);
    }

    public function test_vo93_fractional_second_asia_colombo_date_boundary(): void
    {
        $service = new FirebaseVehicleOwnerActivityService($this->createMock(Firestore::class));
        $ref = new \ReflectionMethod($service, 'matchesDateRange');
        $ref->setAccessible(true);

        $this->assertTrue($ref->invoke($service, '2026-12-12T23:59:59.999999+05:30', '2026-12-12', '2026-12-12'));
        $this->assertFalse($ref->invoke($service, '2026-12-13T00:00:00+05:30', '2026-12-12', '2026-12-12'));
    }
}
