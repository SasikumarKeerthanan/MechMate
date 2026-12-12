<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerDashboardServiceInterface;
use App\Support\VehicleOwnerAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class VehicleOwnerDashboardController extends Controller
{
    public function __construct(
        private readonly VehicleOwnerDashboardServiceInterface $dashboardService,
    ) {}

    public function summary(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'dashboard' => $this->dashboardService->getSummary($owner),
        ]);
    }

    public function recentActivities(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'limit' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:25'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid recent activities parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $limit = (int) ($validator->validated()['limit'] ?? 10);

        return VehicleOwnerAuth::success($this->dashboardService->getRecentActivities($owner, $limit));
    }
}
