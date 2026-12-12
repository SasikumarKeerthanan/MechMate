<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\MechanicActivityServiceInterface;
use App\Services\Firebase\FirebaseMechanicActivityService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Kreait\Firebase\Contract\Firestore;
use Tests\TestCase;

class MechanicActivityTest extends TestCase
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

    private function makeDocSnap(string $id, array $data, bool $exists = true): DocumentSnapshot
    {
        $snap = $this->createMock(DocumentSnapshot::class);
        $snap->method('exists')->willReturn($exists);
        $snap->method('id')->willReturn($id);
        $snap->method('data')->willReturn($data);

        return $snap;
    }

    public function test_activity_endpoints_enforce_auth_role_and_approval(): void
    {
        $this->getJson('/api/mechanic/assistance-requests')->assertStatus(401);
        $this->getJson('/api/mechanic/active-jobs')->assertStatus(401);

        $this->bindSession($this->mechanicUser(['role' => 'Vehicle Owner']));
        $this->withToken('valid-token')->getJson('/api/mechanic/active-jobs')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['email_verified' => false]));
        $this->withToken('valid-token')->getJson('/api/mechanic/assistance-requests')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['status' => 'suspended']));
        $this->withToken('valid-token')->getJson('/api/mechanic/active-jobs/req-1')->assertStatus(403);
    }

    public function test_pending_request_visibility_fails_closed_and_active_jobs_retrieve_assigned_records(): void
    {
        $this->bindSession($this->mechanicUser());

        $snap1 = $this->makeDocSnap('req-active-1', [
            'id'                    => 'req-active-1',
            'reference_no'          => 'MR-101',
            'status'                => 'in_progress',
            'assigned_mechanic_uid' => 'uid-mech-1',
            'assigned_mechanic_id'  => 'prov-mech-1',
            'owner_display_name'    => 'Kasun Perera',
            'contact_phone'         => '0771234567',
            'vehicle_snapshot'      => ['vehicle_type' => 'Car', 'brand' => 'Toyota', 'model' => 'Axio', 'year' => 2016],
            'breakdown_category'    => 'Battery or electrical problem',
            'breakdown_description' => 'Car fails to crank.',
            'location'              => ['district' => 'Colombo', 'city' => 'Nugegoda', 'lat' => 6.8649, 'lng' => 79.8997],
            'repair_notes'          => [['id' => 'n1', 'note' => 'Checked 12V battery.', 'created_at' => '2026-12-12T08:10:00Z']],
            'materials'             => [['id' => 'm1', 'name' => 'Terminal Clamp', 'quantity' => 1, 'unit_price' => 500]],
            'estimated_price'       => 0,
            'final_price'           => null,
            'created_at'            => '2026-12-12T08:00:00Z',
            'updated_at'            => '2026-12-12T08:15:00Z',
        ]);

        // Second active job via legacy provider_id alias -> surfaces has_multiple_active_jobs
        $snap2 = $this->makeDocSnap('req-active-2', [
            'id'          => 'req-active-2',
            'status'      => 'accepted',
            'provider_id' => 'prov-mech-1',
            'created_at'  => '2026-12-12T07:00:00Z',
            'updated_at'  => '2026-12-12T07:05:00Z',
        ]);

        // Completed, pending, and conflicting alias records must be excluded
        $snapCompleted = $this->makeDocSnap('req-done-1', [
            'id'                    => 'req-done-1',
            'status'                => 'completed',
            'assigned_mechanic_uid' => 'uid-mech-1',
        ]);
        $snapPending = $this->makeDocSnap('req-pend-1', [
            'id'           => 'req-pend-1',
            'status'       => 'pending',
            'contact_phone'=> '0779999999',
        ]);
        $snapConflict = $this->makeDocSnap('req-conflict-1', [
            'id'                    => 'req-conflict-1',
            'status'                => 'en_route',
            'assigned_mechanic_uid' => 'uid-mech-1',
            'mechanic_uid'          => 'uid-other',
        ]);

        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn([$snap1, $snap2, $snapCompleted, $snapPending, $snapConflict]);

        $requestsCol = $this->createMock(CollectionReference::class);
        $requestsCol->method('where')->willReturn($query);
        $requestsCol->method('document')->willReturnCallback(function ($id) use ($snap1, $snapPending, $snapConflict) {
            $ref = $this->createMock(DocumentReference::class);
            if ($id === 'req-active-1') $ref->method('snapshot')->willReturn($snap1);
            elseif ($id === 'req-pend-1') $ref->method('snapshot')->willReturn($snapPending);
            elseif ($id === 'req-conflict-1') $ref->method('snapshot')->willReturn($snapConflict);
            else $ref->method('snapshot')->willReturn($this->makeDocSnap($id, [], false));
            return $ref;
        });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->with('mechanic_requests')->willReturn($requestsCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicActivityServiceInterface::class,
            new FirebaseMechanicActivityService($firestore)
        );

        // Pending request discovery fails closed without exposing pending customer requests
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/assistance-requests')
            ->assertStatus(200)
            ->assertJsonPath('visibility_available', false)
            ->assertJsonPath('total_available', false)
            ->assertJsonCount(0, 'requests');

        // Pending & conflicting records return 404 on detail endpoint
        $this->withToken('valid-token')->getJson('/api/mechanic/assistance-requests/req-pend-1')->assertStatus(404);
        $this->withToken('valid-token')->getJson('/api/mechanic/active-jobs/req-conflict-1')->assertStatus(404);

        // Active jobs list returns both valid active jobs, preserves 0 vs null cost, and flags multiple active jobs
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/active-jobs?limit=1')
            ->assertStatus(200)
            ->assertJsonPath('active_jobs_count', 2)
            ->assertJsonPath('has_multiple_active_jobs', true)
            ->assertJsonPath('has_more', true)
            ->assertJsonCount(1, 'active_jobs')
            ->assertJsonPath('active_jobs.0.id', 'req-active-1')
            ->assertJsonPath('active_jobs.0.estimated_price', 0)
            ->assertJsonPath('active_jobs.0.final_price', null);

        // Active job detail returns allowlisted repair notes, materials, and coordinates
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/active-jobs/req-active-1')
            ->assertStatus(200)
            ->assertJsonPath('job.id', 'req-active-1')
            ->assertJsonPath('job.contact_phone', '0771234567')
            ->assertJsonPath('job.repair_notes.0.id', 'n1')
            ->assertJsonPath('job.materials.0.line_total', 500)
            ->assertJsonPath('job.location_details.coordinates.lat', 6.8649);

        // Invalid filter validation returns 422
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/active-jobs?from_date=2026-12-20&to_date=2026-12-10')
            ->assertStatus(422);
    }

    public function test_job_history_endpoints_enforce_auth_privacy_filtering_and_pagination(): void
    {
        $this->getJson('/api/mechanic/job-history')->assertStatus(401);
        $this->getJson('/api/mechanic/job-history/hist-comp-1')->assertStatus(401);

        $this->bindSession($this->mechanicUser(['role' => 'Vehicle Owner']));
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['status' => 'suspended']));
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history')->assertStatus(403);

        $this->bindSession($this->mechanicUser());

        $snapComp = $this->makeDocSnap('hist-comp-1', [
            'status'                => 'completed',
            'assigned_mechanic_uid' => 'uid-mech-1',
            'assigned_mechanic_id'  => 'prov-mech-1',
            'reference_no'          => 'EM-901',
            'owner_uid'             => 'uid-owner-secret',
            'customer_email'        => 'owner@secret.test',
            'contact_phone'         => '0779998888',
            'owner_display_name'    => 'Amal Fernando',
            'vehicle_snapshot'      => ['vehicle_type' => 'Car', 'brand' => 'Honda', 'model' => 'Civic', 'year' => 2020],
            'breakdown_category'    => 'Engine',
            'breakdown_description' => 'Overheating issue',
            'location'              => ['district' => 'Colombo', 'city' => 'Dehiwala', 'lat' => 6.85, 'lng' => 79.86],
            'final_summary'         => 'Replaced thermostat and coolant.',
            'repair_notes'          => [['id' => 'rn-1', 'note' => 'Flushed radiator', 'created_at' => '2026-12-10T10:15:00.123Z']],
            'materials'             => [['id' => 'mat-1', 'name' => 'Thermostat', 'quantity' => 1, 'unit_price' => 0, 'line_total' => 0]],
            'estimated_price'       => 0,
            'final_price'           => 0,
            'currency'              => 'LKR',
            'completed_at'          => '2026-12-10T18:45:00.500Z',
            'status_history'        => [['previous_status' => 'in_progress', 'status' => 'completed', 'timestamp' => '2026-12-10T18:45:00.500Z', 'actor_role' => 'Mechanic']],
            'internal_admin_notes'  => 'Confidential admin memo',
        ]);

        $snapCanc = $this->makeDocSnap('hist-canc-1', [
            'status'                => 'cancelled',
            'provider_id'           => 'prov-mech-1',
            'reference_no'          => 'EM-902',
            'owner_display_name'    => 'Samanthi Silva',
            'vehicle_snapshot'      => ['vehicle_type' => 'SUV', 'brand' => 'Toyota', 'model' => 'RAV4', 'year' => 2021],
            'breakdown_category'    => 'Battery',
            'cancelled_at'          => '2026-12-11T09:00:00Z',
            'cancellation_reason'   => 'Customer towed vehicle independently.',
            'cancelled_from_status' => 'en_route',
            'cancelled_by_role'     => 'Vehicle Owner',
            'estimated_price'       => 4500,
        ]);

        // Must be excluded from job-history
        $snapRejected = $this->makeDocSnap('hist-rej-1', [
            'status'                => 'rejected',
            'assigned_mechanic_uid' => 'uid-mech-1',
        ]);
        $snapActive = $this->makeDocSnap('hist-act-1', [
            'status'                => 'in_progress',
            'assigned_mechanic_uid' => 'uid-mech-1',
        ]);
        $snapOtherMech = $this->makeDocSnap('hist-other-1', [
            'status'                => 'completed',
            'assigned_mechanic_uid' => 'uid-other-mech',
        ]);

        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn([$snapComp, $snapCanc, $snapRejected, $snapActive, $snapOtherMech]);

        $emptyQuery = $this->createMock(Query::class);
        $emptyQuery->method('limit')->willReturnSelf();
        $emptyQuery->method('documents')->willReturn([]);

        $requestsCol = $this->createMock(CollectionReference::class);
        $requestsCol->method('where')->willReturnCallback(
            fn ($field) => in_array($field, ['request_id', 'id'], true) ? $emptyQuery : $query
        );
        $requestsCol->method('document')->willReturnCallback(function ($id) use ($snapComp, $snapCanc, $snapRejected, $snapActive, $snapOtherMech) {
            $ref = $this->createMock(DocumentReference::class);
            $ref->expects($this->never())->method('set');
            $ref->expects($this->never())->method('update');
            $ref->expects($this->never())->method('delete');
            if ($id === 'hist-comp-1') $ref->method('snapshot')->willReturn($snapComp);
            elseif ($id === 'hist-canc-1') $ref->method('snapshot')->willReturn($snapCanc);
            elseif ($id === 'hist-rej-1') $ref->method('snapshot')->willReturn($snapRejected);
            elseif ($id === 'hist-act-1') $ref->method('snapshot')->willReturn($snapActive);
            elseif ($id === 'hist-other-1') $ref->method('snapshot')->willReturn($snapOtherMech);
            else $ref->method('snapshot')->willReturn($this->makeDocSnap($id, [], false));
            return $ref;
        });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->with('mechanic_requests')->willReturn($requestsCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicActivityServiceInterface::class,
            new FirebaseMechanicActivityService($firestore)
        );

        // List all history (completed + cancelled only; excludes rejected, active, and other mechanic)
        $listRes = $this->withToken('valid-token')->getJson('/api/mechanic/job-history?limit=1');
        $listRes->assertStatus(200)
            ->assertJsonPath('total', 2)
            ->assertJsonPath('total_available', true)
            ->assertJsonPath('is_truncated', false)
            ->assertJsonPath('has_more', true)
            ->assertJsonPath('summary.completed_jobs_count', 1)
            ->assertJsonPath('summary.cancelled_jobs_count', 1)
            ->assertJsonCount(1, 'jobs')
            ->assertJsonPath('jobs.0.id', 'hist-canc-1');

        $cursor = $listRes->json('next_cursor');
        $page2Res = $this->withToken('valid-token')->getJson('/api/mechanic/job-history?limit=1&cursor=' . urlencode($cursor));
        $page2Res->assertStatus(200)
            ->assertJsonPath('has_more', false)
            ->assertJsonPath('jobs.0.id', 'hist-comp-1')
            ->assertJsonPath('jobs.0.final_price', 0)
            ->assertJsonMissingPath('jobs.0.contact_phone')
            ->assertJsonMissingPath('jobs.0.internal_admin_notes');

        // Asia/Colombo fractional-second completed_at date filter (2026-12-10T18:45:00.500Z = 2026-12-11T00:15:00.500+05:30)
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/job-history?status=completed&from_date=2026-12-11&to_date=2026-12-11')
            ->assertStatus(200)
            ->assertJsonCount(1, 'jobs')
            ->assertJsonPath('jobs.0.id', 'hist-comp-1');

        // Historical details protect customer privacy (no contact_phone, owner_uid, coordinates, internal_admin_notes)
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/job-history/hist-comp-1')
            ->assertStatus(200)
            ->assertJsonPath('job.id', 'hist-comp-1')
            ->assertJsonPath('job.is_read_only', true)
            ->assertJsonPath('job.final_price', 0)
            ->assertJsonPath('job.repair_notes.0.id', 'rn-1')
            ->assertJsonPath('job.materials.0.unit_price', 0)
            ->assertJsonMissingPath('job.contact_phone')
            ->assertJsonMissingPath('job.owner_uid')
            ->assertJsonMissingPath('job.customer_email')
            ->assertJsonMissingPath('job.location_details.coordinates')
            ->assertJsonMissingPath('job.internal_admin_notes');

        // Rejected, active, other mechanic, and missing IDs all return 404
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history/hist-rej-1')->assertStatus(404);
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history/hist-act-1')->assertStatus(404);
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history/hist-other-1')->assertStatus(404);
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history/does-not-exist')->assertStatus(404);

        // Invalid sort & invalid cursor return 422
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history?sort=invalid')->assertStatus(422);
        $this->withToken('valid-token')->getJson('/api/mechanic/job-history?cursor=bad-cursor')->assertStatus(422);
    }

    public function test_job_history_marks_totals_unavailable_when_candidate_query_is_truncated(): void
    {
        $this->bindSession($this->mechanicUser());

        $snaps = [];
        for ($i = 1; $i <= 100; $i++) {
            $snaps[] = $this->makeDocSnap("hist-trunc-{$i}", [
                'status'                => 'completed',
                'assigned_mechanic_uid' => 'uid-mech-1',
                'completed_at'          => '2026-12-10T10:00:00Z',
            ]);
        }

        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn($snaps);

        $requestsCol = $this->createMock(CollectionReference::class);
        $requestsCol->method('where')->willReturn($query);

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->with('mechanic_requests')->willReturn($requestsCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicActivityServiceInterface::class,
            new FirebaseMechanicActivityService($firestore)
        );

        $this->withToken('valid-token')
            ->getJson('/api/mechanic/job-history?limit=10')
            ->assertStatus(200)
            ->assertJsonPath('is_truncated', true)
            ->assertJsonPath('total_available', false)
            ->assertJsonPath('total', null)
            ->assertJsonPath('summary.completed_jobs_count', null)
            ->assertJsonPath('summary.cancelled_jobs_count', null);
    }
}
