<?php

namespace App\Services\Firebase;

use App\Services\Contracts\MechanicReviewServiceInterface;
use App\Support\MechanicAuth;
use App\Support\MechanicRequestHelper;
use DateTimeImmutable;
use DateTimeZone;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseMechanicReviewService implements MechanicReviewServiceInterface
{
    public const QUERY_LIMIT = 100;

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
            Log::error('FirebaseMechanicReviewService: Firestore initialization failed.', [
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

    public function getReviews(array $mechanicContext, array $filters = []): array
    {
        $db = $this->ensureDb();
        $fetched = $this->fetchEligibleReviews($db, $mechanicContext);

        $filtered = $this->applyFilters($fetched['reviews'], $filters);
        $sorted = $this->applySort($filtered, (string) ($filters['sort'] ?? 'newest'));

        $limit = max(1, min(50, (int) ($filters['limit'] ?? 20)));
        $cursor = isset($filters['cursor']) && trim((string) $filters['cursor']) !== ''
            ? trim((string) $filters['cursor'])
            : null;

        $startIdx = 0;
        if ($cursor !== null) {
            $foundCursor = false;
            foreach ($sorted as $idx => $item) {
                if ($item['id'] === $cursor) {
                    $startIdx = $idx + 1;
                    $foundCursor = true;
                    break;
                }
            }
            if (!$foundCursor) {
                throw new HttpException(422, 'Invalid pagination cursor.');
            }
        }

        $page = array_slice($sorted, $startIdx, $limit);
        $hasMore = ($startIdx + count($page)) < count($sorted);
        $nextCursor = $hasMore && count($page) > 0 ? $page[count($page) - 1]['id'] : null;
        $isTruncated = $fetched['is_truncated'];

        return [
            'reviews'         => array_values($page),
            'total'           => $isTruncated ? null : count($filtered),
            'total_available' => !$isTruncated,
            'is_truncated'    => $isTruncated,
            'has_more'        => $hasMore,
            'next_cursor'     => $nextCursor,
            'summary'         => $this->buildSummary($fetched['reviews'], $isTruncated),
        ];
    }

    public function getSummary(array $mechanicContext): array
    {
        $db = $this->ensureDb();
        $fetched = $this->fetchEligibleReviews($db, $mechanicContext);

        return $this->buildSummary($fetched['reviews'], $fetched['is_truncated']);
    }

    public function getReview(array $mechanicContext, string $id): array
    {
        $cleanId = trim($id);
        if ($cleanId === '' || str_contains($cleanId, '/')) {
            throw new HttpException(404, 'Review not found.');
        }

        $db = $this->ensureDb();

        try {
            $snap = $db->collection('reviews')->document($cleanId)->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicReviewService: Failed to fetch review.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load customer review.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Review not found.');
        }

        $data = $snap->data() ?? [];
        $data['doc_id'] = $snap->id();

        $activityCache = [];
        $eligibility = $this->evaluateReviewEligibility($db, $data, $mechanicContext, $activityCache);
        if (!$eligibility['eligible']) {
            throw new HttpException(404, 'Review not found.');
        }

        return $this->formatReview($data, $eligibility['job_reference'], $eligibility['can_reply']);
    }

    public function submitReply(array $mechanicContext, string $id, string $replyText): array
    {
        $cleanId = trim($id);
        if ($cleanId === '' || str_contains($cleanId, '/')) {
            throw new HttpException(404, 'Review not found.');
        }

        $cleanReply = trim($replyText);
        if (mb_strlen($cleanReply) < 5 || mb_strlen($cleanReply) > 1000) {
            throw new HttpException(422, 'Provider reply must be between 5 and 1000 characters.');
        }

        $db = $this->ensureDb();
        $reviewRef = $db->collection('reviews')->document($cleanId);
        $now = now()->toIso8601String();

        try {
            return $db->runTransaction(function ($transaction) use ($db, $reviewRef, $mechanicContext, $cleanReply, $now) {
                $snap = $transaction->snapshot($reviewRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Review not found.');
                }

                $current = $snap->data() ?? [];
                $current['doc_id'] = $snap->id();

                $activityCache = [];
                $eligibility = $this->evaluateReviewEligibility(
                    $db,
                    $current,
                    $mechanicContext,
                    $activityCache,
                    $transaction
                );

                if (!$eligibility['eligible']) {
                    throw new HttpException(404, 'Review not found.');
                }

                if (!$eligibility['can_reply']) {
                    throw new HttpException(422, 'Replies are only permitted on reviews with a verified completed job.');
                }

                $existingReply = $this->normalizeProviderReply(
                    $current['provider_reply'] ?? null,
                    $current['provider_reply_at'] ?? null
                );

                $repliedAt = $existingReply['replied_at'] ?? $now;
                $structuredReply = [
                    'text'        => $cleanReply,
                    'replied_at'  => $repliedAt,
                    'updated_at'  => $now,
                    'provider_id' => $mechanicContext['provider_id'],
                ];

                // Explicit field-level update: never alters rating, comment, title, status, flagged, or owner
                $transaction->update($reviewRef, [
                    ['path' => 'provider_reply', 'value' => $structuredReply],
                    ['path' => 'provider_reply_at', 'value' => $repliedAt],
                    ['path' => 'updated_at', 'value' => $now],
                ]);

                $updated = array_merge($current, [
                    'provider_reply'    => $structuredReply,
                    'provider_reply_at' => $repliedAt,
                    'updated_at'        => $now,
                ]);

                return $this->formatReview($updated, $eligibility['job_reference'], true);
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicReviewService: Failed to persist provider reply.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save provider reply right now.');
        }
    }

    /**
     * Fetch candidate reviews scoped to the Mechanic's provider_id / provider_uid aliases
     * and evaluate moderation, rating, and completed-job eligibility consistently.
     *
     * @return array{reviews: array<int, array<string, mixed>>, is_truncated: bool}
     */
    private function fetchEligibleReviews(FirestoreClient $db, array $mechanicContext): array
    {
        $collection = $db->collection('reviews');
        $queries = [
            ['field' => 'provider_id', 'value' => $mechanicContext['provider_id']],
            ['field' => 'mechanic_id', 'value' => $mechanicContext['provider_id']],
            ['field' => 'provider_uid', 'value' => $mechanicContext['firebase_uid']],
            ['field' => 'mechanic_uid', 'value' => $mechanicContext['firebase_uid']],
        ];

        $candidates = [];
        $isTruncated = false;

        try {
            foreach ($queries as $q) {
                $docs = $collection->where($q['field'], '=', $q['value'])->limit(self::QUERY_LIMIT)->documents();
                $count = 0;
                foreach ($docs as $snap) {
                    $count++;
                    if (!$snap->exists()) {
                        continue;
                    }
                    $docId = $snap->id();
                    $data = $snap->data() ?? [];
                    $data['doc_id'] = $docId;
                    $candidates[$docId] = $data;
                }
                if ($count >= self::QUERY_LIMIT) {
                    $isTruncated = true;
                }
            }
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicReviewService: Failed to query reviews.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load customer reviews.');
        }

        $eligible = [];
        $activityCache = [];

        foreach ($candidates as $record) {
            $eligibility = $this->evaluateReviewEligibility($db, $record, $mechanicContext, $activityCache);
            if ($eligibility['eligible']) {
                $eligible[] = $this->formatReview(
                    $record,
                    $eligibility['job_reference'],
                    $eligibility['can_reply']
                );
            }
        }

        return [
            'reviews'      => $eligible,
            'is_truncated' => $isTruncated,
        ];
    }

    /**
     * Single canonical eligibility policy used by listing, summary, details, and reply.
     *
     * @return array{eligible: bool, can_reply: bool, job_reference: ?string}
     */
    private function evaluateReviewEligibility(
        FirestoreClient $db,
        array $record,
        array $mechanicContext,
        array &$activityCache,
        mixed $transaction = null
    ): array {
        // 1. Target ownership & type
        try {
            MechanicAuth::assertProviderReviewTarget($record, $mechanicContext);
        } catch (HttpException) {
            return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
        }

        // 2. Moderation status & flagged check (missing status is never treated as published)
        $status = strtolower(trim((string) ($record['status'] ?? '')));
        if ($status !== 'published' || !empty($record['flagged'])) {
            return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
        }

        // 3. Rating validation (strict integer 1..5)
        $rawRating = $record['rating'] ?? null;
        if (is_bool($rawRating) || is_array($rawRating) || filter_var($rawRating, FILTER_VALIDATE_INT) === false) {
            return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
        }
        $rating = (int) $rawRating;
        if ($rating < 1 || $rating > 5) {
            return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
        }

        // 4. Completed-job relationship check
        $activityId = isset($record['activity_id']) ? trim((string) $record['activity_id']) : '';
        $activityType = isset($record['activity_type']) ? strtolower(trim((string) $record['activity_type'])) : '';

        if ($activityId !== '') {
            if ($activityType !== '' && $activityType !== 'mechanic_request') {
                return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
            }

            if (!array_key_exists($activityId, $activityCache)) {
                try {
                    $reqRef = $db->collection('mechanic_requests')->document($activityId);
                    $actSnap = $transaction ? $transaction->snapshot($reqRef) : $reqRef->snapshot();
                    $activityCache[$activityId] = $actSnap->exists() ? array_merge($actSnap->data() ?? [], ['doc_id' => $actSnap->id()]) : null;
                } catch (Throwable $e) {
                    Log::error('FirebaseMechanicReviewService: Failed to verify completed job for review.', [
                        'error' => $e->getMessage(),
                    ]);
                    throw new HttpException(503, 'Unable to verify review job relationship.');
                }
            }

            $actData = $activityCache[$activityId];
            if (!is_array($actData)) {
                return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
            }

            if (MechanicRequestHelper::normalizeStatus($actData['status'] ?? null) !== 'completed') {
                return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
            }

            $assignment = MechanicRequestHelper::hasConsistentAssignment($actData, $mechanicContext);
            if (!$assignment['valid']) {
                return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
            }

            $revOwnerUid = isset($record['owner_uid']) ? trim((string) $record['owner_uid']) : '';
            $actOwnerUid = isset($actData['owner_uid']) ? trim((string) $actData['owner_uid']) : '';
            if ($actOwnerUid !== '' && ($revOwnerUid === '' || $revOwnerUid !== $actOwnerUid)) {
                return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
            }

            $jobRef = (string) ($actData['reference_no'] ?? $activityId);

            return ['eligible' => true, 'can_reply' => true, 'job_reference' => $jobRef];
        }

        // Legacy review without activity_id: require explicit target_type === 'mechanic'; read-only (no reply mutation)
        $targetType = strtolower(trim((string) ($record['target_type'] ?? '')));
        if ($targetType !== 'mechanic') {
            return ['eligible' => false, 'can_reply' => false, 'job_reference' => null];
        }

        return ['eligible' => true, 'can_reply' => false, 'job_reference' => null];
    }

    private function formatReview(array $data, ?string $jobReference, bool $canReply): array
    {
        $docId = (string) ($data['doc_id'] ?? $data['id']);
        $replyObj = $this->normalizeProviderReply(
            $data['provider_reply'] ?? null,
            $data['provider_reply_at'] ?? null
        );

        $reviewerName = trim((string) ($data['user'] ?? $data['reviewer_display_name'] ?? $data['customer_name'] ?? ''));

        return [
            'id'                    => $docId,
            'activity_type'         => isset($data['activity_type']) ? (string) $data['activity_type'] : null,
            'activity_id'           => isset($data['activity_id']) && trim((string) $data['activity_id']) !== ''
                ? trim((string) $data['activity_id'])
                : null,
            'job_reference'         => $jobReference,
            'reviewer_display_name' => $reviewerName !== '' ? $reviewerName : 'Vehicle Owner',
            'rating'                => (int) $data['rating'],
            'title'                 => (string) ($data['title'] ?? ''),
            'comment'               => (string) ($data['comment'] ?? ''),
            'status'                => 'published',
            'provider_reply'        => $replyObj,
            'provider_reply_at'     => $replyObj['replied_at'] ?? null,
            'has_reply'             => $replyObj !== null,
            'can_reply'             => $canReply,
            'created_at'            => $data['created_at'] ?? null,
            'updated_at'            => $data['updated_at'] ?? null,
        ];
    }

    private function normalizeProviderReply(mixed $rawReply, ?string $fallbackTimestamp = null): ?array
    {
        if (is_string($rawReply)) {
            $clean = trim($rawReply);
            if ($clean === '') {
                return null;
            }

            return [
                'text'       => $clean,
                'replied_at' => $fallbackTimestamp ?: null,
                'updated_at' => $fallbackTimestamp ?: null,
            ];
        }

        if (is_array($rawReply)) {
            $rawText = $rawReply['text'] ?? $rawReply['reply'] ?? $rawReply['message'] ?? $rawReply['comment'] ?? '';
            $clean = is_string($rawText) ? trim($rawText) : '';
            if ($clean === '') {
                return null;
            }
            $repliedAt = $rawReply['replied_at'] ?? $rawReply['created_at'] ?? $fallbackTimestamp ?? null;
            $updatedAt = $rawReply['updated_at'] ?? $repliedAt;

            return [
                'text'       => $clean,
                'replied_at' => $repliedAt,
                'updated_at' => $updatedAt,
            ];
        }

        return null;
    }

    private function buildSummary(array $eligibleReviews, bool $isTruncated): array
    {
        if ($isTruncated) {
            return [
                'total_reviews'       => null,
                'average_rating'      => null,
                'rating_distribution' => null,
                'replied_count'       => null,
                'unreplied_count'     => null,
                'total_available'     => false,
                'is_truncated'        => true,
            ];
        }

        $distribution = [5 => 0, 4 => 0, 3 => 0, 2 => 0, 1 => 0];
        $sum = 0;
        $replied = 0;
        $unreplied = 0;

        foreach ($eligibleReviews as $rv) {
            $star = (int) $rv['rating'];
            $distribution[$star] = ($distribution[$star] ?? 0) + 1;
            $sum += $star;
            if (!empty($rv['has_reply'])) {
                $replied++;
            } else {
                $unreplied++;
            }
        }

        $total = count($eligibleReviews);

        return [
            'total_reviews'       => $total,
            'average_rating'      => $total > 0 ? round($sum / $total, 1) : null,
            'rating_distribution' => $distribution,
            'replied_count'       => $replied,
            'unreplied_count'     => $unreplied,
            'total_available'     => true,
            'is_truncated'        => false,
        ];
    }

    private function applyFilters(array $items, array $filters): array
    {
        $q = strtolower(trim((string) ($filters['q'] ?? '')));
        $rating = isset($filters['rating']) && $filters['rating'] !== '' && $filters['rating'] !== 'all'
            ? (int) $filters['rating']
            : null;
        $replyStatus = strtolower(trim((string) ($filters['reply_status'] ?? 'all')));
        $fromDate = isset($filters['from_date']) && trim((string) $filters['from_date']) !== '' ? trim((string) $filters['from_date']) : null;
        $toDate = isset($filters['to_date']) && trim((string) $filters['to_date']) !== '' ? trim((string) $filters['to_date']) : null;

        return array_values(array_filter($items, function ($item) use ($q, $rating, $replyStatus, $fromDate, $toDate) {
            if ($rating !== null && (int) $item['rating'] !== $rating) {
                return false;
            }
            if ($replyStatus === 'replied' && empty($item['has_reply'])) {
                return false;
            }
            if ($replyStatus === 'not_replied' && !empty($item['has_reply'])) {
                return false;
            }
            if ($fromDate !== null || $toDate !== null) {
                if (!$this->matchesColomboDateRange($item['created_at'] ?? null, $fromDate, $toDate)) {
                    return false;
                }
            }
            if ($q === '') {
                return true;
            }
            $hay = strtolower(implode(' ', array_filter([
                $item['title'] ?? '',
                $item['comment'] ?? '',
                $item['reviewer_display_name'] ?? '',
                $item['job_reference'] ?? '',
                $item['activity_id'] ?? '',
                $item['provider_reply']['text'] ?? '',
            ])));

            return str_contains($hay, $q);
        }));
    }

    private function applySort(array $items, string $sort): array
    {
        usort($items, function ($a, $b) use ($sort) {
            if ($sort === 'rating_desc' || $sort === 'rating_asc') {
                $diff = $sort === 'rating_asc'
                    ? ((int) $a['rating'] <=> (int) $b['rating'])
                    : ((int) $b['rating'] <=> (int) $a['rating']);
                if ($diff !== 0) {
                    return $diff;
                }
            }

            $ta = (string) ($a['created_at'] ?? '');
            $tb = (string) ($b['created_at'] ?? '');
            $cmp = $sort === 'oldest' ? strcmp($ta, $tb) : strcmp($tb, $ta);
            if ($cmp !== 0) {
                return $cmp;
            }

            return strcmp((string) ($a['id'] ?? ''), (string) ($b['id'] ?? ''));
        });

        return $items;
    }

    private function matchesColomboDateRange(?string $timestamp, ?string $fromDate, ?string $toDate): bool
    {
        if (!$timestamp || trim($timestamp) === '') {
            return false;
        }
        try {
            $tz = new DateTimeZone('Asia/Colombo');
            $dayKey = (new DateTimeImmutable($timestamp))->setTimezone($tz)->format('Y-m-d');
            if ($fromDate !== null && $dayKey < $fromDate) {
                return false;
            }
            if ($toDate !== null && $dayKey > $toDate) {
                return false;
            }

            return true;
        } catch (Throwable) {
            return false;
        }
    }
}
