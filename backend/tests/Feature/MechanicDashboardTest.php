<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\MechanicActivityServiceInterface;
use App\Services\Contracts\MechanicDashboardServiceInterface;
use App\Services\Contracts\MechanicPreferencesServiceInterface;
use App\Services\Contracts\MechanicProfileServiceInterface;
use App\Services\Contracts\MechanicReviewServiceInterface;
use App\Services\Contracts\MechanicSupportServiceInterface;
use App\Services\Firebase\FirebaseMechanicDashboardService;
use RuntimeException;
use Tests\TestCase;

class MechanicDashboardTest extends TestCase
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

    public function test_dashboard_endpoints_enforce_auth_role_and_approval(): void
    {
        $this->getJson('/api/mechanic/dashboard')->assertStatus(401);
        $this->getJson('/api/mechanic/dashboard/recent-activities')->assertStatus(401);

        $this->bindSession($this->mechanicUser(['role' => 'Vehicle Owner']));
        $this->withToken('valid-token')->getJson('/api/mechanic/dashboard')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['email_verified' => false]));
        $this->withToken('valid-token')->getJson('/api/mechanic/dashboard/recent-activities')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['approval_status' => 'pending']));
        $this->withToken('valid-token')->getJson('/api/mechanic/dashboard')->assertStatus(403);
    }

    public function test_dashboard_summary_aggregates_authoritative_groups_and_handles_partial_failure(): void
    {
        $this->bindSession($this->mechanicUser());

        $profileSvc = $this->createMock(MechanicProfileServiceInterface::class);
        $profileSvc->method('getProfile')->willReturn(['full_name' => 'Roshan Perera', 'has_avatar' => true]);
        $profileSvc->method('getProfessionalDetails')->willReturn(['professional_title' => 'Master Technician']);

        $prefsSvc = $this->createMock(MechanicPreferencesServiceInterface::class);
        $prefsSvc->method('getAvailability')->willReturn([
            'availability'            => 'busy',
            'is_configured'           => true,
            'availability_updated_at' => '2026-12-12T08:00:00Z',
            'has_active_job'          => true,
            'can_set_available'       => false,
            'restriction_reason'      => 'Active job in progress.',
        ]);

        $actSvc = $this->createMock(MechanicActivityServiceInterface::class);
        $actSvc->method('getAssistanceRequests')->willReturn([
            'visibility_available' => false,
            'visibility_reason'    => 'Phase 17 pending.',
            'requests'             => [],
        ]);
        $actSvc->method('getActiveJobs')->willReturn([
            'active_jobs'              => [[
                'id'                 => 'mr-1',
                'request_id'         => 'mr-1',
                'reference_no'       => 'EM-101',
                'status'             => 'in_progress',
                'vehicle_snapshot'   => ['brand' => 'Toyota', 'model' => 'Prius'],
                'breakdown_category' => 'Battery',
                'urgency'            => 'High',
                'location_summary'   => 'Dehiwala, Colombo',
                'contact_phone'      => '0779999999',
                'updated_at'         => '2026-12-12T09:00:00Z',
            ]],
            'active_jobs_count'        => 1,
            'total_available'          => true,
            'has_multiple_active_jobs' => false,
            'is_truncated'             => false,
        ]);
        $actSvc->method('getJobHistory')->willReturn([
            'jobs'    => [],
            'summary' => [
                'completed_jobs_count' => 4,
                'cancelled_jobs_count' => 1,
                'total_available'      => true,
                'is_truncated'         => false,
            ],
        ]);

        // Simulate partial dependency failure on reviews while support succeeds
        $reviewSvc = $this->createMock(MechanicReviewServiceInterface::class);
        $reviewSvc->method('getSummary')->willThrowException(new RuntimeException('Temporary review outage'));

        $supportSvc = $this->createMock(MechanicSupportServiceInterface::class);
        $supportSvc->method('getSummary')->willReturn([
            'total_tickets'       => 2,
            'open_tickets'        => 1,
            'in_progress_grouped' => 1,
            'resolved_tickets'    => 0,
            'closed_tickets'      => 0,
            'total_available'     => true,
            'is_truncated'        => false,
        ]);

        $this->app->instance(
            MechanicDashboardServiceInterface::class,
            new FirebaseMechanicDashboardService($profileSvc, $prefsSvc, $actSvc, $reviewSvc, $supportSvc)
        );

        $res = $this->withToken('valid-token')->getJson('/api/mechanic/dashboard');
        $res->assertStatus(200)
            ->assertJsonPath('dashboard.profile.available', true)
            ->assertJsonPath('dashboard.profile.full_name', 'Roshan Perera')
            ->assertJsonPath('dashboard.availability.status', 'busy')
            ->assertJsonPath('dashboard.assistance_requests.visibility_available', false)
            ->assertJsonPath('dashboard.assistance_requests.new_requests_count', null)
            ->assertJsonPath('dashboard.active_jobs.active_jobs_count', 1)
            ->assertJsonPath('dashboard.active_jobs.preview.0.reference_no', 'EM-101')
            ->assertJsonMissingPath('dashboard.active_jobs.preview.0.contact_phone')
            ->assertJsonPath('dashboard.job_history.completed_jobs_count', 4)
            ->assertJsonPath('dashboard.job_history.cancelled_jobs_count', 1)
            ->assertJsonPath('dashboard.rating_summary.available', false)
            ->assertJsonPath('dashboard.rating_summary.total_available', false)
            ->assertJsonPath('dashboard.support_summary.total_tickets', 2);
    }

    public function test_recent_activities_orders_deduplicates_and_validates_limit(): void
    {
        $this->bindSession($this->mechanicUser());

        $actSvc = $this->createMock(MechanicActivityServiceInterface::class);
        $actSvc->method('getActiveJobs')->willReturn([
            'active_jobs' => [[
                'id'                 => 'mr-1',
                'request_id'         => 'mr-1',
                'reference_no'       => 'EM-101',
                'status'             => 'in_progress',
                'breakdown_category' => 'Engine',
                'location_summary'   => 'Colombo',
                'updated_at'         => '2026-12-12T10:00:00Z',
            ]],
            'is_truncated' => false,
        ]);
        $actSvc->method('getJobHistory')->willReturn([
            'jobs' => [[
                'id'           => 'mr-0',
                'request_id'   => 'mr-0',
                'reference_no' => 'EM-100',
                'status'       => 'completed',
                'completed_at' => '2026-12-11T14:00:00Z',
            ]],
            'is_truncated' => false,
        ]);

        $reviewSvc = $this->createMock(MechanicReviewServiceInterface::class);
        $reviewSvc->method('getReviews')->willReturn([
            'reviews' => [[
                'id'             => 'rev-1',
                'rating'         => 5,
                'title'          => 'Quick service',
                'created_at'     => '2026-12-12T08:00:00Z',
                'provider_reply' => ['text' => 'Thank you!', 'replied_at' => '2026-12-12T09:00:00Z'],
            ]],
            'is_truncated' => false,
        ]);

        $supportSvc = $this->createMock(MechanicSupportServiceInterface::class);
        $supportSvc->method('getSupportTickets')->willReturn([
            'tickets' => [[
                'id'           => 'tkt-1',
                'reference_no' => 'MC-TKT-01',
                'subject'      => 'Verification inquiry',
                'status'       => 'open',
                'created_at'   => '2026-12-12T11:00:00Z',
                'updated_at'   => '2026-12-12T11:00:00Z',
            ]],
            'is_truncated' => false,
        ]);

        $this->app->instance(
            MechanicDashboardServiceInterface::class,
            new FirebaseMechanicDashboardService(null, null, $actSvc, $reviewSvc, $supportSvc)
        );

        $this->withToken('valid-token')
            ->getJson('/api/mechanic/dashboard/recent-activities?limit=50')
            ->assertStatus(422);

        $res = $this->withToken('valid-token')->getJson('/api/mechanic/dashboard/recent-activities?limit=3');
        $res->assertStatus(200)
            ->assertJsonPath('total_returned', 3)
            ->assertJsonPath('is_complete', true)
            ->assertJsonPath('activities.0.event_id', 'ticket_tkt-1')
            ->assertJsonPath('activities.1.event_id', 'active_mr-1')
            ->assertJsonPath('activities.2.event_id', 'reply_rev-1');
    }
}
