<?php

namespace App\Http\Controllers\Api\Mechanic;

use App\Http\Controllers\Controller;
use App\Services\Contracts\MechanicDashboardServiceInterface;
use App\Support\MechanicAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class MechanicDashboardController extends Controller
{
    public function __construct(
        private readonly MechanicDashboardServiceInterface $dashboardService,
    ) {}

    public function summary(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);

        return MechanicAuth::success([
            'dashboard' => $this->dashboardService->getSummary($mechanic),
        ]);
    }

    public function recentActivities(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $validator = Validator::make($request->query(), [
            'limit' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:25'],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Invalid recent activities parameters.', 422, [
                'errors' => $validator->errors()->toArray(),
            ]);
        }

        $limit = (int) ($validator->validated()['limit'] ?? 10);

        return MechanicAuth::success(
            $this->dashboardService->getRecentActivities($mechanic, $limit)
        );
    }
}
