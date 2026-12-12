<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerSparePartServiceInterface;
use App\Services\Contracts\VehicleOwnerVehicleServiceInterface;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerSparePartService implements VehicleOwnerSparePartServiceInterface
{
    private const APPROVED_STATUSES = ['approved', 'active'];
    private const MAX_BATCH_SCAN = 200;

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
            Log::error('FirebaseVehicleOwnerSparePartService: Firestore initialization failed.', [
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
     * Resolve authoritative provider eligibility for a shop_id.
     * Excludes pending, rejected, suspended, inactive, or email-unverified providers.
     */
    private function resolveEligibleShop(FirestoreClient $db, string $shopId, array &$cache): ?array
    {
        if ($shopId === '') {
            return null;
        }
        if (array_key_exists($shopId, $cache)) {
            return $cache[$shopId];
        }

        $providerData = $this->findDocData($db->collection('providers'), $shopId);
        if (!$providerData) {
            $cache[$shopId] = null;
            return null;
        }

        $status = strtolower((string) ($providerData['status'] ?? ''));
        $approval = strtolower((string) ($providerData['approval_status'] ?? $status));
        $emailVerified = (bool) ($providerData['email_verified'] ?? false);
        $type = strtolower((string) ($providerData['type'] ?? 'shop'));

        if (
            !in_array($status, self::APPROVED_STATUSES, true) ||
            $approval !== 'approved' ||
            !$emailVerified ||
            !in_array($type, ['shop', 'spare_part_shop', 'shop_owner'], true)
        ) {
            $cache[$shopId] = null;
            return null;
        }

        $shopData = $this->findDocData($db->collection('shops'), $shopId) ?? [];

        $publicShop = [
            'id'                => (string) ($shopData['id'] ?? $providerData['id'] ?? $shopId),
            'business_name'     => (string) ($shopData['name'] ?? $shopData['business_name'] ?? $providerData['business_name'] ?? 'Spare Part Shop'),
            'city'              => (string) ($shopData['city'] ?? $providerData['city'] ?? ''),
            'district'          => (string) ($shopData['district'] ?? $providerData['district'] ?? ''),
            'address'           => (string) ($shopData['address'] ?? $providerData['address'] ?? ''),
            'phone'             => (string) ($shopData['phone'] ?? $providerData['phone'] ?? ''),
            'opening_hours'     => $shopData['opening_hours'] ?? null,
            'description'       => $shopData['description'] ?? null,
            'specialty'         => $shopData['specialty'] ?? $providerData['specialty'] ?? null,
            'image_url'         => $this->sanitizePublicUrl($shopData['logo_url'] ?? $shopData['cover_url'] ?? null),
            'verified_provider' => true,
        ];

        $cache[$shopId] = $publicShop;
        return $publicShop;
    }

    private function findDocData($collection, string $id): ?array
    {
        $direct = $collection->document($id)->snapshot();
        if ($direct->exists()) {
            $data = $direct->data() ?? [];
            $data['id'] = (string) ($data['id'] ?? $direct->id());
            return $data;
        }

        $queries = [
            $collection->where('id', '=', $id)->limit(1)->documents(),
        ];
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

    private function sanitizePublicUrl(?string $url): ?string
    {
        if (!is_string($url) || trim($url) === '') {
            return null;
        }
        $trimmed = trim($url);
        if (!preg_match('#^https?://#i', $trimmed)) {
            return null;
        }
        return $trimmed;
    }

    private function isListingVisible(array $data): bool
    {
        if (!empty($data['deleted']) || !empty($data['is_deleted'])) {
            return false;
        }
        if (array_key_exists('published', $data) && $data['published'] === false) {
            return false;
        }
        return true;
    }

    public static function evaluateCompatibility(array $part, ?array $vehicle): array
    {
        if (!$vehicle) {
            return ['status' => 'unconfirmed', 'label' => 'Select vehicle to check fit'];
        }

        $compatList = is_array($part['vehicle_compatibility'] ?? null)
            ? $part['vehicle_compatibility']
            : (isset($part['vehicle_compatibility']) && is_string($part['vehicle_compatibility']) ? [$part['vehicle_compatibility']] : []);

        $normalizedCompat = array_map(static fn ($v) => strtolower(trim((string) $v)), $compatList);
        if (
            !empty($part['universal_fit']) ||
            in_array('all models', $normalizedCompat, true) ||
            in_array('universal', $normalizedCompat, true)
        ) {
            return ['status' => 'universal', 'label' => 'Universal fit'];
        }

        $types = array_values(array_filter((array) ($part['compatible_vehicle_types'] ?? [])));
        $makes = array_values(array_filter((array) ($part['compatible_makes'] ?? [])));
        $models = array_values(array_filter((array) ($part['compatible_models'] ?? [])));

        $vType = trim((string) ($vehicle['vehicle_type'] ?? ''));
        $vBrand = trim((string) ($vehicle['brand'] ?? ''));
        $vModel = trim((string) ($vehicle['model'] ?? ''));

        if (empty($makes) && empty($models) && empty($compatList)) {
            return ['status' => 'unconfirmed', 'label' => 'Compatibility not confirmed'];
        }

        if (!empty($makes) || !empty($models)) {
            $typeOk = empty($types) || in_array($vType, $types, true);
            $makeOk = empty($makes) || in_array($vBrand, $makes, true);
            $modelOk = empty($models) || in_array($vModel, $models, true);

            if ($typeOk && $makeOk && $modelOk && (!empty($makes) || !empty($models))) {
                return ['status' => 'compatible', 'label' => 'Compatible'];
            }
            if ((!empty($makes) && !$makeOk) || (!empty($models) && !$modelOk)) {
                return ['status' => 'incompatible', 'label' => 'Not compatible'];
            }
            return ['status' => 'unconfirmed', 'label' => 'Compatibility not confirmed'];
        }

        // Fallback to Shop Owner `vehicle_compatibility` text list only when explicit brand+model match exists
        if ($vBrand !== '' && $vModel !== '') {
            $target = strtolower("{$vBrand} {$vModel}");
            foreach ($normalizedCompat as $entry) {
                if (str_contains($entry, $target)) {
                    return ['status' => 'compatible', 'label' => 'Compatible'];
                }
            }
        }

        return ['status' => 'unconfirmed', 'label' => 'Compatibility not confirmed'];
    }

    private function formatPublicPart(array $data, array $shop, ?array $vehicleContext): array
    {
        $price = isset($data['price']) && is_numeric($data['price']) ? (float) $data['price'] : null;
        $qty = isset($data['stock_quantity']) && is_numeric($data['stock_quantity']) ? (int) $data['stock_quantity'] : null;
        $availability = (string) ($data['availability'] ?? ($qty === null ? 'unconfirmed' : ($qty > 5 ? 'in_stock' : ($qty > 0 ? 'low_stock' : 'out_of_stock'))));

        return [
            'id'                       => (string) ($data['id'] ?? ''),
            'shop_id'                  => $shop['id'],
            'shop_name'                => $shop['business_name'],
            'shop_city'                => $shop['city'],
            'name'                     => (string) ($data['name'] ?? 'Spare Part'),
            'part_number'              => $data['part_number'] ?? null,
            'category'                 => $data['category'] ?? null,
            'brand'                    => $data['brand'] ?? null,
            'variant'                  => $data['variant'] ?? ($data['model'] ?? null),
            'specifications'           => $data['specifications'] ?? null,
            'unit_of_sale'             => $data['unit_of_sale'] ?? 'Each',
            'currency'                 => $data['currency'] ?? 'LKR',
            'price'                    => $price,
            'stock_quantity'           => $qty,
            'availability'             => $availability,
            'condition'                => $data['condition'] ?? null,
            'warranty'                 => $data['warranty'] ?? null,
            'description'              => $data['description'] ?? null,
            'image_url'                => $this->sanitizePublicUrl($data['image_url'] ?? null),
            'universal_fit'            => (bool) ($data['universal_fit'] ?? false),
            'compatible_vehicle_types' => array_values((array) ($data['compatible_vehicle_types'] ?? [])),
            'compatible_makes'         => array_values((array) ($data['compatible_makes'] ?? [])),
            'compatible_models'        => array_values((array) ($data['compatible_models'] ?? [])),
            'vehicle_compatibility'    => $data['vehicle_compatibility'] ?? [],
            'compatibility'            => self::evaluateCompatibility($data, $vehicleContext),
            'last_updated'             => $data['updated_at'] ?? $data['created_at'] ?? null,
        ];
    }

    public function getCategories(): array
    {
        $db = $this->ensureDb();
        try {
            $docs = $db->collection('categories_parts')->limit(100)->documents();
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
            Log::error('FirebaseVehicleOwnerSparePartService: Failed to load part categories.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load spare part categories.');
        }
    }

    public function getFilterOptions(): array
    {
        return [
            'categories'            => $this->getCategories(),
            'stock_statuses'        => ['in_stock', 'low_stock', 'out_of_stock'],
            'conditions'            => ['Brand New', 'Reconditioned', 'Used'],
            'compatibility_options' => ['all', 'compatible', 'universal', 'unconfirmed', 'incompatible'],
            'sort_options'          => ['price_asc', 'price_desc', 'name_asc', 'updated_desc', 'availability'],
        ];
    }

    private function resolveVehicleContext(array $ownerContext, ?array $vehicleContext): ?array
    {
        if (!$vehicleContext) {
            return null;
        }
        if (!empty($vehicleContext['vehicle_id'])) {
            $vs = $this->vehicleService ?? app(VehicleOwnerVehicleServiceInterface::class);
            return $vs->getVehicle($ownerContext, (string) $vehicleContext['vehicle_id']);
        }
        if (!empty($vehicleContext['vehicle_type']) && !empty($vehicleContext['brand']) && !empty($vehicleContext['model'])) {
            return $vehicleContext;
        }
        return null;
    }

    public function searchSpareParts(array $ownerContext, array $filters): array
    {
        $db = $this->ensureDb();
        $resolvedVehicle = $this->resolveVehicleContext($ownerContext, $filters['vehicle_context'] ?? null);
        $shopCache = [];

        try {
            $query = $db->collection('spare_parts');
            if (!empty($filters['category']) && $filters['category'] !== 'all') {
                $query = $query->where('category', '=', (string) $filters['category']);
            }
            $docs = $query->limit(self::MAX_BATCH_SCAN)->documents();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerSparePartService: Spare part search failed.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to search spare parts.');
        }

        $term = strtolower(trim((string) ($filters['q'] ?? '')));
        $brandFilter = trim((string) ($filters['brand'] ?? ''));
        $availabilityFilter = trim((string) ($filters['availability'] ?? ''));
        $conditionFilter = trim((string) ($filters['condition'] ?? ''));
        $warrantyOnly = !empty($filters['with_warranty']);
        $compatFilter = trim((string) ($filters['compatibility'] ?? ''));
        $minPrice = isset($filters['min_price']) ? (float) $filters['min_price'] : null;
        $maxPrice = isset($filters['max_price']) ? (float) $filters['max_price'] : null;

        $items = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $data = $doc->data() ?? [];
            $data['id'] = (string) ($data['id'] ?? $doc->id());
            if (!$this->isListingVisible($data)) {
                continue;
            }
            $shop = $this->resolveEligibleShop($db, (string) ($data['shop_id'] ?? ''), $shopCache);
            if (!$shop) {
                continue;
            }

            $formatted = $this->formatPublicPart($data, $shop, $resolvedVehicle);

            if ($brandFilter !== '' && $brandFilter !== 'all' && strcasecmp((string) $formatted['brand'], $brandFilter) !== 0) {
                continue;
            }
            if ($availabilityFilter !== '' && $availabilityFilter !== 'all' && $formatted['availability'] !== $availabilityFilter) {
                continue;
            }
            if ($conditionFilter !== '' && $conditionFilter !== 'all' && strcasecmp((string) $formatted['condition'], $conditionFilter) !== 0) {
                continue;
            }
            if ($warrantyOnly && empty($formatted['warranty'])) {
                continue;
            }
            if ($compatFilter !== '' && $compatFilter !== 'all' && $formatted['compatibility']['status'] !== $compatFilter) {
                continue;
            }
            if ($minPrice !== null && ($formatted['price'] === null || $formatted['price'] < $minPrice)) {
                continue;
            }
            if ($maxPrice !== null && ($formatted['price'] === null || $formatted['price'] > $maxPrice)) {
                continue;
            }
            if ($term !== '') {
                $haystack = strtolower(implode(' ', [
                    $formatted['name'] ?? '',
                    $formatted['part_number'] ?? '',
                    $formatted['brand'] ?? '',
                    $formatted['category'] ?? '',
                    $formatted['description'] ?? '',
                    $formatted['shop_name'] ?? '',
                ]));
                if (!str_contains($haystack, $term)) {
                    continue;
                }
            }

            $items[] = $formatted;
        }

        $sortBy = (string) ($filters['sort'] ?? 'updated_desc');
        usort($items, static function (array $a, array $b) use ($sortBy): int {
            return match ($sortBy) {
                'price_asc'  => ($a['price'] ?? INF) <=> ($b['price'] ?? INF),
                'price_desc' => ($b['price'] ?? -INF) <=> ($a['price'] ?? -INF),
                'name_asc'   => strcasecmp($a['name'], $b['name']),
                'availability' => (['in_stock' => 0, 'low_stock' => 1, 'out_of_stock' => 2][$a['availability']] ?? 3)
                    <=> (['in_stock' => 0, 'low_stock' => 1, 'out_of_stock' => 2][$b['availability']] ?? 3),
                default => strcmp((string) ($b['last_updated'] ?? ''), (string) ($a['last_updated'] ?? '')),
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
            'search_coverage_note' => 'Bounded Firestore retrieval (max ' . self::MAX_BATCH_SCAN . ' listings); full-text search indexing is scheduled for Phase 09.',
        ];
    }

    public function getSparePart(array $ownerContext, string $partId, ?array $vehicleContext = null): array
    {
        $db = $this->ensureDb();
        $resolvedVehicle = $this->resolveVehicleContext($ownerContext, $vehicleContext);
        $shopCache = [];

        try {
            $data = $this->findDocData($db->collection('spare_parts'), $partId);
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerSparePartService: Failed to read spare part.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load spare part details.');
        }

        if (!$data || !$this->isListingVisible($data)) {
            throw new HttpException(404, 'Spare part not found.');
        }

        $shop = $this->resolveEligibleShop($db, (string) ($data['shop_id'] ?? ''), $shopCache);
        if (!$shop) {
            throw new HttpException(404, 'Spare part is currently unavailable.');
        }

        return $this->formatPublicPart($data, $shop, $resolvedVehicle);
    }

    public function compareSpareParts(array $ownerContext, array $partIds, ?array $vehicleContext = null): array
    {
        $items = [];
        foreach ($partIds as $id) {
            $items[] = $this->getSparePart($ownerContext, (string) $id, $vehicleContext);
        }

        $evaluation = self::evaluateComparisonEquivalence($items);

        return [
            'items'      => $items,
            'comparison' => $evaluation,
        ];
    }

    /**
     * Evaluate whether compared offers represent equivalent parts and can highlight a lowest price.
     */
    public static function evaluateComparisonEquivalence(array $items): array
    {
        if (count($items) < 2) {
            return [
                'equivalent'             => false,
                'lowest_price'           => null,
                'lowest_price_part_ids'  => [],
                'reason'                 => 'Select at least 2 spare parts to compare.',
            ];
        }

        $norm = static fn (?string $v): string => strtoupper(preg_replace('/[\s_-]+/', '', trim((string) $v)) ?? '');
        $first = $items[0];
        $firstCat = (string) ($first['category'] ?? '');
        $firstCond = (string) ($first['condition'] ?? '');
        $firstUnit = (string) ($first['unit_of_sale'] ?? 'Each');
        $firstCurrency = (string) ($first['currency'] ?? 'LKR');
        $firstPartNo = $norm($first['part_number'] ?? null);
        $firstBrand = $norm($first['brand'] ?? null);
        $firstSpec = $norm($first['specifications'] ?? $first['variant'] ?? null);

        foreach ($items as $item) {
            if (
                (string) ($item['category'] ?? '') !== $firstCat ||
                (string) ($item['condition'] ?? '') !== $firstCond ||
                (string) ($item['unit_of_sale'] ?? 'Each') !== $firstUnit ||
                (string) ($item['currency'] ?? 'LKR') !== $firstCurrency
            ) {
                return [
                    'equivalent'             => false,
                    'lowest_price'           => null,
                    'lowest_price_part_ids'  => [],
                    'reason'                 => 'Selected items differ in category, condition, unit of sale, or currency.',
                ];
            }

            if (
                $firstPartNo === '' ||
                $firstBrand === '' ||
                $norm($item['part_number'] ?? null) !== $firstPartNo ||
                $norm($item['brand'] ?? null) !== $firstBrand ||
                ($firstSpec !== '' && $norm($item['specifications'] ?? $item['variant'] ?? null) !== $firstSpec)
            ) {
                return [
                    'equivalent'             => false,
                    'lowest_price'           => null,
                    'lowest_price_part_ids'  => [],
                    'reason'                 => 'Offers do not share confirmed identical part number, manufacturer, and specifications. Side-by-side comparison is shown without a lowest-price recommendation.',
                ];
            }
        }

        $purchasable = array_values(array_filter(
            $items,
            static fn ($i) => $i['availability'] !== 'out_of_stock' && $i['price'] !== null && $i['price'] > 0
        ));

        if (empty($purchasable)) {
            return [
                'equivalent'             => true,
                'lowest_price'           => null,
                'lowest_price_part_ids'  => [],
                'reason'                 => 'Equivalent offers found, but none currently have purchasable in-stock pricing.',
            ];
        }

        $minPrice = min(array_map(static fn ($i) => $i['price'], $purchasable));
        $lowestIds = array_values(array_map(
            static fn ($i) => $i['id'],
            array_filter($purchasable, static fn ($i) => $i['price'] === $minPrice)
        ));

        return [
            'equivalent'             => true,
            'lowest_price'           => $minPrice,
            'lowest_price_part_ids'  => $lowestIds,
            'reason'                 => 'Equivalent part number and manufacturer across purchasable offers.',
        ];
    }

    public function getPublicShop(string $shopId): array
    {
        $db = $this->ensureDb();
        $cache = [];

        try {
            $shop = $this->resolveEligibleShop($db, $shopId, $cache);
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerSparePartService: Failed to load shop.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load shop information.');
        }

        if (!$shop) {
            throw new HttpException(404, 'Spare part shop not found or unavailable.');
        }

        return $shop;
    }
}
