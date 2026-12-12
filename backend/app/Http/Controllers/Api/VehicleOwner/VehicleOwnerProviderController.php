<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerProviderServiceInterface;
use App\Support\VehicleOwnerAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class VehicleOwnerProviderController extends Controller
{
    public function __construct(
        private readonly VehicleOwnerProviderServiceInterface $providerService,
    ) {}

    public function categories(Request $request): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'categories' => $this->providerService->getServiceCategories(),
        ]);
    }

    public function filterOptions(Request $request): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'filters' => $this->providerService->getFilterOptions(),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'q'                => ['sometimes', 'nullable', 'string', 'max:120'],
            'type'             => ['sometimes', 'nullable', 'string', 'in:all,garage,mechanic,shop'],
            'district'         => ['sometimes', 'nullable', 'string', 'max:80'],
            'city'             => ['sometimes', 'nullable', 'string', 'max:80'],
            'service_category' => ['sometimes', 'nullable', 'string', 'max:80'],
            'availability'     => ['sometimes', 'nullable', 'string', 'in:all,available,booking_only,busy'],
            'min_rating'       => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:5'],
            'vehicle_id'       => ['sometimes', 'nullable', 'string', 'max:128'],
            'vehicle_type'     => ['sometimes', 'nullable', 'string', 'max:40'],
            'sort'             => ['sometimes', 'nullable', 'string', 'in:name_asc,rating_desc,review_count_desc,experience_desc,updated_desc'],
            'limit'            => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'cursor'           => ['sometimes', 'nullable', 'string', 'max:256'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid provider filter parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $v = $validator->validated();
        $filters = [
            'q'                => $v['q'] ?? '',
            'type'             => $v['type'] ?? 'all',
            'district'         => $v['district'] ?? 'all',
            'city'             => $v['city'] ?? 'all',
            'service_category' => $v['service_category'] ?? 'all',
            'availability'     => $v['availability'] ?? 'all',
            'min_rating'       => $v['min_rating'] ?? null,
            'vehicle_id'       => $v['vehicle_id'] ?? null,
            'vehicle_type'     => $v['vehicle_type'] ?? null,
            'sort'             => $v['sort'] ?? 'name_asc',
            'limit'            => $v['limit'] ?? 20,
            'cursor'           => $v['cursor'] ?? null,
        ];

        $result = $this->providerService->listProviders($owner, $filters);

        return VehicleOwnerAuth::success($result);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'vehicle_id'   => ['sometimes', 'nullable', 'string', 'max:128'],
            'vehicle_type' => ['sometimes', 'nullable', 'string', 'max:40'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid vehicle context parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $v = $validator->validated();
        $vehicleContext = [];
        if (!empty($v['vehicle_id'])) {
            $vehicleContext['vehicle_id'] = $v['vehicle_id'];
        }
        if (!empty($v['vehicle_type'])) {
            $vehicleContext['vehicle_type'] = $v['vehicle_type'];
        }

        $provider = $this->providerService->getProvider($owner, $id, $vehicleContext ?: null);

        return VehicleOwnerAuth::success(['provider' => $provider]);
    }

    public function services(Request $request, string $id): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'provider_id' => $id,
            'services'    => $this->providerService->getProviderServices($id),
        ]);
    }

    public function supportedVehicles(Request $request, string $id): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'provider_id'             => $id,
            'supported_vehicle_types' => $this->providerService->getProviderSupportedVehicles($id),
        ]);
    }

    public function reviews(Request $request, string $id): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        $result = $this->providerService->getProviderReviews($id);

        return VehicleOwnerAuth::success(array_merge(
            ['provider_id' => $id],
            $result
        ));
    }
}
