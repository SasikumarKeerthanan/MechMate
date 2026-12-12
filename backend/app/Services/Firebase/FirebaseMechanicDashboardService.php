<?php

namespace App\Services\Firebase;

use App\Services\Contracts\MechanicActivityServiceInterface;
use App\Services\Contracts\MechanicDashboardServiceInterface;
use App\Services\Contracts\MechanicPreferencesServiceInterface;
use App\Services\Contracts\MechanicProfileServiceInterface;
use App\Services\Contracts\MechanicReviewServiceInterface;
use App\Services\Contracts\MechanicSupportServiceInterface;
use Throwable;

class FirebaseMechanicDashboardService implements MechanicDashboardServiceInterface
{
    public function __construct(
        private readonly ?MechanicProfileServiceInterface $profileService = null,
        private readonly ?MechanicPreferencesServiceInterface $preferencesService = null,
        private readonly ?MechanicActivityServiceInterface $activityService = null,
        private readonly ?MechanicReviewServiceInterface $reviewService = null,
        private readonly ?MechanicSupportServiceInterface $supportService = null,
    ) {}

    public function getSummary(array $mechanicContext): array
    {
        $profileSvc = $this->profileService ?? app(MechanicProfileServiceInterface::class);
        $prefsSvc = $this->preferencesService ?? app(MechanicPreferencesServiceInterface::class);
        $activitySvc = $this->activityService ?? app(MechanicActivityServiceInterface::class);
        $reviewSvc = $this->reviewService ?? app(MechanicReviewServiceInterface::class);
        $supportSvc = $this->supportService ?? app(MechanicSupportServiceInterface::class);

        $profileGroup = $this->resolveProfileGroup($profileSvc, $mechanicContext);
        $availabilityGroup = $this->resolveAvailabilityGroup($prefsSvc, $mechanicContext);
        $requestsGroup = $this->resolveRequestsGroup($activitySvc, $mechanicContext);
        $activeJobsGroup = $this->resolveActiveJobsGroup($activitySvc, $mechanicContext);
        $historyGroup = $this->resolveHistoryGroup($activitySvc, $mechanicContext);
        $ratingGroup = $this->resolveRatingGroup($reviewSvc, $mechanicContext);
        $supportGroup = $this->resolveSupportGroup($supportSvc, $mechanicContext);

        return [
            'profile'             => $profileGroup,
            'availability'        => $availabilityGroup,
            'assistance_requests' => $requestsGroup,
            'active_jobs'         => $activeJobsGroup,
            'job_history'         => $historyGroup,
            'rating_summary'      => $ratingGroup,
            'support_summary'     => $supportGroup,
            'capabilities'        => [
                'pending_requests_dispatch' => false,
                'live_tracking'             => false,
                'maps_integration'          => false,
                'notifications'             => false,
            ],
        ];
    }

