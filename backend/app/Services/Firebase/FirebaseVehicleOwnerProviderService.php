<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerProviderServiceInterface;
use App\Services\Contracts\VehicleOwnerVehicleServiceInterface;
use App\Support\ProviderEligibility;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerProviderService implements VehicleOwnerProviderServiceInterface
{
    private const MAX_BATCH_SCAN = 150;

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
            Log::error('FirebaseVehicleOwnerProviderService: Firestore initialization failed.', [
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

    private function findDocData($collection, string $id): ?array
    {
        $direct = $collection->document($id)->snapshot();
        if ($direct->exists()) {
            $data = $direct->data() ?? [];
            $data['id'] = (string) ($data['id'] ?? $direct->id());
            return $data;
        }

        $queries = [$collection->where('id', '=', $id)->limit(1)->documents()];
        if (is_numeric($id)) {
            $queries[] = $collection->where('id', '=', (int) $id)->limit(1)->documents();
        }

        foreach ($queries as $docs) {
            foreach ($docs as $doc) {
                if ($doc->exists()) {
                    $data = $doc->data() ?? [];
                    $data['id'] = (string) ($data['id'] ?? $doc->id());
                    return $data;
                }
            }
        }

        return null;
    }

    private function resolveEligibleProvider(FirestoreClient $db, string $providerId): array
    {
        $provider = $this->findDocData($db->collection('providers'), $providerId);
        if (!$provider || !ProviderEligibility::isEligible($provider)) {
            throw new HttpException(404, 'Provider not found or currently unavailable.');
        }

        return $provider;
    }

    private function buildPublicProvider(FirestoreClient $db, array $providerData, bool $includeRelated = false): array
    {
        $id = (string) ($providerData['id'] ?? '');
        $type = ProviderEligibility::normalizeType($providerData['type'] ?? null);

        $detail = [];
        if ($type === 'garage') {
            $detail = $this->findDocData($db->collection('service_centres'), $id) ?? [];
        } elseif ($type === 'shop') {
            $detail = $this->findDocData($db->collection('shops'), $id) ?? [];
        }

        $supportedTypes = [];
        if ($type === 'garage') {
            $svDoc = $this->findDocData($db->collection('supported_vehicles'), $id);
            if ($svDoc && is_array($svDoc['types'] ?? null)) {
                $supportedTypes = array_values(array_filter(array_map('strval', $svDoc['types'])));
            }
        } elseif (is_array($providerData['supported_vehicle_types'] ?? null)) {
            $supportedTypes = array_values(array_filter(array_map('strval', $providerData['supported_vehicle_types'])));
        }

        $reviewsSummary = $this->computePublishedReviews($db, $id);

        $base = [
            'id'                      => $id,
            'provider_type'           => $type,
            'business_name'           => (string) ($detail['business_name'] ?? $detail['name'] ?? $providerData['business_name'] ?? 'Provider'),
            'name'                    => $type === 'mechanic'
                ? (string) ($providerData['business_name'] ?? $providerData['owner_name'] ?? 'Mechanic')
                : (string) ($detail['business_name'] ?? $detail['name'] ?? $providerData['business_name'] ?? 'Provider'),
            'business_category'       => $detail['business_type'] ?? ($type === 'mechanic' ? 'Mechanic' : ($type === 'shop' ? 'Spare Part Shop' : 'Service Centre')),
            'city'                    => (string) ($detail['city'] ?? $providerData['city'] ?? ''),
            'district'                => (string) ($detail['district'] ?? $providerData['district'] ?? ''),
            'address'                 => $type === 'mechanic'
                ? ($providerData['service_area'] ?? $providerData['city'] ?? null)
                : ($detail['address'] ?? $providerData['address'] ?? null),
            'service_area'            => $providerData['service_area'] ?? ($detail['city'] ?? $providerData['city'] ?? null),
            'phone'                   => $type === 'mechanic'
                ? ($providerData['business_phone'] ?? null)
                : ($detail['phone'] ?? $providerData['phone'] ?? null),
            'description'             => $detail['description'] ?? $providerData['description'] ?? null,
            'specialty'               => $detail['specialty'] ?? $providerData['specialty'] ?? null,
            'working_hours'           => $detail['working_hours'] ?? $detail['opening_hours'] ?? null,
            'availability'            => $providerData['availability'] ?? null,
            'experience_years'        => isset($providerData['experience_years']) && is_numeric($providerData['experience_years'])
                ? (int) $providerData['experience_years']
                : null,
            'specialisations'         => array_values(array_filter((array) ($providerData['specialisations'] ?? []))),
            'repair_skills'           => array_values(array_filter((array) ($providerData['repair_skills'] ?? []))),
            'supported_vehicle_types' => $supportedTypes,
            'image_url'               => ProviderEligibility::sanitizePublicUrl($detail['logo_url'] ?? $detail['cover_url'] ?? $providerData['image_url'] ?? null),
            'verified_provider'       => true,
            'average_rating'          => $reviewsSummary['average_rating'],
            'review_count'            => $reviewsSummary['review_count'],
            'updated_at'              => $detail['updated_at'] ?? $providerData['updated_at'] ?? $providerData['created_at'] ?? null,
        ];

        if ($includeRelated) {
            $base['services'] = $type === 'garage' ? $this->fetchGarageServices($db, $id) : [];
            $base['reviews'] = $reviewsSummary['items'];
        }

        return $base;
    }

    private function fetchGarageServices(FirestoreClient $db, string $garageId): array
    {
        $docs = $db->collection('services_catalog')
            ->where('garage_id', '=', $garageId)
            ->limit(100)
            ->documents();

        $services = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $d = $doc->data() ?? [];
            if (!empty($d['deleted']) || !empty($d['is_deleted']) || (array_key_exists('published', $d) && $d['published'] === false)) {
                continue;
            }
            $price = isset($d['estimated_price']) && is_numeric($d['estimated_price']) ? (float) $d['estimated_price'] : null;
            $services[] = [
                'id'                      => (string) ($d['id'] ?? $doc->id()),
                'provider_id'             => $garageId,
                'name'                    => (string) ($d['name'] ?? 'Service'),
                'category'                => $d['category'] ?? null,
                'description'             => $d['description'] ?? null,
                'estimated_price'         => $price,
                'currency'                => $d['currency'] ?? 'LKR',
                'price_type'              => $d['price_type'] ?? ($price !== null ? 'estimated' : 'contact_provider'),
                'estimated_duration'      => $d['estimated_duration'] ?? null,
                'supported_vehicle_types' => array_values((array) ($d['supported_vehicle_types'] ?? [])),
                'availability'            => $d['availability'] ?? null,
            ];
        }

        return $services;
    }

    private function computePublishedReviews(FirestoreClient $db, string $providerId): array
    {
        $docs = $db->collection('reviews')
            ->where('provider_id', '=', $providerId)
            ->limit(100)
            ->documents();

        $items = [];
        $sum = 0;
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $d = $doc->data() ?? [];
            $status = strtolower((string) ($d['status'] ?? ''));
            if ($status !== 'published' || !empty($d['flagged']) || !empty($d['deleted'])) {
                continue;
            }
            $rating = isset($d['rating']) && is_numeric($d['rating']) ? (int) $d['rating'] : 0;
            if ($rating < 1 || $rating > 5) {
                continue;
            }

            $sum += $rating;
            $items[] = [
                'id'             => (string) ($d['id'] ?? $doc->id()),
                'rating'         => $rating,
                'title'          => $d['title'] ?? null,
                'comment'        => (string) ($d['comment'] ?? ''),
                'reviewer_name'  => (string) ($d['user'] ?? $d['reviewer_name'] ?? 'Verified Customer'),
                'created_at'     => $d['created_at'] ?? null,
                'provider_reply' => $d['provider_reply'] ?? null,
            ];
        }

        $count = count($items);
        return [
            'average_rating' => $count > 0 ? round($sum / $count, 1) : null,
            'review_count'   => $count,
            'items'          => $items,
        ];
    }

    public function getServiceCategories(): array
    {
        $db = $this->ensureDb();
        try {
            $docs = $db->collection('categories_services')->limit(100)->documents();
            $categories = [];
            foreach ($docs as $doc) {
                if (!$doc->exists()) {
                    continue;
                }
                $d = $doc->data() ?? [];
                if (array_key_exists('active', $d) && $d['active'] === false) {
                    continue;
                }
                $categories[] = [
                    'id'          => (string) ($d['id'] ?? $doc->id()),
                    'name'        => (string) ($d['name'] ?? ''),
                    'description' => (string) ($d['description'] ?? ''),
                ];
            }
            return array_values(array_filter($categories, static fn ($c) => $c['name'] !== ''));
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerProviderService: Failed to load service categories.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load service categories.');
        }
    }

    public function getFilterOptions(): array
    {
        return [
            'provider_types'       => ['all', 'garage', 'mechanic', 'shop'],
            'service_categories'   => $this->getServiceCategories(),
            'availability_options' => ['all', 'available', 'booking_only', 'busy'],
            'sort_options'         => ['name_asc', 'rating_desc', 'review_count_desc', 'experience_desc', 'updated_desc'],
        ];
    }

    private function resolveVehicleTypeFilter(array $ownerContext, array $filters): ?string
    {
        if (!empty($filters['vehicle_id'])) {
            $vs = $this->vehicleService ?? app(VehicleOwnerVehicleServiceInterface::class);
            $vehicle = $vs->getVehicle($ownerContext, (string) $filters['vehicle_id']);
            return (string) ($vehicle['vehicle_type'] ?? '');
        }
        if (!empty($filters['vehicle_type']) && $filters['vehicle_type'] !== 'all') {
            return (string) $filters['vehicle_type'];
        }
        return null;
    }

    public function listProviders(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $targetVehicleType = $this->resolveVehicleTypeFilter($ownerContext, $filters);

        try {
            $docs = $db->collection('providers')->limit(self::MAX_BATCH_SCAN)->documents();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerProviderService: Failed to list providers.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load providers.');
        }

        $typeFilter = trim((string) ($filters['type'] ?? 'all'));
        $allowedTypes = match ($typeFilter) {
            'garage'   => ['garage'],
            'mechanic' => ['mechanic'],
            'shop'     => ['shop'],
            default    => ['garage', 'mechanic', 'shop'],
        };

        $term = strtolower(trim((string) ($filters['q'] ?? '')));
        $cityFilter = trim((string) ($filters['city'] ?? ''));
        $districtFilter = trim((string) ($filters['district'] ?? ''));
        $categoryFilter = trim((string) ($filters['service_category'] ?? ''));
        $availFilter = trim((string) ($filters['availability'] ?? ''));
        $minRating = isset($filters['min_rating']) && is_numeric($filters['min_rating']) ? (float) $filters['min_rating'] : null;

        $items = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $data = $doc->data() ?? [];
            $data['id'] = (string) ($data['id'] ?? $doc->id());

            if (!ProviderEligibility::isEligible($data, $allowedTypes)) {
                continue;
            }

            $public = $this->buildPublicProvider($db, $data, false);

            if ($cityFilter !== '' && $cityFilter !== 'all' && strcasecmp($public['city'], $cityFilter) !== 0) {
                continue;
            }
            if ($districtFilter !== '' && $districtFilter !== 'all' && strcasecmp($public['district'], $districtFilter) !== 0) {
                continue;
            }
            if ($availFilter !== '' && $availFilter !== 'all' && ($public['availability'] ?? '') !== $availFilter) {
                continue;
            }
            if ($minRating !== null && ($public['average_rating'] === null || $public['average_rating'] < $minRating)) {
                continue;
            }
            if ($targetVehicleType !== null && $targetVehicleType !== '' && !in_array($targetVehicleType, $public['supported_vehicle_types'], true)) {
                continue;
            }
            if ($categoryFilter !== '' && $categoryFilter !== 'all') {
                $catNeedle = strtolower($categoryFilter);
                $specStr = strtolower((string) ($public['specialty'] ?? ''));
                $specs = array_map('strtolower', $public['specialisations']);
                if (!str_contains($specStr, $catNeedle) && !in_array($catNeedle, $specs, true)) {
                    continue;
                }
            }
            if ($term !== '') {
                $haystack = strtolower(implode(' ', array_merge([
                    $public['business_name'],
                    $public['name'],
                    $public['city'],
                    $public['district'],
                    $public['description'] ?? '',
                    $public['specialty'] ?? '',
                ], $public['specialisations'], $public['repair_skills'])));
                if (!str_contains($haystack, $term)) {
                    continue;
                }
            }

            $items[] = $public;
        }

        $sortBy = (string) ($filters['sort'] ?? 'name_asc');
        usort($items, static function (array $a, array $b) use ($sortBy): int {
            return match ($sortBy) {
                'rating_desc'       => ($b['average_rating'] ?? -1) <=> ($a['average_rating'] ?? -1),
                'review_count_desc' => $b['review_count'] <=> $a['review_count'],
                'experience_desc'   => ($b['experience_years'] ?? -1) <=> ($a['experience_years'] ?? -1),
                'updated_desc'      => strcmp((string) ($b['updated_at'] ?? ''), (string) ($a['updated_at'] ?? '')),
                default             => strcasecmp($a['business_name'], $b['business_name']),
            };
        });

        $limit = max(1, min(50, (int) ($filters['limit'] ?? 20)));
        $offset = 0;
        if (!empty($filters['cursor'])) {
            $decoded = json_decode((string) base64_decode((string) $filters['cursor'], true), true);
            if (!is_array($decoded) || !isset($decoded['offset']) || !is_int($decoded['offset']) || $decoded['offset'] < 0) {
                throw new HttpException(422, 'Invalid pagination cursor.');
            }
            $offset = $decoded['offset'];
        }

        $paged = array_slice($items, $offset, $limit);
        $hasMore = ($offset + $limit) < count($items);
        $nextCursor = $hasMore ? base64_encode((string) json_encode(['offset' => $offset + $limit])) : null;

        return [
            'items'                => $paged,
            'has_more'             => $hasMore,
            'next_cursor'          => $nextCursor,
            'search_coverage_note' => 'Bounded Firestore retrieval (max ' . self::MAX_BATCH_SCAN . ' providers); complete geographic & full-text indexing is scheduled for Phases 09 and 16.',
        ];
    }

    public function getProvider(array $ownerContext, string $providerId, ?array $vehicleContext = null): array
    {
        $db = $this->ensureDb();
        if (!empty($vehicleContext['vehicle_id'])) {
            $vs = $this->vehicleService ?? app(VehicleOwnerVehicleServiceInterface::class);
            $vs->getVehicle($ownerContext, (string) $vehicleContext['vehicle_id']);
        }

        $provider = $this->resolveEligibleProvider($db, $providerId);

        return $this->buildPublicProvider($db, $provider, true);
    }

    public function getProviderServices(string $providerId): array
    {
        $db = $this->ensureDb();
        $provider = $this->resolveEligibleProvider($db, $providerId);
        if (ProviderEligibility::normalizeType($provider['type'] ?? null) !== 'garage') {
            return [];
        }

        return $this->fetchGarageServices($db, (string) $provider['id']);
    }

    public function getProviderSupportedVehicles(string $providerId): array
    {
        $db = $this->ensureDb();
        $provider = $this->resolveEligibleProvider($db, $providerId);
        $id = (string) $provider['id'];
        $type = ProviderEligibility::normalizeType($provider['type'] ?? null);

        if ($type === 'garage') {
            $svDoc = $this->findDocData($db->collection('supported_vehicles'), $id);
            $types = ($svDoc && is_array($svDoc['types'] ?? null))
                ? array_values(array_filter(array_map('strval', $svDoc['types'])))
                : [];
            return ['provider_id' => $id, 'supported_vehicle_types' => $types];
        }

        $types = is_array($provider['supported_vehicle_types'] ?? null)
            ? array_values(array_filter(array_map('strval', $provider['supported_vehicle_types'])))
            : [];

        return ['provider_id' => $id, 'supported_vehicle_types' => $types];
    }

    public function getProviderReviews(string $providerId): array
    {
        $db = $this->ensureDb();
        $provider = $this->resolveEligibleProvider($db, $providerId);

        return $this->computePublishedReviews($db, (string) $provider['id']);
    }
}
