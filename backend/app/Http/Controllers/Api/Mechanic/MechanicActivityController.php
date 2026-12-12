<?php

namespace App\Http\Controllers\Api\Mechanic;

use App\Http\Controllers\Controller;
use App\Services\Contracts\MechanicActivityServiceInterface;
use App\Support\MechanicAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class MechanicActivityController extends Controller
{
    public function __construct(
        private readonly MechanicActivityServiceInterface $activityService,
    ) {}

    public function assistanceRequests(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $filters = $this->validateFilters($request, ['pending', 'all']);
        $result = $this->activityService->getAssistanceRequests($mechanic, $filters);

        return MechanicAuth::success($result);
    }

    public function showAssistanceRequest(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $record = $this->activityService->getAssistanceRequest($mechanic, $id);

        return MechanicAuth::success(['request' => $record]);
    }

    public function activeJobs(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $filters = $this->validateFilters($request, ['all', 'accepted', 'en_route', 'arrived', 'in_progress']);
        $result = $this->activityService->getActiveJobs($mechanic, $filters);

        return MechanicAuth::success($result);
    }

    public function showActiveJob(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $job = $this->activityService->getActiveJob($mechanic, $id);

        return MechanicAuth::success(['job' => $job]);
    }

    public function jobHistory(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $filters = $this->validateHistoryFilters($request);
        $result = $this->activityService->getJobHistory($mechanic, $filters);

        return MechanicAuth::success($result);
    }

    public function showJobHistory(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $job = $this->activityService->getJobHistoryDetails($mechanic, $id);

        return MechanicAuth::success(['job' => $job]);
    }

    private function validateFilters(Request $request, array $allowedStatuses): array
    {
        $validator = Validator::make($request->query(), [
            'q'         => ['sometimes', 'nullable', 'string', 'max:100'],
            'status'    => ['sometimes', 'nullable', 'string', Rule::in($allowedStatuses)],
            'from_date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to_date'   => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'sort'      => ['sometimes', 'nullable', 'string', Rule::in(['newest', 'oldest'])],
            'limit'     => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'cursor'    => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        if ($validator->fails()) {
            abort(MechanicAuth::error('Invalid filter parameters.', 422, ['errors' => $validator->errors()->toArray()]));
        }

        $validated = $validator->validated();
        if (
            !empty($validated['from_date']) &&
            !empty($validated['to_date']) &&
            $validated['from_date'] > $validated['to_date']
        ) {
            abort(MechanicAuth::error('from_date cannot be later than to_date.', 422));
        }

        return $validated;
    }

    private function validateHistoryFilters(Request $request): array
    {
        $validator = Validator::make($request->query(), [
            'q'                  => ['sometimes', 'nullable', 'string', 'max:100'],
            'search'             => ['sometimes', 'nullable', 'string', 'max:100'],
            'status'             => ['sometimes', 'nullable', 'string', Rule::in(['all', 'completed', 'cancelled'])],
            'type'               => ['sometimes', 'nullable', 'string', Rule::in(['all', 'completed', 'cancelled'])],
            'vehicle_type'       => ['sometimes', 'nullable', 'string', 'max:60'],
            'breakdown_category' => ['sometimes', 'nullable', 'string', 'max:80'],
            'category'           => ['sometimes', 'nullable', 'string', 'max:80'],
            'from_date'          => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'from'               => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to_date'            => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to'                 => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'sort'               => ['sometimes', 'nullable', 'string', Rule::in(['newest', 'oldest', 'vehicle_asc', 'cost_desc', 'cost_asc'])],
            'limit'              => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'cursor'             => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        if ($validator->fails()) {
            abort(MechanicAuth::error('Invalid history filter parameters.', 422, ['errors' => $validator->errors()->toArray()]));
        }

        $validated = $validator->validated();
        $fromDate = $validated['from_date'] ?? ($validated['from'] ?? null);
        $toDate = $validated['to_date'] ?? ($validated['to'] ?? null);

        if (!empty($fromDate) && !empty($toDate) && $fromDate > $toDate) {
            abort(MechanicAuth::error('from_date cannot be later than to_date.', 422));
        }

        return [
            'q'                  => $validated['q'] ?? ($validated['search'] ?? null),
            'status'             => $validated['status'] ?? ($validated['type'] ?? 'all'),
            'vehicle_type'       => $validated['vehicle_type'] ?? null,
            'breakdown_category' => $validated['breakdown_category'] ?? ($validated['category'] ?? null),
            'from_date'          => $fromDate,
            'to_date'            => $toDate,
            'sort'               => $validated['sort'] ?? 'newest',
            'limit'              => $validated['limit'] ?? 20,
            'cursor'             => $validated['cursor'] ?? null,
        ];
    }
}
