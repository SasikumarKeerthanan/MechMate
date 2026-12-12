<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerDashboardServiceInterface;
use App\Services\Contracts\VehicleOwnerVehicleServiceInterface;
use App\Support\VehicleOwnerAuth;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerDashboardService implements VehicleOwnerDashboardServiceInterface
{
    private const MAX_COLLECTION_SCAN = 150;

    private ?FirestoreClient $db = null;

    public function __construct(
        private readonly ?Firestore $firestore = null,
        private readonly ?VehicleOwnerVehicleServiceInterface $vehicleService = null,
    ) {
        $this->initializeFirestore();
    }

    private function initializeFirestore(): void
    {
        try {
            $service = $this->firestore ?? app(Firestore::class);
            $this->db = $service->database();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerDashboardService: Firestore initialization failed.', [
                'error' => $e->getMessage(),
            ]);
            $this->db = null;
        }
    }

    private function ensureDb(): FirestoreClient
    {
        if (!$this->db) {
            throw new HttpException(503, 'Database service is temporarily unavailable.');
        }

        return $this->db;
    }

    /**
     * @return array{items: array<int, array<string, mixed>>, is_bounded: bool}
     */
    private function fetchOwnerDocs(FirestoreClient $db, string $collection, array $ownerContext): array
    {
        $docs = $db->collection($collection)
            ->where('owner_uid', '=', $ownerContext['firebase_uid'])
            ->limit(self::MAX_COLLECTION_SCAN)
            ->documents();

        $items = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $data = $doc->data() ?? [];
            VehicleOwnerAuth::assertOwnership($data, $ownerContext);
            $data['id'] = (string) ($data['id'] ?? $doc->id());
            $items[] = $data;
        }

        return [
            'items'      => $items,
            'is_bounded' => count($items) >= self::MAX_COLLECTION_SCAN,
        ];
    }

    public function getSummary(array $ownerContext): array
    {
        $db = $this->ensureDb();
        $vs = $this->vehicleService ?? app(VehicleOwnerVehicleServiceInterface::class);

        try {
            $vehicles = $vs->listVehicles($ownerContext);
            $defaultVehicle = null;
            foreach ($vehicles as $v) {
                if (!empty($v['is_default'])) {
                    $defaultVehicle = $v;
                    break;
                }
            }

            $reqResult = $this->fetchOwnerDocs($db, 'mechanic_requests', $ownerContext);
            $activeReqCount = 0;
            foreach ($reqResult['items'] as $r) {
                $st = FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus($r['status'] ?? null);
                if (in_array($st, ['pending', 'accepted', 'en_route', 'arrived', 'in_progress'], true)) {
                    $activeReqCount++;
                }
            }

            $bkResult = $this->fetchOwnerDocs($db, 'service_bookings', $ownerContext);
            $upcomingBkCount = 0;
            $pendingBkCount = 0;
            $confirmedBkCount = 0;
            foreach ($bkResult['items'] as $b) {
                $st = FirebaseVehicleOwnerActivityService::normalizeBookingStatus($b['status'] ?? null);
                if (in_array($st, ['pending', 'reschedule_pending'], true)) {
                    $pendingBkCount++;
                    $upcomingBkCount++;
                } elseif ($st === 'confirmed') {
                    $confirmedBkCount++;
                    $upcomingBkCount++;
                } elseif ($st === 'in_progress') {
                    $upcomingBkCount++;
                }
            }

            $diagResult = $this->fetchOwnerDocs($db, 'diagnosis_logs', $ownerContext);
            $diagEligibleCount = 0;
            $diagCompletedCount = 0;
            foreach ($diagResult['items'] as $d) {
                if (strtolower(trim((string) ($d['record_type'] ?? ''))) !== 'customer_diagnosis') {
                    continue;
                }
                $diagEligibleCount++;
                if (strtolower(trim((string) ($d['processing_status'] ?? $d['status'] ?? ''))) === 'completed') {
                    $diagCompletedCount++;
                }
            }

            $revResult = $this->fetchOwnerDocs($db, 'reviews', $ownerContext);
            $revActiveCount = 0;
            $revPendingCount = 0;
            $revPublishedCount = 0;
            foreach ($revResult['items'] as $rv) {
                $st = strtolower(trim((string) ($rv['status'] ?? 'pending')));
                if ($st === 'removed') {
                    continue;
                }
                $revActiveCount++;
                if ($st === 'pending') {
                    $revPendingCount++;
                } elseif ($st === 'published') {
                    $revPublishedCount++;
                }
            }

            $inqPendingCount = 0;
            $inqRepliedCount = 0;
            $inqClosedCount = 0;
            $inqTotalCount = 0;
            $inqBounded = false;
            foreach (['shop_inquiries', 'garage_inquiries', 'mechanic_inquiries'] as $col) {
                $res = $this->fetchOwnerDocs($db, $col, $ownerContext);
                if ($res['is_bounded']) {
                    $inqBounded = true;
                }
                foreach ($res['items'] as $inq) {
                    $inqTotalCount++;
                    $mapped = FirebaseVehicleOwnerCommunicationService::mapInquiryStatus($inq);
                    if ($mapped === 'Closed') {
                        $inqClosedCount++;
                    } elseif ($mapped === 'Replied') {
                        $inqRepliedCount++;
                    } else {
                        $inqPendingCount++;
                    }
                }
            }

            $tktResult = $this->fetchOwnerDocs($db, 'support_tickets', $ownerContext);
            $tktOpen = 0;
            $tktInProgress = 0;
            $tktAwaiting = 0;
            $tktResolved = 0;
            $tktClosed = 0;
            foreach ($tktResult['items'] as $t) {
                $st = strtolower(trim((string) ($t['status'] ?? 'open')));
                match ($st) {
                    'open'              => $tktOpen++,
                    'in_progress'       => $tktInProgress++,
                    'awaiting_response' => $tktAwaiting++,
                    'resolved'          => $tktResolved++,
                    'closed'            => $tktClosed++,
                    default             => null,
                };
            }

            return [
                'owner' => [
                    'name'  => (string) ($ownerContext['name'] ?? 'Vehicle Owner'),
                    'email' => (string) ($ownerContext['email'] ?? ''),
                ],
                'vehicles' => [
                    'total_active'    => count($vehicles),
                    'default_vehicle' => $defaultVehicle,
                    'is_bounded'      => count($vehicles) >= 100,
                ],
                'mechanic_requests' => [
                    'active_count' => $reqResult['is_bounded'] ? null : $activeReqCount,
                    'total_count'  => $reqResult['is_bounded'] ? null : count($reqResult['items']),
                    'is_bounded'   => $reqResult['is_bounded'],
                ],
                'service_bookings' => [
                    'upcoming_count'  => $bkResult['is_bounded'] ? null : $upcomingBkCount,
                    'pending_count'   => $bkResult['is_bounded'] ? null : $pendingBkCount,
                    'confirmed_count' => $bkResult['is_bounded'] ? null : $confirmedBkCount,
                    'total_count'     => $bkResult['is_bounded'] ? null : count($bkResult['items']),
                    'is_bounded'      => $bkResult['is_bounded'],
                ],
                'diagnoses' => [
                    'eligible_count'  => $diagResult['is_bounded'] ? null : $diagEligibleCount,
                    'completed_count' => $diagResult['is_bounded'] ? null : $diagCompletedCount,
                    'is_bounded'      => $diagResult['is_bounded'],
                ],
                'reviews' => [
                    'active_count'    => $revResult['is_bounded'] ? null : $revActiveCount,
                    'pending_count'   => $revResult['is_bounded'] ? null : $revPendingCount,
                    'published_count' => $revResult['is_bounded'] ? null : $revPublishedCount,
                    'is_bounded'      => $revResult['is_bounded'],
                ],
                'inquiries' => [
                    'total_count'      => $inqBounded ? null : $inqTotalCount,
                    'pending_count'    => $inqBounded ? null : $inqPendingCount,
                    'replied_count'    => $inqBounded ? null : $inqRepliedCount,
                    'closed_count'     => $inqBounded ? null : $inqClosedCount,
                    'unread_count'     => null,
                    'unread_available' => false,
                    'is_bounded'       => $inqBounded,
                ],
                'support_tickets' => [
                    'open_count'              => $tktResult['is_bounded'] ? null : $tktOpen,
                    'in_progress_count'       => $tktResult['is_bounded'] ? null : $tktInProgress,
                    'awaiting_response_count' => $tktResult['is_bounded'] ? null : $tktAwaiting,
                    'resolved_count'          => $tktResult['is_bounded'] ? null : $tktResolved,
                    'closed_count'            => $tktResult['is_bounded'] ? null : $tktClosed,
                    'is_bounded'              => $tktResult['is_bounded'],
                ],
                'recommendations' => [
                    'available' => false,
                    'source'    => 'pending_phases_14_16',
                    'reason'    => 'Personalized AI diagnosis, image part identification, and location-based provider recommendations will be integrated in Phases 14–16.',
                    'items'     => [],
                ],
                'notifications' => [
                    'available'    => false,
                    'unread_count' => null,
                    'reason'       => 'Real-time notifications will be integrated in Phase 18.',
                ],
                'generated_at' => now()->toIso8601String(),
            ];
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerDashboardService: Failed to build dashboard summary.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load dashboard summary.');
        }
    }

    public function getRecentActivities(array $ownerContext, int $limit = 10): array
    {
        $db = $this->ensureDb();
        $vs = $this->vehicleService ?? app(VehicleOwnerVehicleServiceInterface::class);
        $limit = max(1, min(25, $limit));

        try {
            $feed = [];

            foreach ($vs->listVehicles($ownerContext) as $v) {
                $ts = $v['updated_at'] ?? $v['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $feed[] = [
                    'activity_type'     => 'vehicle',
                    'activity_id'       => (string) $v['id'],
                    'title'             => trim(($v['brand'] ?? '') . ' ' . ($v['model'] ?? '')) ?: 'Vehicle Record',
                    'description'       => !empty($v['is_default']) ? 'Default registered vehicle' : 'Registered vehicle',
                    'timestamp'         => (string) $ts,
                    'status'            => !empty($v['is_default']) ? 'Default' : 'Active',
                    'navigation_target' => '/vehicle-owner/my-vehicles',
                ];
            }

            foreach ($this->fetchOwnerDocs($db, 'diagnosis_logs', $ownerContext)['items'] as $d) {
                if (strtolower(trim((string) ($d['record_type'] ?? ''))) !== 'customer_diagnosis') {
                    continue;
                }
                $ts = $d['updated_at'] ?? $d['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $feed[] = [
                    'activity_type'     => 'diagnosis',
                    'activity_id'       => (string) $d['id'],
                    'title'             => 'Vehicle Diagnosis',
                    'description'       => (string) ($d['symptom_description'] ?? 'Diagnosis record'),
                    'timestamp'         => (string) $ts,
                    'status'            => (string) ($d['processing_status'] ?? 'completed'),
                    'navigation_target' => '/vehicle-owner/diagnosis?tab=results&diagnosisId=' . rawurlencode((string) $d['id']),
                ];
            }

            foreach ($this->fetchOwnerDocs($db, 'service_bookings', $ownerContext)['items'] as $b) {
                $ts = $b['updated_at'] ?? $b['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $feed[] = [
                    'activity_type'     => 'service_booking',
                    'activity_id'       => (string) $b['id'],
                    'title'             => (string) ($b['service_snapshot']['name'] ?? 'Service Booking'),
                    'description'       => (string) ($b['provider_snapshot']['business_name'] ?? 'Service Centre'),
                    'timestamp'         => (string) $ts,
                    'status'            => (string) ($b['status'] ?? 'pending'),
                    'navigation_target' => '/vehicle-owner/activities?tab=bookings',
                ];
            }

            foreach ($this->fetchOwnerDocs($db, 'mechanic_requests', $ownerContext)['items'] as $r) {
                $ts = $r['updated_at'] ?? $r['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $feed[] = [
                    'activity_type'     => 'mechanic_request',
                    'activity_id'       => (string) $r['id'],
                    'title'             => (string) ($r['breakdown_category'] ?? 'Mechanic Request'),
                    'description'       => (string) ($r['breakdown_description'] ?? 'Emergency assistance'),
                    'timestamp'         => (string) $ts,
                    'status'            => (string) ($r['status'] ?? 'pending'),
                    'navigation_target' => '/vehicle-owner/activities?tab=requests',
                ];
            }

            foreach ($this->fetchOwnerDocs($db, 'reviews', $ownerContext)['items'] as $rv) {
                if (strtolower((string) ($rv['status'] ?? '')) === 'removed') {
                    continue;
                }
                $ts = $rv['updated_at'] ?? $rv['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $feed[] = [
                    'activity_type'     => 'review',
                    'activity_id'       => (string) $rv['id'],
                    'title'             => 'Review: ' . (string) ($rv['target_name'] ?? 'Provider'),
                    'description'       => (string) ($rv['title'] ?? ''),
                    'timestamp'         => (string) $ts,
                    'status'            => (string) ($rv['status'] ?? 'pending'),
                    'navigation_target' => '/vehicle-owner/activities?tab=reviews',
                ];
            }

            foreach (['shop' => 'shop_inquiries', 'garage' => 'garage_inquiries', 'mechanic' => 'mechanic_inquiries'] as $type => $col) {
                foreach ($this->fetchOwnerDocs($db, $col, $ownerContext)['items'] as $inq) {
                    $ts = $inq['updated_at'] ?? $inq['created_at'] ?? null;
                    if (!$ts) {
                        continue;
                    }
                    $cid = $type . ':' . (string) $inq['id'];
                    $feed[] = [
                        'activity_type'     => 'inquiry',
                        'activity_id'       => $cid,
                        'title'             => (string) ($inq['subject'] ?? 'Provider Inquiry'),
                        'description'       => (string) ($inq['provider_name'] ?? 'Provider'),
                        'timestamp'         => (string) $ts,
                        'status'            => FirebaseVehicleOwnerCommunicationService::mapInquiryStatus($inq),
                        'navigation_target' => '/vehicle-owner/messages-support?tab=inquiries&inquiryId=' . rawurlencode($cid),
                    ];
                }
            }

            foreach ($this->fetchOwnerDocs($db, 'support_tickets', $ownerContext)['items'] as $t) {
                $ts = $t['updated_at'] ?? $t['created_at'] ?? null;
                if (!$ts) {
                    continue;
                }
                $feed[] = [
                    'activity_type'     => 'support_ticket',
                    'activity_id'       => (string) $t['id'],
                    'title'             => (string) ($t['subject'] ?? 'Support Ticket'),
                    'description'       => (string) ($t['ticket_reference'] ?? $t['id']),
                    'timestamp'         => (string) $ts,
                    'status'            => (string) ($t['status'] ?? 'open'),
                    'navigation_target' => '/vehicle-owner/messages-support?tab=tickets&ticketId=' . rawurlencode((string) $t['id']),
                ];
            }

            usort($feed, static function (array $a, array $b): int {
                $cmp = strcmp($b['timestamp'], $a['timestamp']);
                if ($cmp !== 0) {
                    return $cmp;
                }
                $tCmp = strcmp($a['activity_type'], $b['activity_type']);
                return $tCmp !== 0 ? $tCmp : strcmp($a['activity_id'], $b['activity_id']);
            });

            return [
                'items' => array_slice($feed, 0, $limit),
            ];
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerDashboardService: Failed to load recent activities.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load recent activities.');
        }
    }
}
