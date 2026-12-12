<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerReviewServiceInterface;
use App\Support\VehicleOwnerAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class VehicleOwnerReviewController extends Controller
{
    public function __construct(
        private readonly VehicleOwnerReviewServiceInterface $reviewService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'q'           => ['sometimes', 'nullable', 'string', 'max:120'],
            'target_type' => ['sometimes', 'nullable', 'string', 'in:all,service_center,mechanic,shop'],
            'status'      => ['sometimes', 'nullable', 'string', 'in:all,pending,published,hidden,flagged'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid review filter parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        return VehicleOwnerAuth::success($this->reviewService->listReviews($owner, $validator->validated()));
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'review' => $this->reviewService->getReview($owner, $id),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'activity_type' => ['required', 'string', 'in:service_booking,mechanic_request'],
            'activity_id'   => ['required', 'string', 'max:128'],
            'rating'        => ['required', 'integer', 'min:1', 'max:5'],
            'title'         => ['required', 'string', 'min:3', 'max:120'],
            'comment'       => ['required', 'string', 'min:10', 'max:500'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid review submission.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $review = $this->reviewService->createReview($owner, $validator->validated());

        return VehicleOwnerAuth::success(['review' => $review], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'rating'  => ['required', 'integer', 'min:1', 'max:5'],
            'title'   => ['required', 'string', 'min:3', 'max:120'],
            'comment' => ['required', 'string', 'min:10', 'max:500'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid review update.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $review = $this->reviewService->updateReview($owner, $id, $validator->validated());

        return VehicleOwnerAuth::success(['review' => $review]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success($this->reviewService->deleteReview($owner, $id));
    }
}
