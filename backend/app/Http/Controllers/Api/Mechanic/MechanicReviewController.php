<?php

namespace App\Http\Controllers\Api\Mechanic;

use App\Http\Controllers\Controller;
use App\Services\Contracts\MechanicReviewServiceInterface;
use App\Support\MechanicAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class MechanicReviewController extends Controller
{
    public function __construct(
        private readonly MechanicReviewServiceInterface $reviewService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $filters = $this->validateFilters($request);
        $result = $this->reviewService->getReviews($mechanic, $filters);

        return MechanicAuth::success($result);
    }

    public function summary(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $summary = $this->reviewService->getSummary($mechanic);

        return MechanicAuth::success(['summary' => $summary]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $review = $this->reviewService->getReview($mechanic, $id);

        return MechanicAuth::success(['review' => $review]);
    }

    public function reply(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);

        $input = $request->all();
        $allowedKeys = ['reply'];
        $unexpected = array_diff(array_keys($input), $allowedKeys);
        if (count($unexpected) > 0) {
            return MechanicAuth::error('Unexpected or protected fields in reply payload.', 422, [
                'unexpected_fields' => array_values($unexpected),
            ]);
        }

        $validator = Validator::make($input, [
            'reply' => ['required', 'string'],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Invalid provider reply payload.', 422, [
                'errors' => $validator->errors()->toArray(),
            ]);
        }

        $trimmed = trim((string) $input['reply']);
        if (mb_strlen($trimmed) < 5 || mb_strlen($trimmed) > 1000) {
            return MechanicAuth::error('Provider reply must be between 5 and 1000 characters.', 422);
        }

        $review = $this->reviewService->submitReply($mechanic, $id, $trimmed);

        return MechanicAuth::success([
            'review'  => $review,
            'message' => 'Provider reply saved successfully.',
        ]);
    }

    private function validateFilters(Request $request): array
    {
        $validator = Validator::make($request->query(), [
            'q'            => ['sometimes', 'nullable', 'string', 'max:100'],
            'search'       => ['sometimes', 'nullable', 'string', 'max:100'],
            'rating'       => ['sometimes', 'nullable', Rule::in(['all', '1', '2', '3', '4', '5', 1, 2, 3, 4, 5])],
            'reply_status' => ['sometimes', 'nullable', 'string', Rule::in(['all', 'replied', 'not_replied'])],
            'from_date'    => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'from'         => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to_date'      => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to'           => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'sort'         => ['sometimes', 'nullable', 'string', Rule::in(['newest', 'oldest', 'rating_desc', 'rating_asc'])],
            'limit'        => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'cursor'       => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        if ($validator->fails()) {
            abort(MechanicAuth::error('Invalid review filter parameters.', 422, [
                'errors' => $validator->errors()->toArray(),
            ]));
        }

        $validated = $validator->validated();
        $fromDate = $validated['from_date'] ?? ($validated['from'] ?? null);
        $toDate = $validated['to_date'] ?? ($validated['to'] ?? null);

        if (!empty($fromDate) && !empty($toDate) && $fromDate > $toDate) {
            abort(MechanicAuth::error('from_date cannot be later than to_date.', 422));
        }

        return [
            'q'            => $validated['q'] ?? ($validated['search'] ?? null),
            'rating'       => $validated['rating'] ?? 'all',
            'reply_status' => $validated['reply_status'] ?? 'all',
            'from_date'    => $fromDate,
            'to_date'      => $toDate,
            'sort'         => $validated['sort'] ?? 'newest',
            'limit'        => $validated['limit'] ?? 20,
            'cursor'       => $validated['cursor'] ?? null,
        ];
    }
}
