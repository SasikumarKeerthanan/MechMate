<?php

namespace App\Services\Firebase;

use App\Services\Contracts\MechanicSupportServiceInterface;
use App\Support\MechanicAuth;
use DateTimeImmutable;
use DateTimeZone;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseMechanicSupportService implements MechanicSupportServiceInterface
{
    public const QUERY_LIMIT = 100;
    public const MESSAGE_LIMIT = 100;

    public const SUPPORT_CATEGORIES = [
        'Account & Verification',
        'Technical Issue',
        'Assistance Requests',
        'Active Jobs',
        'Profile & Availability',
        'Reviews & Ratings',
        'Other',
    ];

    public const SUPPORT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

    public const CANONICAL_STATUSES = [
        'open',
        'in_progress',
        'awaiting_response',
        'resolved',
        'closed',
    ];

    public const REPLYABLE_STATUSES = ['open', 'in_progress', 'awaiting_response'];
    public const CLOSABLE_STATUSES = ['open', 'in_progress', 'awaiting_response', 'resolved'];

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
            Log::error('FirebaseMechanicSupportService: Firestore initialization failed.', [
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

    public function getSupportTickets(array $mechanicContext, array $filters = []): array
    {
        $db = $this->ensureDb();
        $fetched = $this->fetchOwnedTickets($db, $mechanicContext);

        $filtered = $this->applyFilters($fetched['tickets'], $filters);
        $sorted = $this->applySort($filtered, (string) ($filters['sort'] ?? 'newest'));

        $limit = max(1, min(50, (int) ($filters['limit'] ?? 20)));
        $cursor = isset($filters['cursor']) && trim((string) $filters['cursor']) !== ''
            ? trim((string) $filters['cursor'])
            : null;

        $startIdx = 0;
        if ($cursor !== null) {
            $found = false;
            foreach ($sorted as $idx => $item) {
                if ($item['id'] === $cursor) {
                    $startIdx = $idx + 1;
                    $found = true;
                    break;
                }
            }
            if (!$found) {
                throw new HttpException(422, 'Invalid pagination cursor.');
            }
        }

        $page = array_slice($sorted, $startIdx, $limit);
        $hasMore = ($startIdx + count($page)) < count($sorted);
        $nextCursor = $hasMore && count($page) > 0 ? $page[count($page) - 1]['id'] : null;
        $isTruncated = $fetched['is_truncated'];

        return [
            'tickets'         => array_values($page),
            'total'           => $isTruncated ? null : count($filtered),
            'total_available' => !$isTruncated,
            'is_truncated'    => $isTruncated,
            'has_more'        => $hasMore,
            'next_cursor'     => $nextCursor,
            'summary'         => $this->buildSummary($fetched['tickets'], $isTruncated),
        ];
    }

    public function getSummary(array $mechanicContext): array
    {
        $db = $this->ensureDb();
        $fetched = $this->fetchOwnedTickets($db, $mechanicContext);

        return $this->buildSummary($fetched['tickets'], $fetched['is_truncated']);
    }

    public function getSupportTicket(array $mechanicContext, string $id, array $options = []): array
    {
        $cleanId = trim($id);
        if ($cleanId === '' || str_contains($cleanId, '/')) {
            throw new HttpException(404, 'Support ticket not found.');
        }

        $db = $this->ensureDb();
        $ref = $db->collection('support_tickets')->document($cleanId);

        try {
            $snap = $ref->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicSupportService: Failed to read support ticket.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load support ticket.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Support ticket not found.');
        }

        $data = $snap->data() ?? [];
        $data['doc_id'] = $snap->id();

        if (!$this->isOwnedMechanicTicket($data, $mechanicContext)) {
            throw new HttpException(404, 'Support ticket not found.');
        }

        $msgLimit = max(1, min(self::MESSAGE_LIMIT, (int) ($options['message_limit'] ?? self::MESSAGE_LIMIT)));
        $msgCursor = isset($options['message_cursor']) && trim((string) $options['message_cursor']) !== ''
            ? trim((string) $options['message_cursor'])
            : null;
        $msgData = $this->loadSubcollectionMessages($ref, $msgLimit, $msgCursor);

        return $this->formatTicket(
            $data,
            $snap->id(),
            $msgData['messages'],
            $msgData['has_more'],
            $msgData['next_cursor']
        );
    }

    public function createSupportTicket(array $mechanicContext, array $payload): array
    {
        $db = $this->ensureDb();
        $docId = 'tkt_' . Str::random(20);
        $now = now()->toIso8601String();
        $refCode = 'MC-TKT-' . strtoupper(substr(hash('sha256', $docId), 0, 6));

        $docData = [
            'id'                   => $docId,
            'owner_uid'            => $mechanicContext['firebase_uid'],
            'owner_id'             => $mechanicContext['user_doc_id'] ?? $mechanicContext['provider_id'],
            'owner_role'           => 'Mechanic',
            'provider_id'          => $mechanicContext['provider_id'],
            'owner_name'           => (string) ($mechanicContext['name'] ?? 'Mechanic'),
            'ticket_reference'     => $refCode,
            'reference_no'         => $refCode,
            'subject'              => trim((string) $payload['subject']),
            'category'             => trim((string) $payload['category']),
            'priority'             => trim((string) $payload['priority']),
            'description'          => trim((string) $payload['description']),
            'status'               => 'open',
            'last_message_preview' => Str::limit(trim((string) $payload['description']), 140),
            'last_message_at'      => $now,
            'resolved_at'          => null,
            'closed_at'            => null,
            'closed_by_role'       => null,
            'created_at'           => $now,
            'updated_at'           => $now,
        ];

        try {
            $db->collection('support_tickets')->document($docId)->set($docData);

            return $this->formatTicket($docData, $docId, [], false);
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicSupportService: Failed to create support ticket.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to create support ticket right now.');
        }
    }

    public function replyToSupportTicket(array $mechanicContext, string $id, string $message): array
    {
        $cleanId = trim($id);
        if ($cleanId === '' || str_contains($cleanId, '/')) {
            throw new HttpException(404, 'Support ticket not found.');
        }

        $cleanText = trim($message);
        if (mb_strlen($cleanText) < 5 || mb_strlen($cleanText) > 2000) {
            throw new HttpException(422, 'Reply message must be between 5 and 2000 characters.');
        }

        $db = $this->ensureDb();
        $ref = $db->collection('support_tickets')->document($cleanId);
        $msgId = 'msg_' . Str::random(16);
        $msgRef = $ref->collection('messages')->document($msgId);
        $now = now()->toIso8601String();

        try {
            $updated = $db->runTransaction(function ($transaction) use ($ref, $msgRef, $msgId, $mechanicContext, $cleanText, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Support ticket not found.');
                }

                $current = $snap->data() ?? [];
                $current['doc_id'] = $snap->id();

                if (!$this->isOwnedMechanicTicket($current, $mechanicContext)) {
                    throw new HttpException(404, 'Support ticket not found.');
                }

                $status = $this->normalizeStatus($current['status'] ?? null);
                if (!in_array($status, self::REPLYABLE_STATUSES, true)) {
                    throw new HttpException(409, 'Replies are not permitted for ' . ($status === 'unknown' ? 'unknown-status' : $status) . ' tickets.');
                }

                $transaction->set($msgRef, [
                    'id'          => $msgId,
                    'sender_role' => 'mechanic',
                    'sender_name' => (string) ($mechanicContext['name'] ?? 'Mechanic'),
                    'text'        => $cleanText,
                    'created_at'  => $now,
                ]);

                $ticketUpdates = [
                    'updated_at'           => $now,
                    'last_message_at'      => $now,
                    'last_message_preview' => Str::limit($cleanText, 140),
                ];

                $transaction->update($ref, [
                    ['path' => 'updated_at', 'value' => $now],
                    ['path' => 'last_message_at', 'value' => $now],
                    ['path' => 'last_message_preview', 'value' => $ticketUpdates['last_message_preview']],
                ]);

                return array_merge($current, $ticketUpdates);
            });

            $msgData = $this->loadSubcollectionMessages($ref, self::MESSAGE_LIMIT);

            return $this->formatTicket($updated, $cleanId, $msgData['messages'], $msgData['has_more']);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicSupportService: Failed to send support reply.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to send ticket reply right now.');
        }
    }

    public function closeSupportTicket(array $mechanicContext, string $id): array
    {
        $cleanId = trim($id);
        if ($cleanId === '' || str_contains($cleanId, '/')) {
            throw new HttpException(404, 'Support ticket not found.');
        }

        $db = $this->ensureDb();
        $ref = $db->collection('support_tickets')->document($cleanId);
        $now = now()->toIso8601String();

        try {
            $updated = $db->runTransaction(function ($transaction) use ($ref, $mechanicContext, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Support ticket not found.');
                }

                $current = $snap->data() ?? [];
                $current['doc_id'] = $snap->id();

                if (!$this->isOwnedMechanicTicket($current, $mechanicContext)) {
                    throw new HttpException(404, 'Support ticket not found.');
                }

                $status = $this->normalizeStatus($current['status'] ?? null);
                if ($status === 'closed') {
                    throw new HttpException(409, 'Support ticket is already closed.');
                }
                if (!in_array($status, self::CLOSABLE_STATUSES, true)) {
                    throw new HttpException(409, 'Support ticket cannot be closed from its current status.');
                }

                $updates = [
                    'status'         => 'closed',
                    'closed_at'      => $now,
                    'updated_at'     => $now,
                    'closed_by_role' => 'Mechanic',
                ];

                $transaction->update($ref, [
                    ['path' => 'status', 'value' => 'closed'],
                    ['path' => 'closed_at', 'value' => $now],
                    ['path' => 'updated_at', 'value' => $now],
                    ['path' => 'closed_by_role', 'value' => 'Mechanic'],
                ]);

                return array_merge($current, $updates);
            });

            $msgData = $this->loadSubcollectionMessages($ref, self::MESSAGE_LIMIT);

            return $this->formatTicket($updated, $cleanId, $msgData['messages'], $msgData['has_more']);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicSupportService: Failed to close support ticket.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to close support ticket right now.');
        }
    }

    /**
     * @return array{tickets: array<int, array<string, mixed>>, is_truncated: bool}
     */
    private function fetchOwnedTickets(FirestoreClient $db, array $mechanicContext): array
    {
        try {
            $docs = $db->collection('support_tickets')
                ->where('owner_uid', '=', $mechanicContext['firebase_uid'])
                ->limit(self::QUERY_LIMIT)
                ->documents();
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicSupportService: Failed to list support tickets.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load support tickets.');
        }

        $tickets = [];
        $count = 0;

        foreach ($docs as $snap) {
            $count++;
            if (!$snap->exists()) {
                continue;
            }
            $data = $snap->data() ?? [];
            $data['doc_id'] = $snap->id();

            if (!$this->isOwnedMechanicTicket($data, $mechanicContext)) {
                continue;
            }

            $tickets[] = $this->formatTicket($data, $snap->id());
        }

        return [
            'tickets'      => $tickets,
            'is_truncated' => $count >= self::QUERY_LIMIT,
        ];
    }

    private function isOwnedMechanicTicket(array $record, array $mechanicContext): bool
    {
        try {
            MechanicAuth::assertOwnedResource($record, $mechanicContext);

            return true;
        } catch (HttpException) {
            return false;
        }
    }

    /**
     * @return array{messages: array<int, array<string, mixed>>, has_more: bool, next_cursor: ?string}
     */
    private function loadSubcollectionMessages(
        DocumentReference $ticketRef,
        int $limit,
        ?string $cursor = null
    ): array {
        try {
            $docs = $ticketRef->collection('messages')->limit(self::MESSAGE_LIMIT * 5)->documents();
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicSupportService: Failed to read ticket messages.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load ticket conversation.');
        }

        $allMessages = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $m = $doc->data() ?? [];
            $senderRoleRaw = strtolower(trim((string) ($m['sender_role'] ?? 'mechanic')));
            $senderRole = match ($senderRoleRaw) {
                'mechanic'                                   => 'Mechanic',
                'admin', 'administrator', 'staff', 'support' => 'Support Staff',
                'system'                                     => 'System',
                default                                      => 'Participant',
            };

            $allMessages[] = [
                'id'          => (string) ($m['id'] ?? $doc->id()),
                'sender_role' => $senderRole,
                'sender_name' => (string) ($m['sender_name'] ?? $senderRole),
                'message'     => (string) ($m['text'] ?? $m['message'] ?? ''),
                'created_at'  => $m['created_at'] ?? null,
                'updated_at'  => $m['updated_at'] ?? null,
            ];
        }

        usort($allMessages, function (array $a, array $b): int {
            $cmp = strcmp((string) ($a['created_at'] ?? ''), (string) ($b['created_at'] ?? ''));

            return $cmp !== 0 ? $cmp : strcmp($a['id'], $b['id']);
        });

        $startIdx = 0;
        if ($cursor !== null) {
            $found = false;
            foreach ($allMessages as $idx => $msg) {
                if ($msg['id'] === $cursor) {
                    $startIdx = $idx + 1;
                    $found = true;
                    break;
                }
            }
            if (!$found) {
                throw new HttpException(422, 'Invalid message pagination cursor.');
            }
        }

        $page = array_slice($allMessages, $startIdx, $limit);
        $hasMore = ($startIdx + count($page)) < count($allMessages);
        $nextCursor = $hasMore && count($page) > 0 ? $page[count($page) - 1]['id'] : null;

        return [
            'messages'    => array_values($page),
            'has_more'    => $hasMore,
            'next_cursor' => $nextCursor,
        ];
    }

    private function formatTicket(
        array $data,
        string $docId,
        ?array $messages = null,
        bool $messagesHasMore = false,
        ?string $messagesNextCursor = null
    ): array {
        $status = $this->normalizeStatus($data['status'] ?? null);
        $refNo = (string) ($data['reference_no'] ?? $data['ticket_reference'] ?? $docId);
        $description = (string) ($data['description'] ?? $data['message'] ?? '');

        $formatted = [
            'id'                   => $docId,
            'reference_no'         => $refNo,
            'ticket_reference'     => $refNo,
            'subject'              => (string) ($data['subject'] ?? ''),
            'category'             => (string) ($data['category'] ?? 'Other'),
            'priority'             => (string) ($data['priority'] ?? 'Medium'),
            'description'          => $description,
            'message'              => $description,
            'status'               => $status,
            'last_message_preview' => (string) ($data['last_message_preview'] ?? Str::limit($description, 140)),
            'last_message_at'      => $data['last_message_at'] ?? $data['updated_at'] ?? $data['created_at'] ?? null,
            'can_reply'            => in_array($status, self::REPLYABLE_STATUSES, true),
            'can_close'            => in_array($status, self::CLOSABLE_STATUSES, true),
            'created_at'           => $data['created_at'] ?? null,
            'updated_at'           => $data['updated_at'] ?? null,
            'resolved_at'          => $data['resolved_at'] ?? null,
            'closed_at'            => $data['closed_at'] ?? null,
            'closed_by_role'       => $data['closed_by_role'] ?? null,
        ];

        if ($messages !== null) {
            $formatted['messages'] = $messages;
            $formatted['messages_has_more'] = $messagesHasMore;
            $formatted['messages_next_cursor'] = $messagesNextCursor;
        }

        return $formatted;
    }

    private function normalizeStatus(?string $raw): string
    {
        $key = strtolower(trim((string) $raw));
        $key = str_replace([' ', '-'], '_', $key);

        return in_array($key, self::CANONICAL_STATUSES, true) ? $key : 'unknown';
    }

    private function buildSummary(array $tickets, bool $isTruncated): array
    {
        if ($isTruncated) {
            return [
                'total_tickets'             => null,
                'open_tickets'              => null,
                'in_progress_tickets'       => null,
                'awaiting_response_tickets' => null,
                'in_progress_grouped'       => null,
                'resolved_tickets'          => null,
                'closed_tickets'            => null,
                'total_available'           => false,
                'is_truncated'              => true,
            ];
        }

        $counts = [
            'open'              => 0,
            'in_progress'       => 0,
            'awaiting_response' => 0,
            'resolved'          => 0,
            'closed'            => 0,
        ];

        foreach ($tickets as $t) {
            $st = $t['status'] ?? 'unknown';
            if (array_key_exists($st, $counts)) {
                $counts[$st]++;
            }
        }

        return [
            'total_tickets'             => count($tickets),
            'open_tickets'              => $counts['open'],
            'in_progress_tickets'       => $counts['in_progress'],
            'awaiting_response_tickets' => $counts['awaiting_response'],
            'in_progress_grouped'       => $counts['in_progress'] + $counts['awaiting_response'],
            'resolved_tickets'          => $counts['resolved'],
            'closed_tickets'            => $counts['closed'],
            'total_available'           => true,
            'is_truncated'              => false,
        ];
    }

    private function applyFilters(array $items, array $filters): array
    {
        $q = strtolower(trim((string) ($filters['q'] ?? '')));
        $category = trim((string) ($filters['category'] ?? 'all'));
        $status = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $priority = trim((string) ($filters['priority'] ?? 'all'));
        $fromDate = isset($filters['from_date']) && trim((string) $filters['from_date']) !== '' ? trim((string) $filters['from_date']) : null;
        $toDate = isset($filters['to_date']) && trim((string) $filters['to_date']) !== '' ? trim((string) $filters['to_date']) : null;

        return array_values(array_filter($items, function ($item) use ($q, $category, $status, $priority, $fromDate, $toDate) {
            if ($category !== '' && $category !== 'all' && ($item['category'] ?? '') !== $category) {
                return false;
            }
            if ($status !== '' && $status !== 'all' && ($item['status'] ?? '') !== $status) {
                return false;
            }
            if ($priority !== '' && $priority !== 'all' && ($item['priority'] ?? '') !== $priority) {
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
                $item['reference_no'] ?? '',
                $item['id'] ?? '',
                $item['subject'] ?? '',
                $item['category'] ?? '',
                $item['description'] ?? '',
            ])));

            return str_contains($hay, $q);
        }));
    }

    private function applySort(array $items, string $sort): array
    {
        usort($items, function ($a, $b) use ($sort) {
            $ta = (string) ($a['updated_at'] ?? ($a['created_at'] ?? ''));
            $tb = (string) ($b['updated_at'] ?? ($b['created_at'] ?? ''));
            $cmp = $sort === 'oldest' ? strcmp($ta, $tb) : strcmp($tb, $ta);

            return $cmp !== 0 ? $cmp : strcmp((string) ($a['id'] ?? ''), (string) ($b['id'] ?? ''));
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
