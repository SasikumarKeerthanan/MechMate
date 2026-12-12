<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerActivityServiceInterface;
use App\Support\VehicleOwnerAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class VehicleOwnerActivityController extends Controller
{
    public function __construct(
        private readonly VehicleOwnerActivityServiceInterface $activityService,
    ) {}

    private function validateCommonHistoryFilters(Request $request, array $extraRules = []): array|JsonResponse
    {
        $validator = Validator::make($request->all(), array_merge([
            'q'          => ['sometimes', 'nullable', 'string', 'max:120'],
            'vehicle_id' => ['sometimes', 'nullable', 'string', 'max:128'],
            'from_date'  => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to_date'    => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'limit'      => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'cursor'     => ['sometimes', 'nullable', 'string', 'max:512'],
        ], $extraRules));

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid history filter parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $v = $validator->validated();
        if (!empty($v['from_date']) && !empty($v['to_date']) && $v['from_date'] > $v['to_date']) {
            return VehicleOwnerAuth::error(
                'From date cannot be later than To date.',
                422,
                ['errors' => ['from_date' => ['From date cannot be later than To date.']]]
            );
        }

        return $v;
    }

    public function diagnoses(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validated = $this->validateCommonHistoryFilters($request, [
            'severity'          => ['sometimes', 'nullable', 'string', 'in:all,low,medium,high,critical,Low,Medium,High,Critical'],
            'processing_status' => ['sometimes', 'nullable', 'string', 'in:all,completed,failed,incomplete,pending'],
            'sort'              => ['sometimes', 'nullable', 'string', 'in:newest,oldest,severity_desc'],
        ]);
        if ($validated instanceof JsonResponse) {
            return $validated;
        }

        return VehicleOwnerAuth::success($this->activityService->listDiagnoses($owner, $validated));
    }

    public function showDiagnosis(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'diagnosis' => $this->activityService->getDiagnosis($owner, $id),
        ]);
    }

    public function serviceBookings(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validated = $this->validateCommonHistoryFilters($request, [
            'status' => ['sometimes', 'nullable', 'string', 'in:all,pending,confirmed,in_progress,completed,cancelled,rejected,reschedule_pending'],
            'group'  => ['sometimes', 'nullable', 'string', 'in:all,upcoming,active,completed,cancelled,rejected'],
            'sort'   => ['sometimes', 'nullable', 'string', 'in:newest,oldest'],
        ]);
        if ($validated instanceof JsonResponse) {
            return $validated;
        }

        return VehicleOwnerAuth::success($this->activityService->listServiceBookings($owner, $validated));
    }

    public function showServiceBooking(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'booking' => $this->activityService->getServiceBooking($owner, $id),
        ]);
    }

    public function mechanicRequests(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validated = $this->validateCommonHistoryFilters($request, [
            'status' => ['sometimes', 'nullable', 'string', 'in:all,pending,accepted,en_route,arrived,in_progress,completed,cancelled,rejected'],
            'group'  => ['sometimes', 'nullable', 'string', 'in:all,active,completed,cancelled,rejected'],
            'sort'   => ['sometimes', 'nullable', 'string', 'in:newest,oldest'],
        ]);
        if ($validated instanceof JsonResponse) {
            return $validated;
        }

        return VehicleOwnerAuth::success($this->activityService->listMechanicRequests($owner, $validated));
    }

    public function showMechanicRequest(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'mechanic_request' => $this->activityService->getMechanicRequest($owner, $id),
        ]);
    }
}
