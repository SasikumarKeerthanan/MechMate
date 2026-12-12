<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerSparePartServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerVehicleService;
use App\Support\VehicleOwnerAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class VehicleOwnerSparePartController extends Controller
{
    public function __construct(
        private readonly VehicleOwnerSparePartServiceInterface $sparePartService,
    ) {}

    public function categories(Request $request): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'categories' => $this->sparePartService->getCategories(),
        ]);
    }

    public function filterOptions(Request $request): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'filters' => $this->sparePartService->getFilterOptions(),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'q'             => ['sometimes', 'nullable', 'string', 'max:120'],
            'category'      => ['sometimes', 'nullable', 'string', 'max:80'],
            'brand'         => ['sometimes', 'nullable', 'string', 'max:80'],
            'availability'  => ['sometimes', 'nullable', 'string', 'in:all,in_stock,low_stock,out_of_stock'],
            'condition'     => ['sometimes', 'nullable', 'string', 'max:40'],
            'with_warranty' => ['sometimes', 'nullable', 'in:0,1,true,false'],
            'compatibility' => ['sometimes', 'nullable', 'string', 'in:all,compatible,universal,unconfirmed,incompatible'],
            'min_price'     => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'max_price'     => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'sort'          => ['sometimes', 'nullable', 'string', 'in:price_asc,price_desc,name_asc,updated_desc,availability'],
            'limit'         => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'cursor'        => ['sometimes', 'nullable', 'string', 'max:256'],
            'vehicle_id'    => ['sometimes', 'nullable', 'string', 'max:128'],
            'vehicle_type'  => ['sometimes', 'nullable', 'string', 'max:40'],
            'vehicle_brand' => ['sometimes', 'nullable', 'string', 'max:60'],
            'vehicle_model' => ['sometimes', 'nullable', 'string', 'max:80'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid search parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $v = $validator->validated();
        if (isset($v['min_price'], $v['max_price']) && (float) $v['min_price'] > (float) $v['max_price']) {
            return VehicleOwnerAuth::error(
                'Minimum price cannot exceed maximum price.',
                422,
                ['errors' => ['min_price' => ['Minimum price cannot exceed maximum price.']]]
            );
        }

        $vehicleContext = $this->extractVehicleContext($v);
        if (isset($vehicleContext['error'])) {
            return VehicleOwnerAuth::error($vehicleContext['error'], 422);
        }

        $filters = [
            'q'               => $v['q'] ?? '',
            'category'        => $v['category'] ?? 'all',
            'brand'           => $v['brand'] ?? 'all',
            'availability'    => $v['availability'] ?? 'all',
            'condition'       => $v['condition'] ?? 'all',
            'with_warranty'   => in_array($v['with_warranty'] ?? false, [true, 1, '1', 'true'], true),
            'compatibility'   => $v['compatibility'] ?? 'all',
            'min_price'       => $v['min_price'] ?? null,
            'max_price'       => $v['max_price'] ?? null,
            'sort'            => $v['sort'] ?? 'updated_desc',
            'limit'           => $v['limit'] ?? 20,
            'cursor'          => $v['cursor'] ?? null,
            'vehicle_context' => $vehicleContext['context'] ?? null,
        ];

        $result = $this->sparePartService->searchSpareParts($owner, $filters);

        return VehicleOwnerAuth::success($result);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $vehicleContext = $this->extractVehicleContext($request->only(['vehicle_id', 'vehicle_type', 'vehicle_brand', 'vehicle_model']));
        if (isset($vehicleContext['error'])) {
            return VehicleOwnerAuth::error($vehicleContext['error'], 422);
        }

        $part = $this->sparePartService->getSparePart($owner, $id, $vehicleContext['context'] ?? null);

        return VehicleOwnerAuth::success(['part' => $part]);
    }

    public function compare(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'part_ids'      => ['required', 'array', 'min:2', 'max:4'],
            'part_ids.*'    => ['required', 'string', 'distinct', 'max:128'],
            'vehicle_id'    => ['sometimes', 'nullable', 'string', 'max:128'],
            'vehicle_type'  => ['sometimes', 'nullable', 'string', 'max:40'],
            'vehicle_brand' => ['sometimes', 'nullable', 'string', 'max:60'],
            'vehicle_model' => ['sometimes', 'nullable', 'string', 'max:80'],
        ], [
            'part_ids.min'        => 'Select at least 2 spare parts to compare.',
            'part_ids.max'        => 'You can compare at most 4 spare parts at once.',
            'part_ids.*.distinct' => 'Duplicate spare part offers cannot be compared.',
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid comparison request.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $v = $validator->validated();
        $vehicleContext = $this->extractVehicleContext($v);
        if (isset($vehicleContext['error'])) {
            return VehicleOwnerAuth::error($vehicleContext['error'], 422);
        }

        $result = $this->sparePartService->compareSpareParts($owner, $v['part_ids'], $vehicleContext['context'] ?? null);

        return VehicleOwnerAuth::success($result);
    }

    public function showShop(Request $request, string $id): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);
        $shop = $this->sparePartService->getPublicShop($id);

        return VehicleOwnerAuth::success(['shop' => $shop]);
    }

    private function extractVehicleContext(array $v): array
    {
        if (!empty($v['vehicle_id'])) {
            return ['context' => ['vehicle_id' => trim((string) $v['vehicle_id'])]];
        }

        if (!empty($v['vehicle_type']) || !empty($v['vehicle_brand']) || !empty($v['vehicle_model'])) {
            $type = trim((string) ($v['vehicle_type'] ?? ''));
            $brand = trim((string) ($v['vehicle_brand'] ?? ''));
            $model = trim((string) ($v['vehicle_model'] ?? ''));

            if (!FirebaseVehicleOwnerVehicleService::isValidVehicleCombination($type, $brand, $model)) {
                return ['error' => 'Invalid manual vehicle type, brand, and model combination.'];
            }

            return [
                'context' => [
                    'vehicle_type' => $type,
                    'brand'        => $brand,
                    'model'        => $model,
                ],
            ];
        }

        return ['context' => null];
    }
}