    public function getRecentActivities(array $mechanicContext, int $limit = 10): array
    {
        $safeLimit = max(1, min(25, $limit));
        $activitySvc = $this->activityService ?? app(MechanicActivityServiceInterface::class);
        $reviewSvc = $this->reviewService ?? app(MechanicReviewServiceInterface::class);
        $supportSvc = $this->supportService ?? app(MechanicSupportServiceInterface::class);

        $events = [];
        $incompleteSources = [];

        // 1. Assigned Active Jobs
        try {
            $activeRes = $activitySvc->getActiveJobs($mechanicContext, ['limit' => 25]);
            if (!empty($activeRes['is_truncated'])) {
                $incompleteSources[] = 'active_jobs';
            }
            foreach ($activeRes['active_jobs'] ?? [] as $job) {
                $ts = $job['updated_at'] ?? $job['accepted_at'] ?? $job['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $id = (string) ($job['request_id'] ?? $job['id']);
                $ref = (string) ($job['reference_no'] ?? $id);
                $events['active_' . $id] = [
                    'event_id'      => 'active_' . $id,
                    'event_type'    => 'active_job',
                    'title'         => "Active Job {$ref}",
                    'description'   => trim(implode(' • ', array_filter([
                        $job['breakdown_category'] ?? null,
                        $job['location_summary'] ?? null,
                    ]))),
                    'status'        => (string) ($job['status'] ?? 'accepted'),
                    'occurred_at'   => $ts,
                    'resource_type' => 'active_job',
                    'resource_id'   => $id,
                    'target_path'   => '/mechanic/active-jobs?tab=overview&requestId=' . urlencode($id),
                ];
            }
        } catch (Throwable) {
            $incompleteSources[] = 'active_jobs';
        }

        // 2. Historical Completed & Cancelled Jobs
        try {
            $histRes = $activitySvc->getJobHistory($mechanicContext, ['limit' => 25]);
            if (!empty($histRes['is_truncated'])) {
                $incompleteSources[] = 'job_history';
            }
            foreach ($histRes['jobs'] ?? [] as $job) {
                $st = (string) ($job['status'] ?? '');
                $ts = $st === 'cancelled'
                    ? ($job['cancelled_at'] ?? $job['updated_at'] ?? null)
                    : ($job['completed_at'] ?? $job['updated_at'] ?? null);
                if (!$ts) {
                    continue;
                }
                $id = (string) ($job['request_id'] ?? $job['id']);
                $ref = (string) ($job['reference_no'] ?? $id);
                $events['history_' . $st . '_' . $id] = [
                    'event_id'      => 'history_' . $st . '_' . $id,
                    'event_type'    => $st === 'cancelled' ? 'job_cancelled' : 'job_completed',
                    'title'         => ($st === 'cancelled' ? 'Cancelled Job ' : 'Completed Job ') . $ref,
                    'description'   => trim(implode(' • ', array_filter([
                        $job['breakdown_category'] ?? null,
                        $job['location_summary'] ?? null,
                    ]))),
                    'status'        => $st,
                    'occurred_at'   => $ts,
                    'resource_type' => 'job_history',
                    'resource_id'   => $id,
                    'target_path'   => "/mechanic/job-history?tab={$st}&requestId=" . urlencode($id),
                ];
            }
        } catch (Throwable) {
            $incompleteSources[] = 'job_history';
        }

        // 3. Eligible Customer Reviews & Provider Replies
        try {
            $revRes = $reviewSvc->getReviews($mechanicContext, ['limit' => 25]);
            if (!empty($revRes['is_truncated'])) {
                $incompleteSources[] = 'reviews';
            }
            foreach ($revRes['reviews'] ?? [] as $rv) {
                $id = (string) $rv['id'];
                if (!empty($rv['created_at'])) {
                    $events['review_' . $id] = [
                        'event_id'      => 'review_' . $id,
                        'event_type'    => 'customer_review',
                        'title'         => "Customer Review ({$rv['rating']}/5)",
                        'description'   => (string) ($rv['title'] ?: 'Published customer feedback'),
                        'status'        => 'published',
                        'occurred_at'   => $rv['created_at'],
                        'resource_type' => 'review',
                        'resource_id'   => $id,
                        'target_path'   => '/mechanic/job-history?tab=reviews&reviewId=' . urlencode($id),
                    ];
                }
                $replyAt = $rv['provider_reply']['updated_at'] ?? $rv['provider_reply']['replied_at'] ?? null;
                if ($replyAt) {
                    $events['reply_' . $id] = [
                        'event_id'      => 'reply_' . $id,
                        'event_type'    => 'provider_reply',
                        'title'         => 'Provider Reply Posted',
                        'description'   => (string) ($rv['title'] ?: 'Response to customer review'),
                        'status'        => 'replied',
                        'occurred_at'   => $replyAt,
                        'resource_type' => 'review',
                        'resource_id'   => $id,
                        'target_path'   => '/mechanic/job-history?tab=reviews&reviewId=' . urlencode($id),
                    ];
                }
            }
        } catch (Throwable) {
            $incompleteSources[] = 'reviews';
        }

        // 4. Owned Support Tickets (metadata only; excludes private conversation bodies)
        try {
            $tktRes = $supportSvc->getSupportTickets($mechanicContext, ['limit' => 25]);
            if (!empty($tktRes['is_truncated'])) {
                $incompleteSources[] = 'support_tickets';
            }
            foreach ($tktRes['tickets'] ?? [] as $tkt) {
                $ts = $tkt['closed_at'] ?? $tkt['updated_at'] ?? $tkt['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $id = (string) $tkt['id'];
                $ref = (string) ($tkt['reference_no'] ?? $id);
                $st = (string) ($tkt['status'] ?? 'open');
                $events['ticket_' . $id] = [
                    'event_id'      => 'ticket_' . $id,
                    'event_type'    => $st === 'closed' ? 'support_ticket_closed' : 'support_ticket',
                    'title'         => "Support Ticket {$ref}",
                    'description'   => (string) ($tkt['subject'] ?? $tkt['category'] ?? 'Support inquiry'),
                    'status'        => $st,
                    'occurred_at'   => $ts,
                    'resource_type' => 'support_ticket',
                    'resource_id'   => $id,
                    'target_path'   => '/mechanic/help-support?tab=tickets&ticketId=' . urlencode($id),
                ];
            }
        } catch (Throwable) {
            $incompleteSources[] = 'support_tickets';
        }

        $list = array_values($events);
        usort($list, function (array $a, array $b): int {
            $cmp = strcmp((string) $b['occurred_at'], (string) $a['occurred_at']);

            return $cmp !== 0 ? $cmp : strcmp((string) $a['event_id'], (string) $b['event_id']);
        });

        $sliced = array_slice($list, 0, $safeLimit);

        return [
            'activities'         => $sliced,
            'total_returned'     => count($sliced),
            'limit'              => $safeLimit,
            'is_complete'        => count($incompleteSources) === 0,
            'incomplete_sources' => array_values(array_unique($incompleteSources)),
        ];
    }

    private function resolveProfileGroup(MechanicProfileServiceInterface $svc, array $ctx): array
    {
        try {
            $prof = $svc->getProfile($ctx);
            $pro = $svc->getProfessionalDetails($ctx);

            return [
                'available'          => true,
                'full_name'          => (string) ($prof['full_name'] ?? $ctx['name'] ?? 'Mechanic'),
                'professional_title' => $pro['professional_title'] ?? null,
                'has_avatar'         => (bool) ($prof['has_avatar'] ?? false),
                'role'               => 'Mechanic',
                'email_verified'     => (bool) ($ctx['email_verified'] ?? false),
            ];
        } catch (Throwable) {
            return [
                'available' => false,
                'full_name' => (string) ($ctx['name'] ?? 'Mechanic'),
                'role'      => 'Mechanic',
            ];
        }
    }

    private function resolveAvailabilityGroup(MechanicPreferencesServiceInterface $svc, array $ctx): array
    {
        try {
            $av = $svc->getAvailability($ctx);

            return [
                'available'               => true,
                'status'                  => $av['availability'] ?? null,
                'is_configured'           => (bool) ($av['is_configured'] ?? false),
                'availability_updated_at' => $av['availability_updated_at'] ?? null,
                'has_active_job'          => (bool) ($av['has_active_job'] ?? false),
                'can_set_available'       => (bool) ($av['can_set_available'] ?? false),
                'restriction_reason'      => $av['restriction_reason'] ?? null,
            ];
        } catch (Throwable) {
            return ['available' => false, 'status' => null, 'is_configured' => false];
        }
    }

    private function resolveRequestsGroup(MechanicActivityServiceInterface $svc, array $ctx): array
    {
        try {
            $res = $svc->getAssistanceRequests($ctx, ['limit' => 5]);

            return [
                'available'            => true,
                'visibility_available' => (bool) ($res['visibility_available'] ?? false),
                'new_requests_count'   => null,
                'reason'               => $res['visibility_reason'] ?? 'Pending request discovery is scheduled for Phase 17.',
            ];
        } catch (Throwable) {
            return [
                'available'            => false,
                'visibility_available' => false,
                'new_requests_count'   => null,
                'reason'               => 'Assistance request visibility is unavailable.',
            ];
        }
    }

    private function resolveActiveJobsGroup(MechanicActivityServiceInterface $svc, array $ctx): array
    {
        try {
            $res = $svc->getActiveJobs($ctx, ['limit' => 3]);
            $preview = array_map(static function (array $job): array {
                return [
                    'id'                 => $job['id'],
                    'request_id'         => $job['request_id'],
                    'reference_no'       => $job['reference_no'],
                    'status'             => $job['status'],
                    'vehicle_snapshot'   => $job['vehicle_snapshot'] ?? [],
                    'breakdown_category' => $job['breakdown_category'] ?? null,
                    'urgency'            => $job['urgency'] ?? null,
                    'location_summary'   => $job['location_summary'] ?? null,
                    'updated_at'         => $job['updated_at'] ?? null,
                    'created_at'         => $job['created_at'] ?? null,
                ];
            }, $res['active_jobs'] ?? []);

            return [
                'available'                => true,
                'active_jobs_count'        => $res['active_jobs_count'] ?? null,
                'total_available'          => (bool) ($res['total_available'] ?? false),
                'has_multiple_active_jobs' => (bool) ($res['has_multiple_active_jobs'] ?? false),
                'is_truncated'             => (bool) ($res['is_truncated'] ?? false),
                'preview'                  => array_values($preview),
            ];
        } catch (Throwable) {
            return [
                'available'         => false,
                'active_jobs_count' => null,
                'total_available'   => false,
                'preview'           => [],
            ];
        }
    }

    private function resolveHistoryGroup(MechanicActivityServiceInterface $svc, array $ctx): array
    {
        try {
            $res = $svc->getJobHistory($ctx, ['limit' => 1]);
            $sum = $res['summary'] ?? [];

            return [
                'available'            => true,
                'completed_jobs_count' => $sum['completed_jobs_count'] ?? null,
                'cancelled_jobs_count' => $sum['cancelled_jobs_count'] ?? null,
                'total_available'      => (bool) ($sum['total_available'] ?? false),
                'is_truncated'         => (bool) ($sum['is_truncated'] ?? false),
            ];
        } catch (Throwable) {
            return [
                'available'            => false,
                'completed_jobs_count' => null,
                'cancelled_jobs_count' => null,
                'total_available'      => false,
            ];
        }
    }

    private function resolveRatingGroup(MechanicReviewServiceInterface $svc, array $ctx): array
    {
        try {
            $sum = $svc->getSummary($ctx);

            return array_merge(['available' => true], $sum);
        } catch (Throwable) {
            return [
                'available'       => false,
                'total_reviews'   => null,
                'average_rating'  => null,
                'total_available' => false,
            ];
        }
    }

    private function resolveSupportGroup(MechanicSupportServiceInterface $svc, array $ctx): array
    {
        try {
            $sum = $svc->getSummary($ctx);

            return array_merge(['available' => true], $sum);
        } catch (Throwable) {
            return [
                'available'       => false,
                'total_tickets'   => null,
                'open_tickets'    => null,
                'total_available' => false,
            ];
        }
    }
}
