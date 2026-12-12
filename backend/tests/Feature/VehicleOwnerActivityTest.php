<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerActivityServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerActivityService;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerActivityTest extends TestCase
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
                    'garage-token' => [
                        'id'              => 'garage-1',
                        'firebase_uid'    => 'uid-garage-1',
                        'name'            => 'Garage Owner',
                        'email'           => 'garage@test.local',
                        'role'            => 'Service Centre Owner',
                        'status'          => 'approved',
                        'approval_status' => 'approved',
                        'email_verified'  => true,
                    ],
                    default => null,
                };
            });

        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
    }

    public function test_activity_endpoints_enforce_auth_role_and_email_verification(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/diagnoses')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/diagnoses/d-1')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/service-bookings')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/service-bookings/b-1')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/mechanic-requests')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/mechanic-requests/r-1')->assertStatus(401);

        $this->withHeaders(['Authorization' => 'Bearer unverified-vo-token'])
            ->getJson('/api/vehicle-owner/diagnoses')
            ->assertStatus(403);

        $this->withHeaders(['Authorization' => 'Bearer garage-token'])
            ->getJson('/api/vehicle-owner/service-bookings')
            ->assertStatus(403);
    }

    public function test_activity_filter_and_date_range_validation(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerActivityServiceInterface::class);
        $mockService->expects($this->never())->method('listDiagnoses');
        $mockService->expects($this->never())->method('listServiceBookings');
        $mockService->expects($this->never())->method('listMechanicRequests');
        $this->app->instance(VehicleOwnerActivityServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/diagnoses?from_date=2026-12-10&to_date=2026-12-01')
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/service-bookings?status=invalid_status')
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/mechanic-requests?group=invalid_group')
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/diagnoses?limit=100')
            ->assertStatus(422);
    }

    public function test_canonical_status_normalization_handles_legacy_and_unknown_values(): void
    {
        $this->assertSame('pending', FirebaseVehicleOwnerActivityService::normalizeBookingStatus('Pending'));
        $this->assertSame('confirmed', FirebaseVehicleOwnerActivityService::normalizeBookingStatus('approved'));
        $this->assertSame('reschedule_pending', FirebaseVehicleOwnerActivityService::normalizeBookingStatus('Rescheduling Requested'));
        $this->assertSame('unknown', FirebaseVehicleOwnerActivityService::normalizeBookingStatus('weird_state'));

        $this->assertSame('pending', FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus('Submitted'));
        $this->assertSame('accepted', FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus('Mechanic Assigned'));
        $this->assertSame('en_route', FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus('Mechanic En Route'));
        $this->assertSame('completed', FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus('Completed'));
        $this->assertSame('unknown', FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus(''));
    }

    public function test_activity_endpoints_return_expected_history_and_404_for_missing_or_cross_owner(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerActivityServiceInterface::class);
        $mockService->method('listDiagnoses')->willReturn([
            'items' => [[
                'id'                   => 'diag-1',
                'vehicle_id'           => 'veh-1',
                'vehicle_context_type' => 'registered',
                'vehicle_snapshot'     => ['brand' => 'Toyota', 'model' => 'Axio', 'year' => 2016],
                'symptom_description'  => 'Knocking noise on front wheel',
                'severity'             => 'High',
                'processing_status'    => 'completed',
                'created_at'           => '2026-12-10T10:00:00Z',
            ]],
            'next_cursor'          => null,
            'search_coverage_note' => 'Bounded owner-scoped retrieval.',
        ]);
        $mockService->method('getDiagnosis')->with($this->anything(), 'diag-1')->willReturn([
            'id'                  => 'diag-1',
            'processing_status'   => 'completed',
            'symptom_description' => 'Knocking noise on front wheel',
        ]);
        $mockService->method('listServiceBookings')->willReturn([
            'items' => [[
                'id'               => 'bk-1',
                'reference_no'     => 'BK-1001',
                'status'           => 'completed',
                'status_label'     => 'Completed',
                'preferred_date'   => '2026-12-01',
                'confirmed_date'   => '2026-12-01',
                'review_eligibility' => [
                    'activity_type' => 'service_booking',
                    'activity_id'   => 'bk-1',
                    'eligible'      => true,
                ],
            ]],
            'next_cursor'          => null,
            'search_coverage_note' => 'Bounded owner-scoped retrieval.',
        ]);
        $mockService->method('getServiceBooking')->with($this->anything(), 'other-bk')
            ->willThrowException(new HttpException(403, 'You do not have permission to access this record.'));
        $mockService->method('listMechanicRequests')->willReturn([
            'items'                => [],
            'next_cursor'          => null,
            'search_coverage_note' => 'Bounded owner-scoped retrieval.',
        ]);
        $mockService->method('getMechanicRequest')->with($this->anything(), 'missing-req')
            ->willThrowException(new HttpException(404, 'Record not found.'));

        $this->app->instance(VehicleOwnerActivityServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/diagnoses')
            ->assertStatus(200)
            ->assertJsonPath('items.0.id', 'diag-1')
            ->assertJsonPath('items.0.processing_status', 'completed');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/diagnoses/diag-1')
            ->assertStatus(200)
            ->assertJsonPath('diagnosis.id', 'diag-1');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/service-bookings')
            ->assertStatus(200)
            ->assertJsonPath('items.0.review_eligibility.eligible', true);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/service-bookings/other-bk')
            ->assertStatus(403);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/mechanic-requests')
            ->assertStatus(200)
            ->assertJsonCount(0, 'items');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/mechanic-requests/missing-req')
            ->assertStatus(404);
    }
}
