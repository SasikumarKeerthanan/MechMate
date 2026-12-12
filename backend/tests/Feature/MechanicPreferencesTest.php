<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\MechanicPreferencesServiceInterface;
use App\Services\Firebase\FirebaseMechanicPreferencesService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Kreait\Firebase\Contract\Firestore;
use Tests\TestCase;

class MechanicPreferencesTest extends TestCase
{
    private function bindSession(array $sessionUser): void
    {
        $mock = $this->createMock(AdminAuthServiceInterface::class);
        $mock->method('resolveSessionFromToken')->willReturn($sessionUser);
        $this->app->instance(AdminAuthServiceInterface::class, $mock);
    }

    private function mechanicUser(array $overrides = []): array
    {
        return array_merge([
            'id'              => 'uid-mech-1',
            'provider_id'     => 'prov-mech-1',
            'firebase_uid'    => 'uid-mech-1',
            'email'           => 'mechanic@example.com',
            'name'            => 'Roshan Perera',
            'role'            => 'Mechanic',
            'provider_type'   => 'mechanic',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ], $overrides);
    }

    private function makeValidSchedule(): array
    {
        $days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        return array_map(fn ($day) => $day === 'Sunday'
            ? ['day' => $day, 'enabled' => false, 'open_time' => '', 'close_time' => '']
            : ['day' => $day, 'enabled' => true, 'open_time' => '08:00', 'close_time' => '18:00'], $days);
    }

