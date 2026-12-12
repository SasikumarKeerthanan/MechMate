<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerReviewServiceInterface;
use App\Support\VehicleOwnerAuth;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerReviewService implements VehicleOwnerReviewServiceInterface
{
    private const MAX_BATCH_SCAN = 150;

    private ?FirestoreClient $db = null;

    public function __construct(
        private readonly ?Firestore $firestore = null,
    ) {
        $this->initializeFirestore();
    }

    private function initializeFirestore(): void
    {
        try {
            $service = $this->firestore ?? app(Firestore::class);
            $this->db = $service->database();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerReviewService: Firestore initialization failed.', [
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
     * Deterministic document ID enforcing atomic composite uniqueness on
     * (owner_uid, activity_type, activity_id) inside Firestore transactions.
     */
    public static function deterministicReviewId(string $ownerUid, string $activityType, string $activityId): string
    {
        return 'rev_' . substr(hash('sha256', $ownerUid . '|' . $activityType . '|' . $activityId), 0, 32);
    }

    private function formatOwnerReview(array $data, string $docId): array
    {
        $status = strtolower(trim((string) ($data['status'] ?? 'pending')));
        $canEdit = in_array($status, ['pending', 'published'], true);
        $canDelete = $status !== 'removed';

        return [
            'id'                 => (string) ($data['id'] ?? $docId),
            'activity_type'      => (string) ($data['activity_type'] ?? ''),
            'activity_id'        => (string) ($data['activity_id'] ?? ''),
            'provider_id'        => isset($data['provider_id']) ? (string) $data['provider_id'] : null,
            'target_type'        => (string) ($data['target_type'] ?? 'service_center'),
            'target_name'        => (string) ($data['target_name'] ?? 'Provider'),
            'rating'             => (int) ($data['rating'] ?? 0),
            'title'              => (string) ($data['title'] ?? ''),
            'comment'            => (string) ($data['comment'] ?? ''),
            'status'             => $status,
            'provider_reply'     => $data['provider_reply'] ?? null,
            'provider_reply_at'  => $data['provider_reply_at'] ?? null,
            'can_edit'           => $canEdit,
            'can_delete'         => $canDelete,
            'created_at'         => $data['created_at'] ?? null,
            'updated_at'         => $data['updated_at'] ?? null,
        ];
    }

    public function listReviews(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $uid = $ownerContext['firebase_uid'];

        try {
            $docs = $db->collection('reviews')
                ->where('owner_uid', '=', $uid)
                ->limit(self::MAX_BATCH_SCAN)
                ->documents();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerReviewService: Failed to list reviews.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load your reviews.');
        }

        $targetFilter = strtolower(trim((string) ($filters['target_type'] ?? 'all')));
        $statusFilter = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $term = strtolower(trim((string) ($filters['q'] ?? '')));

        $items = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $data = $doc->data() ?? [];
            VehicleOwnerAuth::assertOwnership($data, $ownerContext);

            $status = strtolower(trim((string) ($data['status'] ?? 'pending')));
            if ($status === 'removed') {
                continue;
            }

            $formatted = $this->formatOwnerReview($data, $doc->id());
            if ($targetFilter !== '' && $targetFilter !== 'all' && $formatted['target_type'] !== $targetFilter) {
                continue;
            }
            if ($statusFilter !== '' && $statusFilter !== 'all' && $formatted['status'] !== $statusFilter) {
                continue;
            }
            if ($term !== '') {
                $haystack = strtolower(implode(' ', [
                    $formatted['target_name'],
                    $formatted['title'],
                    $formatted['comment'],
                ]));
                if (!str_contains($haystack, $term)) {
                    continue;
                }
            }

            $items[] = $formatted;
        }

        usort($items, static fn (array $a, array $b): int => strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? '')));

        return [
            'items'                => $items,
            'search_coverage_note' => 'Bounded owner-scoped retrieval (up to ' . self::MAX_BATCH_SCAN . ' reviews).',
        ];
    }

    public function getReview(array $ownerContext, string $reviewId): array
    {
        $db = $this->ensureDb();

        try {
            $snap = $db->collection('reviews')->document($reviewId)->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerReviewService: Failed to read review.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load review.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Review not found.');
        }

        $data = $snap->data() ?? [];
        VehicleOwnerAuth::assertOwnership($data, $ownerContext);
        if (strtolower((string) ($data['status'] ?? '')) === 'removed') {
            throw new HttpException(404, 'Review not found.');
        }

        return $this->formatOwnerReview($data, $snap->id());
    }

    public function createReview(array $ownerContext, array $payload): array
    {
        $db = $this->ensureDb();
        $uid = $ownerContext['firebase_uid'];
        $activityType = (string) $payload['activity_type'];
        $activityId = (string) $payload['activity_id'];

        $activityCollection = match ($activityType) {
            'service_booking'  => 'service_bookings',
            'mechanic_request' => 'mechanic_requests',
            default            => throw new HttpException(422, 'Unsupported reviewable activity type.'),
        };

        $reviewId = self::deterministicReviewId($uid, $activityType, $activityId);
        $activityRef = $db->collection($activityCollection)->document($activityId);
        $reviewRef = $db->collection('reviews')->document($reviewId);
        $now = now()->toIso8601String();

        try {
            // VO-98: Prevent duplicating legacy non-deterministic reviews for the same composite activity
            $legacyMatches = $db->collection('reviews')
                ->where('owner_uid', '=', $uid)
                ->where('activity_type', '=', $activityType)
                ->where('activity_id', '=', $activityId)
                ->limit(1)
                ->documents();
            foreach ($legacyMatches as $legacyDoc) {
                if ($legacyDoc->exists()) {
                    throw new HttpException(409, 'A review already exists for this activity.');
                }
            }

            return $db->runTransaction(function ($transaction) use (
                $activityRef,
                $reviewRef,
                $reviewId,
                $activityType,
                $activityId,
                $ownerContext,
                $payload,
                $now
            ) {
                $actSnap = $transaction->snapshot($activityRef);
                if (!$actSnap->exists()) {
                    throw new HttpException(404, 'Referenced activity record not found.');
                }

                $actData = $actSnap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($actData, $ownerContext);

                $normalizedStatus = $activityType === 'service_booking'
                    ? FirebaseVehicleOwnerActivityService::normalizeBookingStatus($actData['status'] ?? null)
                    : FirebaseVehicleOwnerActivityService::normalizeMechanicRequestStatus($actData['status'] ?? null);

                if ($normalizedStatus !== 'completed') {
                    throw new HttpException(422, 'Only completed activities can be reviewed.');
                }

                $providerId = $activityType === 'service_booking'
                    ? (string) ($actData['provider_id'] ?? $actData['service_centre_id'] ?? '')
                    : (string) ($actData['mechanic_id'] ?? '');

                if ($providerId === '') {
                    throw new HttpException(422, 'This activity does not have an assigned provider to review.');
                }

                $existingSnap = $transaction->snapshot($reviewRef);
                if ($existingSnap->exists()) {
                    throw new HttpException(409, 'A review already exists for this activity.');
                }

                $providerName = $activityType === 'service_booking'
                    ? (string) ($actData['provider_snapshot']['business_name'] ?? 'Service Centre')
                    : (string) ($actData['mechanic_snapshot']['name'] ?? $actData['mechanic_snapshot']['business_name'] ?? 'Mechanic');

                $targetType = $activityType === 'service_booking' ? 'service_center' : 'mechanic';

                $docData = [
                    'id'                => $reviewId,
                    'owner_uid'         => $ownerContext['firebase_uid'],
                    'owner_id'          => $ownerContext['user_doc_id'],
                    'user'              => (string) ($ownerContext['name'] ?? 'Vehicle Owner'),
                    'user_id'           => $ownerContext['user_doc_id'],
                    'activity_type'     => $activityType,
                    'activity_id'       => $activityId,
                    'provider_id'       => $providerId,
                    'target_type'       => $targetType,
                    'target_name'       => $providerName,
                    'rating'            => (int) $payload['rating'],
                    'title'             => trim((string) $payload['title']),
                    'comment'           => trim((string) $payload['comment']),
                    'status'            => 'pending',
                    'flagged'           => false,
                    'provider_reply'    => null,
                    'provider_reply_at' => null,
                    'created_at'        => $now,
                    'updated_at'        => $now,
                ];

                $transaction->set($reviewRef, $docData);

                return $this->formatOwnerReview($docData, $reviewId);
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerReviewService: Failed to create review.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to submit review.');
        }
    }

    public function updateReview(array $ownerContext, string $reviewId, array $payload): array
    {
        $db = $this->ensureDb();
        $reviewRef = $db->collection('reviews')->document($reviewId);
        $now = now()->toIso8601String();

        try {
            return $db->runTransaction(function ($transaction) use ($reviewRef, $reviewId, $ownerContext, $payload, $now) {
                $snap = $transaction->snapshot($reviewRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Review not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                $currentStatus = strtolower(trim((string) ($current['status'] ?? 'pending')));
                if ($currentStatus === 'removed') {
                    throw new HttpException(404, 'Review not found.');
                }
                if (in_array($currentStatus, ['hidden', 'flagged'], true)) {
                    throw new HttpException(409, 'This review cannot be edited due to its moderation status.');
                }

                $updates = [
                    'rating'     => (int) $payload['rating'],
                    'title'      => trim((string) $payload['title']),
                    'comment'    => trim((string) $payload['comment']),
                    'status'     => 'pending',
                    'updated_at' => $now,
                ];

                $transaction->set($reviewRef, $updates, ['merge' => true]);

                return $this->formatOwnerReview(array_merge($current, $updates), $reviewId);
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerReviewService: Failed to update review.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to update review.');
        }
    }

    public function deleteReview(array $ownerContext, string $reviewId): array
    {
        $db = $this->ensureDb();
        $reviewRef = $db->collection('reviews')->document($reviewId);
        $now = now()->toIso8601String();

        try {
            return $db->runTransaction(function ($transaction) use ($reviewRef, $ownerContext, $now) {
                $snap = $transaction->snapshot($reviewRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Review not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                if (strtolower((string) ($current['status'] ?? '')) === 'removed') {
                    return ['deleted' => true];
                }

                $transaction->set($reviewRef, [
                    'status'     => 'removed',
                    'removed_at' => $now,
                    'updated_at' => $now,
                ], ['merge' => true]);

                return ['deleted' => true];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerReviewService: Failed to delete review.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to remove review.');
        }
    }
}
