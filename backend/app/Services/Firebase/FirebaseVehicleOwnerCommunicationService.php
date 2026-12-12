<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerCommunicationServiceInterface;
use App\Support\ProviderEligibility;
use App\Support\VehicleOwnerAuth;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerCommunicationService implements VehicleOwnerCommunicationServiceInterface
{
    private const MAX_BATCH_SCAN = 100;

    private const INQUIRY_COLLECTIONS = [
        'shop'     => 'shop_inquiries',
        'garage'   => 'garage_inquiries',
        'mechanic' => 'mechanic_inquiries',
    ];

    private const TICKET_STATUS_LABELS = [
        'open'              => 'Open',
        'in_progress'       => 'In Progress',
        'awaiting_response' => 'Awaiting Response',
        'resolved'          => 'Resolved',
        'closed'            => 'Closed',
    ];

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
            Log::error('FirebaseVehicleOwnerCommunicationService: Firestore initialization failed.', [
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
     * Canonical inquiry status mapping preserving Shop/Garage provider statuses
     * (`pending`, `responded`, `answered`) alongside additive `owner_closed`.
     */
    public static function mapInquiryStatus(array $data): string
    {
        if (!empty($data['owner_closed']) || strtolower((string) ($data['status'] ?? '')) === 'closed') {
            return 'Closed';
        }
        $raw = strtolower(trim((string) ($data['status'] ?? 'pending')));
        if (in_array($raw, ['responded', 'answered', 'replied'], true)) {
            return 'Replied';
        }
        if ($raw === 'resolved') {
            return 'Resolved';
        }

        return 'Pending';
    }

    /**
     * Resolve canonical `<providerType>:<docId>` inquiry reference safely without ID collisions.
     *
     * @return array{provider_type: string, collection: string, doc_id: string, ref: DocumentReference}
     */
    private function resolveInquiryTarget(FirestoreClient $db, string $canonicalId): array
    {
        if (str_contains($canonicalId, ':')) {
            [$type, $docId] = explode(':', $canonicalId, 2);
            if (!isset(self::INQUIRY_COLLECTIONS[$type]) || trim($docId) === '') {
                throw new HttpException(404, 'Inquiry not found.');
            }
            $collection = self::INQUIRY_COLLECTIONS[$type];
            return [
                'provider_type' => $type,
                'collection'    => $collection,
                'doc_id'        => $docId,
                'ref'           => $db->collection($collection)->document($docId),
            ];
        }

        // Legacy unambiguous lookup only if exactly one collection contains the doc
        $matches = [];
        foreach (self::INQUIRY_COLLECTIONS as $type => $collection) {
            $ref = $db->collection($collection)->document($canonicalId);
            if ($ref->snapshot()->exists()) {
                $matches[] = [
                    'provider_type' => $type,
                    'collection'    => $collection,
                    'doc_id'        => $canonicalId,
                    'ref'           => $ref,
                ];
            }
        }

        if (count($matches) > 1) {
            throw new HttpException(409, 'Ambiguous inquiry identifier; canonical prefixed ID required.');
        }
        if (count($matches) === 0) {
            throw new HttpException(404, 'Inquiry not found.');
        }

        return $matches[0];
    }

    private function loadSubcollectionMessages(DocumentReference $docRef): array
    {
        $messages = [];
        try {
            $docs = $docRef->collection('messages')->limit(100)->documents();
            foreach ($docs as $doc) {
                if (!$doc->exists()) {
                    continue;
                }
                $m = $doc->data() ?? [];
                $messages[] = [
                    'id'          => (string) ($m['id'] ?? $doc->id()),
                    'sender_role' => (string) ($m['sender_role'] ?? 'vehicle_owner'),
                    'sender_name' => (string) ($m['sender_name'] ?? 'User'),
                    'text'        => (string) ($m['text'] ?? ''),
                    'created_at'  => $m['created_at'] ?? null,
                ];
            }
            usort($messages, static fn (array $a, array $b): int => strcmp((string) ($a['created_at'] ?? ''), (string) ($b['created_at'] ?? '')));
        } catch (Throwable $e) {
            Log::warning('FirebaseVehicleOwnerCommunicationService: Failed to read messages subcollection.', [
                'error' => $e->getMessage(),
            ]);
        }

        return $messages;
    }

    private function formatInquiry(array $data, string $providerType, string $docId, ?array $subMessages = null): array
    {
        $canonicalId = $providerType . ':' . $docId;
        $displayStatus = self::mapInquiryStatus($data);

        $messages = [];
        if (!empty($data['message'])) {
            $messages[] = [
                'id'          => 'initial',
                'sender_role' => 'vehicle_owner',
                'sender_name' => (string) ($data['customer_name'] ?? 'Vehicle Owner'),
                'text'        => (string) $data['message'],
                'created_at'  => $data['created_at'] ?? null,
            ];
        }

        $legacyReply = $data['response'] ?? $data['reply'] ?? null;
        $legacyText = is_string($legacyReply) ? trim($legacyReply) : '';
        $hasMatchingSubReply = false;
        if (is_array($subMessages) && $legacyText !== '') {
            foreach ($subMessages as $m) {
                if (($m['sender_role'] ?? '') === 'provider' && trim((string) ($m['text'] ?? '')) === $legacyText) {
                    $hasMatchingSubReply = true;
                    break;
                }
            }
        }
        if ($legacyText !== '' && !$hasMatchingSubReply) {
            $messages[] = [
                'id'          => 'provider-reply',
                'sender_role' => 'provider',
                'sender_name' => (string) ($data['provider_name'] ?? 'Provider'),
                'text'        => $legacyText,
                'created_at'  => $data['responded_at'] ?? $data['updated_at'] ?? null,
            ];
        }

        if (is_array($subMessages)) {
            foreach ($subMessages as $m) {
                if (($m['id'] ?? '') !== 'initial') {
                    $messages[] = $m;
                }
            }
        }

        return [
            'id'                => $canonicalId,
            'raw_id'            => $docId,
            'provider_type'     => $providerType,
            'provider_id'       => (string) ($data['provider_id'] ?? $data['shop_id'] ?? $data['garage_id'] ?? $data['mechanic_id'] ?? ''),
            'provider_name'     => (string) ($data['provider_name'] ?? 'Provider'),
            'subject'           => (string) ($data['subject'] ?? 'General Inquiry'),
            'message'           => (string) ($data['message'] ?? ''),
            'status'            => $displayStatus,
            'provider_status'   => strtolower((string) ($data['status'] ?? 'pending')),
            'is_closed'         => $displayStatus === 'Closed',
            'related_part_id'   => $data['part_id'] ?? null,
            'related_service_id'=> $data['service_id'] ?? null,
            'related_vehicle_id'=> $data['vehicle_id'] ?? null,
            'related_booking_id'=> $data['booking_id'] ?? null,
            'related_request_id'=> $data['request_id'] ?? null,
            'messages'          => $messages,
            'created_at'        => $data['created_at'] ?? null,
            'updated_at'        => $data['updated_at'] ?? ($data['created_at'] ?? null),
            'closed_at'         => $data['closed_at'] ?? null,
        ];
    }

    private function formatTicket(array $data, string $docId, ?array $subMessages = null): array
    {
        $rawStatus = strtolower(trim((string) ($data['status'] ?? 'open')));
        $statusLabel = self::TICKET_STATUS_LABELS[$rawStatus] ?? 'Open';

        $messages = [
            [
                'id'          => 'initial',
                'sender_role' => 'vehicle_owner',
                'sender_name' => (string) ($data['owner_name'] ?? 'Vehicle Owner'),
                'text'        => (string) ($data['description'] ?? ''),
                'created_at'  => $data['created_at'] ?? null,
            ],
        ];
        if (is_array($subMessages)) {
            foreach ($subMessages as $m) {
                if (($m['id'] ?? '') !== 'initial') {
                    $messages[] = $m;
                }
            }
        }

        return [
            'id'                    => (string) ($data['id'] ?? $docId),
            'ticket_reference'      => (string) ($data['ticket_reference'] ?? $docId),
            'category'              => (string) ($data['category'] ?? 'General'),
            'priority'              => (string) ($data['priority'] ?? 'Medium'),
            'subject'               => (string) ($data['subject'] ?? ''),
            'description'           => (string) ($data['description'] ?? ''),
            'related_activity_type' => $data['related_activity_type'] ?? null,
            'related_activity_id'   => $data['related_activity_id'] ?? null,
            'status'                => $statusLabel,
            'canonical_status'      => $rawStatus,
            'is_closed'             => $rawStatus === 'closed',
            'messages'              => $messages,
            'created_at'            => $data['created_at'] ?? null,
            'updated_at'            => $data['updated_at'] ?? ($data['created_at'] ?? null),
            'closed_at'             => $data['closed_at'] ?? null,
        ];
    }

    public function listInquiries(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $uid = $ownerContext['firebase_uid'];

        $typeFilter = strtolower(trim((string) ($filters['provider_type'] ?? 'all')));
        $statusFilter = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $term = strtolower(trim((string) ($filters['q'] ?? '')));

        $collectionsToQuery = ($typeFilter !== 'all' && isset(self::INQUIRY_COLLECTIONS[$typeFilter]))
            ? [$typeFilter => self::INQUIRY_COLLECTIONS[$typeFilter]]
            : self::INQUIRY_COLLECTIONS;

        $items = [];
        try {
            foreach ($collectionsToQuery as $type => $collection) {
                $docs = $db->collection($collection)
                    ->where('owner_uid', '=', $uid)
                    ->limit(self::MAX_BATCH_SCAN)
                    ->documents();

                foreach ($docs as $doc) {
                    if (!$doc->exists()) {
                        continue;
                    }
                    $data = $doc->data() ?? [];
                    VehicleOwnerAuth::assertOwnership($data, $ownerContext);
                    $formatted = $this->formatInquiry($data, $type, $doc->id());

                    if ($statusFilter !== '' && $statusFilter !== 'all' && strtolower($formatted['status']) !== $statusFilter) {
                        continue;
                    }
                    if ($term !== '') {
                        $haystack = strtolower(implode(' ', [
                            $formatted['provider_name'],
                            $formatted['subject'],
                            $formatted['message'],
                        ]));
                        if (!str_contains($haystack, $term)) {
                            continue;
                        }
                    }

                    $items[] = $formatted;
                }
            }
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to list inquiries.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load inquiries.');
        }

        usort($items, static fn (array $a, array $b): int => strcmp((string) ($b['updated_at'] ?? ''), (string) ($a['updated_at'] ?? '')));

        return [
            'items'                => $items,
            'search_coverage_note' => 'Bounded owner-scoped retrieval across approved inquiry collections.',
        ];
    }

    public function getInquiry(array $ownerContext, string $inquiryId): array
    {
        $db = $this->ensureDb();
        $target = $this->resolveInquiryTarget($db, $inquiryId);

        try {
            $snap = $target['ref']->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to read inquiry.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to load inquiry.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Inquiry not found.');
        }

        $data = $snap->data() ?? [];
        VehicleOwnerAuth::assertOwnership($data, $ownerContext);
        $messages = $this->loadSubcollectionMessages($target['ref']);

        return $this->formatInquiry($data, $target['provider_type'], $snap->id(), $messages);
    }

    public function createInquiry(array $ownerContext, array $payload): array
    {
        $db = $this->ensureDb();
        $providerType = (string) $payload['provider_type'];
        $providerId = (string) $payload['provider_id'];

        if (!isset(self::INQUIRY_COLLECTIONS[$providerType])) {
            throw new HttpException(422, 'Unsupported provider type.');
        }

        try {
            // Verify provider eligibility
            $provSnap = $db->collection('providers')->document($providerId)->snapshot();
            if (!$provSnap->exists()) {
                throw new HttpException(404, 'Selected provider was not found.');
            }
            $provData = $provSnap->data() ?? [];
            if (!ProviderEligibility::isEligible($provData, [$providerType])) {
                throw new HttpException(404, 'Selected provider is currently unavailable.');
            }

            // Validate optional part ownership
            if (!empty($payload['part_id'])) {
                $partSnap = $db->collection('spare_parts')->document((string) $payload['part_id'])->snapshot();
                if (!$partSnap->exists() || (string) (($partSnap->data() ?? [])['shop_id'] ?? '') !== $providerId) {
                    throw new HttpException(422, 'Referenced spare part does not belong to the selected shop.');
                }
            }

            // Validate optional service ownership
            if (!empty($payload['service_id'])) {
                $srvSnap = $db->collection('services_catalog')->document((string) $payload['service_id'])->snapshot();
                if (!$srvSnap->exists() || (string) (($srvSnap->data() ?? [])['garage_id'] ?? '') !== $providerId) {
                    throw new HttpException(422, 'Referenced service does not belong to the selected service centre.');
                }
            }

            // Validate optional owner-owned records & recipient consistency (VO-102)
            foreach ([
                'vehicle_id' => 'vehicles',
                'booking_id' => 'service_bookings',
                'request_id' => 'mechanic_requests',
            ] as $field => $col) {
                if (!empty($payload[$field])) {
                    $relSnap = $db->collection($col)->document((string) $payload[$field])->snapshot();
                    if (!$relSnap->exists()) {
                        throw new HttpException(422, "Referenced {$field} was not found.");
                    }
                    $relData = $relSnap->data() ?? [];
                    VehicleOwnerAuth::assertOwnership($relData, $ownerContext);

                    if ($field === 'booking_id') {
                        $bookingProvId = (string) ($relData['provider_id'] ?? $relData['service_centre_id'] ?? '');
                        if ($providerType !== 'garage' || ($bookingProvId !== '' && $bookingProvId !== $providerId)) {
                            throw new HttpException(422, 'Referenced service booking does not belong to the selected service centre.');
                        }
                    }
                    if ($field === 'request_id') {
                        $reqMechId = (string) ($relData['mechanic_id'] ?? '');
                        if ($providerType !== 'mechanic' || ($reqMechId !== '' && $reqMechId !== $providerId)) {
                            throw new HttpException(422, 'Referenced mechanic request does not belong to the selected mechanic.');
                        }
                    }
                }
            }

            $collection = self::INQUIRY_COLLECTIONS[$providerType];
            $docId = 'inq_' . Str::random(20);
            $now = now()->toIso8601String();
            $providerName = (string) ($provData['business_name'] ?? $provData['owner_name'] ?? 'Provider');

            $foreignKeyField = match ($providerType) {
                'shop'     => 'shop_id',
                'garage'   => 'garage_id',
                'mechanic' => 'mechanic_id',
            };

            $docData = [
                'id'            => $docId,
                'owner_uid'     => $ownerContext['firebase_uid'],
                'owner_id'      => $ownerContext['user_doc_id'],
                'customer_name' => (string) ($ownerContext['name'] ?? 'Vehicle Owner'),
                'provider_type' => $providerType,
                'provider_id'   => $providerId,
                $foreignKeyField=> $providerId,
                'provider_name' => $providerName,
                'subject'       => trim((string) $payload['subject']),
                'message'       => trim((string) $payload['message']),
                'status'        => 'pending',
                'owner_closed'  => false,
                'part_id'       => $payload['part_id'] ?? null,
                'service_id'    => $payload['service_id'] ?? null,
                'vehicle_id'    => $payload['vehicle_id'] ?? null,
                'booking_id'    => $payload['booking_id'] ?? null,
                'request_id'    => $payload['request_id'] ?? null,
                'created_at'    => $now,
                'updated_at'    => $now,
            ];

            $db->collection($collection)->document($docId)->set($docData);

            return $this->formatInquiry($docData, $providerType, $docId);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to create inquiry.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to create inquiry.');
        }
    }

    public function replyToInquiry(array $ownerContext, string $inquiryId, string $message): array
    {
        $db = $this->ensureDb();
        $target = $this->resolveInquiryTarget($db, $inquiryId);
        $docRef = $target['ref'];
        $msgId = 'msg_' . Str::random(16);
        $msgRef = $docRef->collection('messages')->document($msgId);
        $now = now()->toIso8601String();

        try {
            $updated = $db->runTransaction(function ($transaction) use ($docRef, $msgRef, $msgId, $ownerContext, $message, $now) {
                $snap = $transaction->snapshot($docRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Inquiry not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                if (self::mapInquiryStatus($current) === 'Closed') {
                    throw new HttpException(409, 'Cannot reply to a closed inquiry.');
                }

                $transaction->set($msgRef, [
                    'id'          => $msgId,
                    'sender_role' => 'vehicle_owner',
                    'sender_name' => (string) ($ownerContext['name'] ?? 'Vehicle Owner'),
                    'text'        => trim($message),
                    'created_at'  => $now,
                ]);

                $transaction->set($docRef, [
                    'status'     => 'pending',
                    'updated_at' => $now,
                ], ['merge' => true]);

                return array_merge($current, ['status' => 'pending', 'updated_at' => $now]);
            });

            $messages = $this->loadSubcollectionMessages($docRef);
            return $this->formatInquiry($updated, $target['provider_type'], $target['doc_id'], $messages);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to reply to inquiry.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to send inquiry reply.');
        }
    }

    public function closeInquiry(array $ownerContext, string $inquiryId): array
    {
        $db = $this->ensureDb();
        $target = $this->resolveInquiryTarget($db, $inquiryId);
        $docRef = $target['ref'];
        $now = now()->toIso8601String();

        try {
            $updated = $db->runTransaction(function ($transaction) use ($docRef, $ownerContext, $now) {
                $snap = $transaction->snapshot($docRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Inquiry not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                if (!empty($current['owner_closed'])) {
                    return $current;
                }

                $updates = [
                    'owner_closed' => true,
                    'closed_at'    => $now,
                    'updated_at'   => $now,
                ];
                $transaction->set($docRef, $updates, ['merge' => true]);

                return array_merge($current, $updates);
            });

            $messages = $this->loadSubcollectionMessages($docRef);
            return $this->formatInquiry($updated, $target['provider_type'], $target['doc_id'], $messages);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to close inquiry.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to close inquiry.');
        }
    }

    public function listSupportTickets(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $uid = $ownerContext['firebase_uid'];

        try {
            $docs = $db->collection('support_tickets')
                ->where('owner_uid', '=', $uid)
                ->limit(self::MAX_BATCH_SCAN)
                ->documents();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to list tickets.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to load support tickets.');
        }

        $category = strtolower(trim((string) ($filters['category'] ?? 'all')));
        $priority = strtolower(trim((string) ($filters['priority'] ?? 'all')));
        $status = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $term = strtolower(trim((string) ($filters['q'] ?? '')));

        $items = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $data = $doc->data() ?? [];
            VehicleOwnerAuth::assertOwnership($data, $ownerContext);
            $formatted = $this->formatTicket($data, $doc->id());

            if ($category !== '' && $category !== 'all' && strtolower($formatted['category']) !== $category) {
                continue;
            }
            if ($priority !== '' && $priority !== 'all' && strtolower($formatted['priority']) !== $priority) {
                continue;
            }
            if ($status !== '' && $status !== 'all' && $formatted['canonical_status'] !== $status && strtolower($formatted['status']) !== $status) {
                continue;
            }
            if ($term !== '') {
                $haystack = strtolower(implode(' ', [
                    $formatted['ticket_reference'],
                    $formatted['subject'],
                    $formatted['description'],
                ]));
                if (!str_contains($haystack, $term)) {
                    continue;
                }
            }

            $items[] = $formatted;
        }

        usort($items, static fn (array $a, array $b): int => strcmp((string) ($b['updated_at'] ?? ''), (string) ($a['updated_at'] ?? '')));

        return [
            'items'                => $items,
            'search_coverage_note' => 'Bounded owner-scoped retrieval (up to ' . self::MAX_BATCH_SCAN . ' tickets).',
        ];
    }

    public function getSupportTicket(array $ownerContext, string $ticketId): array
    {
        $db = $this->ensureDb();
        $ref = $db->collection('support_tickets')->document($ticketId);

        try {
            $snap = $ref->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to read ticket.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to load support ticket.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Support ticket not found.');
        }

        $data = $snap->data() ?? [];
        VehicleOwnerAuth::assertOwnership($data, $ownerContext);
        $messages = $this->loadSubcollectionMessages($ref);

        return $this->formatTicket($data, $snap->id(), $messages);
    }

    public function createSupportTicket(array $ownerContext, array $payload): array
    {
        $db = $this->ensureDb();

        try {
            if (!empty($payload['related_activity_type']) && !empty($payload['related_activity_id'])) {
                $col = match ($payload['related_activity_type']) {
                    'service_booking'  => 'service_bookings',
                    'mechanic_request' => 'mechanic_requests',
                    'vehicle'          => 'vehicles',
                    'diagnosis'        => 'diagnosis_logs',
                    default            => throw new HttpException(422, 'Unsupported related activity type.'),
                };
                $relSnap = $db->collection($col)->document((string) $payload['related_activity_id'])->snapshot();
                if (!$relSnap->exists()) {
                    throw new HttpException(422, 'Referenced activity was not found.');
                }
                VehicleOwnerAuth::assertOwnership($relSnap->data() ?? [], $ownerContext);
            }

            $docId = 'tkt_' . Str::random(20);
            $now = now()->toIso8601String();
            $refCode = 'TKT-' . strtoupper(substr(hash('sha256', $docId), 0, 6));

            $docData = [
                'id'                    => $docId,
                'owner_uid'             => $ownerContext['firebase_uid'],
                'owner_id'              => $ownerContext['user_doc_id'],
                'owner_name'            => (string) ($ownerContext['name'] ?? 'Vehicle Owner'),
                'ticket_reference'      => $refCode,
                'category'              => trim((string) $payload['category']),
                'priority'              => trim((string) $payload['priority']),
                'subject'               => trim((string) $payload['subject']),
                'description'           => trim((string) $payload['description']),
                'related_activity_type' => $payload['related_activity_type'] ?? null,
                'related_activity_id'   => $payload['related_activity_id'] ?? null,
                'status'                => 'open',
                'closed_at'             => null,
                'created_at'            => $now,
                'updated_at'            => $now,
            ];

            $db->collection('support_tickets')->document($docId)->set($docData);

            return $this->formatTicket($docData, $docId);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to create ticket.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to create support ticket.');
        }
    }

    public function replyToSupportTicket(array $ownerContext, string $ticketId, string $message): array
    {
        $db = $this->ensureDb();
        $ref = $db->collection('support_tickets')->document($ticketId);
        $msgId = 'msg_' . Str::random(16);
        $msgRef = $ref->collection('messages')->document($msgId);
        $now = now()->toIso8601String();

        try {
            $updated = $db->runTransaction(function ($transaction) use ($ref, $msgRef, $msgId, $ownerContext, $message, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Support ticket not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                if (strtolower((string) ($current['status'] ?? '')) === 'closed') {
                    throw new HttpException(409, 'Cannot reply to a closed support ticket.');
                }

                $transaction->set($msgRef, [
                    'id'          => $msgId,
                    'sender_role' => 'vehicle_owner',
                    'sender_name' => (string) ($ownerContext['name'] ?? 'Vehicle Owner'),
                    'text'        => trim($message),
                    'created_at'  => $now,
                ]);

                $transaction->set($ref, ['updated_at' => $now], ['merge' => true]);

                return array_merge($current, ['updated_at' => $now]);
            });

            $messages = $this->loadSubcollectionMessages($ref);
            return $this->formatTicket($updated, $ticketId, $messages);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to reply to ticket.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to send ticket reply.');
        }
    }

    public function closeSupportTicket(array $ownerContext, string $ticketId): array
    {
        $db = $this->ensureDb();
        $ref = $db->collection('support_tickets')->document($ticketId);
        $now = now()->toIso8601String();

        try {
            $updated = $db->runTransaction(function ($transaction) use ($ref, $ownerContext, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Support ticket not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                if (strtolower((string) ($current['status'] ?? '')) === 'closed') {
                    return $current;
                }

                $updates = [
                    'status'     => 'closed',
                    'closed_at'  => $now,
                    'updated_at' => $now,
                ];
                $transaction->set($ref, $updates, ['merge' => true]);

                return array_merge($current, $updates);
            });

            $messages = $this->loadSubcollectionMessages($ref);
            return $this->formatTicket($updated, $ticketId, $messages);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerCommunicationService: Failed to close ticket.', ['error' => $e->getMessage()]);
            throw new HttpException(503, 'Unable to close support ticket.');
        }
    }
}
