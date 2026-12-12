<?php

namespace App\Http\Controllers\Api\Mechanic;

use App\Http\Controllers\Controller;
use App\Services\Contracts\MechanicSupportServiceInterface;
use App\Services\Firebase\FirebaseMechanicSupportService;
use App\Support\MechanicAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class MechanicSupportController extends Controller
{
    public function __construct(
        private readonly MechanicSupportServiceInterface $supportService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $filters = $this->validateFilters($request);
        $result = $this->supportService->getSupportTickets($mechanic, $filters);

        return MechanicAuth::success($result);
    }

    public function summary(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $summary = $this->supportService->getSummary($mechanic);

        return MechanicAuth::success(['summary' => $summary]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $validator = Validator::make($request->query(), [
            'message_limit'  => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100'],
            'message_cursor' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Invalid query parameters.', 422, [
                'errors' => $validator->errors()->toArray(),
            ]);
        }

        $ticket = $this->supportService->getSupportTicket($mechanic, $id, $validator->validated());

        return MechanicAuth::success(['ticket' => $ticket]);
    }

    public function store(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();
        $allowedKeys = ['subject', 'category', 'priority', 'description'];
        $unexpected = array_diff(array_keys($input), $allowedKeys);
        if (count($unexpected) > 0) {
            return MechanicAuth::error('Unexpected or protected fields in support ticket payload.', 422, [
                'unexpected_fields' => array_values($unexpected),
            ]);
        }

        $validator = Validator::make($input, [
            'subject'     => ['required', 'string'],
            'category'    => ['required', 'string', Rule::in(FirebaseMechanicSupportService::SUPPORT_CATEGORIES)],
            'priority'    => ['required', 'string', Rule::in(FirebaseMechanicSupportService::SUPPORT_PRIORITIES)],
            'description' => ['required', 'string'],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Invalid support ticket payload.', 422, [
                'errors' => $validator->errors()->toArray(),
            ]);
        }

        $subject = trim((string) $input['subject']);
        $description = trim((string) $input['description']);

        if (mb_strlen($subject) < 5 || mb_strlen($subject) > 150) {
            return MechanicAuth::error('Subject must be between 5 and 150 characters.', 422);
        }
        if (mb_strlen($description) < 10 || mb_strlen($description) > 2000) {
            return MechanicAuth::error('Description must be between 10 and 2000 characters.', 422);
        }

        $ticket = $this->supportService->createSupportTicket($mechanic, [
            'subject'     => $subject,
            'category'    => $input['category'],
            'priority'    => $input['priority'],
            'description' => $description,
        ]);

        return MechanicAuth::success([
            'ticket'  => $ticket,
            'message' => 'Support ticket created successfully.',
        ], 201);
    }

    public function reply(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();
        $allowedKeys = ['message'];
        $unexpected = array_diff(array_keys($input), $allowedKeys);
        if (count($unexpected) > 0) {
            return MechanicAuth::error('Unexpected or protected fields in reply payload.', 422, [
                'unexpected_fields' => array_values($unexpected),
            ]);
        }

        $validator = Validator::make($input, [
            'message' => ['required', 'string'],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Invalid reply payload.', 422, [
                'errors' => $validator->errors()->toArray(),
            ]);
        }

        $trimmed = trim((string) $input['message']);
        if (mb_strlen($trimmed) < 5 || mb_strlen($trimmed) > 2000) {
            return MechanicAuth::error('Reply message must be between 5 and 2000 characters.', 422);
        }

        $ticket = $this->supportService->replyToSupportTicket($mechanic, $id, $trimmed);

        return MechanicAuth::success([
            'ticket'  => $ticket,
            'message' => 'Reply sent successfully.',
        ]);
    }

    public function close(Request $request, string $id): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $ticket = $this->supportService->closeSupportTicket($mechanic, $id);

        return MechanicAuth::success([
            'ticket'  => $ticket,
            'message' => 'Support ticket closed successfully.',
        ]);
    }

    private function validateFilters(Request $request): array
    {
        $validator = Validator::make($request->query(), [
            'q'         => ['sometimes', 'nullable', 'string', 'max:100'],
            'search'    => ['sometimes', 'nullable', 'string', 'max:100'],
            'category'  => ['sometimes', 'nullable', 'string', Rule::in(array_merge(['all'], FirebaseMechanicSupportService::SUPPORT_CATEGORIES))],
            'status'    => ['sometimes', 'nullable', 'string', Rule::in(array_merge(['all'], FirebaseMechanicSupportService::CANONICAL_STATUSES))],
            'priority'  => ['sometimes', 'nullable', 'string', Rule::in(array_merge(['all'], FirebaseMechanicSupportService::SUPPORT_PRIORITIES))],
            'from_date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'from'      => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to_date'   => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to'        => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'sort'      => ['sometimes', 'nullable', 'string', Rule::in(['newest', 'oldest'])],
            'limit'     => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'cursor'    => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        if ($validator->fails()) {
            abort(MechanicAuth::error('Invalid support ticket filter parameters.', 422, [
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
            'q'         => $validated['q'] ?? ($validated['search'] ?? null),
            'category'  => $validated['category'] ?? 'all',
            'status'    => $validated['status'] ?? 'all',
            'priority'  => $validated['priority'] ?? 'all',
            'from_date' => $fromDate,
            'to_date'   => $toDate,
            'sort'      => $validated['sort'] ?? 'newest',
            'limit'     => $validated['limit'] ?? 20,
            'cursor'    => $validated['cursor'] ?? null,
        ];
    }
}