    public function test_preferences_routes_enforce_auth_role_and_approval(): void
    {
        $this->getJson('/api/mechanic/preferences')->assertStatus(401);
        $this->patchJson('/api/mechanic/availability', ['availability' => 'available'])->assertStatus(401);

        $this->bindSession($this->mechanicUser(['role' => 'Vehicle Owner']));
        $this->withToken('valid-token')->getJson('/api/mechanic/working-hours')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['status' => 'suspended']));
        $this->withToken('valid-token')->getJson('/api/mechanic/service-areas')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['approval_status' => 'pending']));
        $this->withToken('valid-token')->patchJson('/api/mechanic/availability', ['availability' => 'busy'])->assertStatus(403);
    }

    public function test_preferences_working_hours_and_service_areas_validation(): void
    {
        $this->bindSession($this->mechanicUser());

        $serviceMock = $this->createMock(MechanicPreferencesServiceInterface::class);
        $serviceMock->method('getPreferences')->willReturn([
            'skills'                         => [],
            'supported_vehicle_types'        => [],
            'supported_breakdown_categories' => [],
            'is_configured'                  => false,
            'preferences_updated_at'         => null,
        ]);
        $serviceMock->expects($this->once())
            ->method('updatePreferences')
            ->willReturn([
                'skills'                         => ['Brake systems'],
                'supported_vehicle_types'        => ['Car', 'Van'],
                'supported_breakdown_categories' => ['Overheating'],
                'is_configured'                  => true,
                'preferences_updated_at'         => '2026-12-12T10:00:00Z',
            ]);
        $serviceMock->expects($this->once())
            ->method('updateWorkingHours')
            ->willReturn([
                'working_hours'            => $this->makeValidSchedule(),
                'timezone'                 => 'Asia/Colombo',
                'is_configured'            => true,
                'working_hours_updated_at' => '2026-12-12T10:00:00Z',
            ]);
        $serviceMock->expects($this->once())
            ->method('updateServiceAreas')
            ->willReturn([
                'primary_district'         => 'Colombo',
                'primary_city'             => 'Nugegoda',
                'additional_areas'         => ['Kohuwala'],
                'service_radius_km'        => 20,
                'is_configured'            => true,
                'service_areas_updated_at' => '2026-12-12T10:00:00Z',
            ]);
        $this->app->instance(MechanicPreferencesServiceInterface::class, $serviceMock);

        // Preferences validation
        $this->withToken('valid-token')->getJson('/api/mechanic/preferences')->assertStatus(200)->assertJsonPath('preferences.is_configured', false);
        $this->withToken('valid-token')->patchJson('/api/mechanic/preferences', ['skills' => ['InvalidSkill']])->assertStatus(422);
        $this->withToken('valid-token')->patchJson('/api/mechanic/preferences', ['skills' => ['Brake systems', 'Brake systems']])->assertStatus(422);
        $this->withToken('valid-token')->patchJson('/api/mechanic/preferences', ['approval_status' => 'approved'])->assertStatus(422);
        $this->withToken('valid-token')->patchJson('/api/mechanic/preferences', [
            'skills'                         => ['Brake systems'],
            'supported_vehicle_types'        => ['Car', 'Van'],
            'supported_breakdown_categories' => ['Overheating'],
        ])->assertStatus(200)->assertJsonPath('preferences.is_configured', true);

        // Working hours validation (overnight rejected)
        $overnight = $this->makeValidSchedule();
        $overnight[0]['open_time'] = '20:00';
        $overnight[0]['close_time'] = '04:00';
        $this->withToken('valid-token')->patchJson('/api/mechanic/working-hours', ['working_hours' => $overnight])->assertStatus(422);
        $this->withToken('valid-token')->patchJson('/api/mechanic/working-hours', ['working_hours' => $this->makeValidSchedule()])->assertStatus(200);

        // Service areas validation (invalid district, radius, duplicate areas)
        $this->withToken('valid-token')->patchJson('/api/mechanic/service-areas', [
            'primary_district'  => 'Atlantis',
            'primary_city'      => 'Nugegoda',
            'service_radius_km' => 15,
        ])->assertStatus(422);
        $this->withToken('valid-token')->patchJson('/api/mechanic/service-areas', [
            'primary_district'  => 'Colombo',
            'primary_city'      => 'Nugegoda',
            'additional_areas'  => ['Kohuwala', 'kohuwala'],
            'service_radius_km' => 15,
        ])->assertStatus(422);
        $this->withToken('valid-token')->patchJson('/api/mechanic/service-areas', [
            'primary_district'  => 'Colombo',
            'primary_city'      => 'Nugegoda',
            'additional_areas'  => ['Kohuwala'],
            'service_radius_km' => 20,
        ])->assertStatus(200)->assertJsonPath('service_area.service_radius_km', 20);
    }

    public function test_availability_service_enforces_active_job_restriction_and_fail_closed_safety(): void
    {
        $this->bindSession($this->mechanicUser());

        $providerSnap = $this->createMock(DocumentSnapshot::class);
        $providerSnap->method('exists')->willReturn(true);
        $providerSnap->method('data')->willReturn([
            'id'              => 'prov-mech-1',
            'firebase_uid'    => 'uid-mech-1',
            'type'            => 'mechanic',
            'status'          => 'approved',
            'approval_status' => 'approved',
            'availability_status' => 'busy',
        ]);

        $providerRef = $this->createMock(DocumentReference::class);
        $providerRef->method('snapshot')->willReturn($providerSnap);

        $providersCol = $this->createMock(CollectionReference::class);
        $providersCol->method('document')->with('prov-mech-1')->willReturn($providerRef);

        // Active job in mechanic_requests blocks switching to 'available'
        $activeJobSnap = $this->createMock(DocumentSnapshot::class);
        $activeJobSnap->method('exists')->willReturn(true);
        $activeJobSnap->method('id')->willReturn('req-active-1');
        $activeJobSnap->method('data')->willReturn([
            'status'                => 'in_progress',
            'assigned_mechanic_uid' => 'uid-mech-1',
            'assigned_mechanic_id'  => 'prov-mech-1',
        ]);

        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn([$activeJobSnap]);

        $requestsCol = $this->createMock(CollectionReference::class);
        $requestsCol->method('where')->willReturn($query);

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->willReturnCallback(fn ($name) => $name === 'providers' ? $providersCol : $requestsCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicPreferencesServiceInterface::class,
            new FirebaseMechanicPreferencesService($firestore)
        );

        // GET availability shows active job blocks becoming available
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/availability')
            ->assertStatus(200)
            ->assertJsonPath('availability', 'busy')
            ->assertJsonPath('has_active_job', true)
            ->assertJsonPath('can_set_available', false);

        // PATCH to 'available' blocked with 409 Conflict
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/availability', ['availability' => 'available'])
            ->assertStatus(409);

        // Protected/invalid payloads rejected with 422
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/availability', ['availability' => 'available', 'skills' => ['Brakes']])
            ->assertStatus(422);
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/availability', ['availability' => 'unknown'])
            ->assertStatus(422);
    }

    public function test_availability_blocks_switching_to_available_when_provider_id_alias_is_assigned(): void
    {
        $this->bindSession($this->mechanicUser());

        $providerSnap = $this->createMock(DocumentSnapshot::class);
        $providerSnap->method('exists')->willReturn(true);
        $providerSnap->method('id')->willReturn('prov-mech-1');
        $providerSnap->method('data')->willReturn([
            'id'                  => 'prov-mech-1',
            'firebase_uid'        => 'uid-mech-1',
            'type'                => 'mechanic',
            'status'              => 'approved',
            'approval_status'     => 'approved',
            'availability_status' => 'busy',
        ]);

        $providerRef = $this->createMock(DocumentReference::class);
        $providerRef->method('snapshot')->willReturn($providerSnap);

        $providersCol = $this->createMock(CollectionReference::class);
        $providersCol->method('document')->with('prov-mech-1')->willReturn($providerRef);

        $activeJobSnap = $this->createMock(DocumentSnapshot::class);
        $activeJobSnap->method('exists')->willReturn(true);
        $activeJobSnap->method('id')->willReturn('req-provider-alias-1');
        $activeJobSnap->method('data')->willReturn([
            'status'      => 'en_route',
            'provider_id' => 'prov-mech-1',
        ]);

        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn([$activeJobSnap]);

        $requestsCol = $this->createMock(CollectionReference::class);
        $requestsCol->method('where')->willReturn($query);

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->willReturnCallback(fn ($name) => $name === 'providers' ? $providersCol : $requestsCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicPreferencesServiceInterface::class,
            new FirebaseMechanicPreferencesService($firestore)
        );

        $this->withToken('valid-token')
            ->getJson('/api/mechanic/availability')
            ->assertStatus(200)
            ->assertJsonPath('has_active_job', true)
            ->assertJsonPath('can_set_available', false);

        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/availability', ['availability' => 'available'])
            ->assertStatus(409);
    }
}
