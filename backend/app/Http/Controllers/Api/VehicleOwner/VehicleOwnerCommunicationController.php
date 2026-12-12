<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerCommunicationServiceInterface;
use App\Support\VehicleOwnerAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class VehicleOwnerCommunicationController extends Controller
{
    public function __construct(
        private readonly VehicleOwnerCommunicationServiceInterface $communicationService,
    ) {}

    public function inquiries(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'q'             => ['sometimes', 'nullable', 'string', 'max:120'],
            'provider_type' => ['sometimes', 'nullable', 'string', 'in:all,shop,garage,mechanic'],
            'status'        => ['sometimes', 'nullable', 'string', 'in:all,pending,replied,resolved,closed,Pending,Replied,Resolved,Closed'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid inquiry filter parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        return VehicleOwnerAuth::success($this->communicationService->listInquiries($owner, $validator->validated()));
    }

    public function showInquiry(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'inquiry' => $this->communicationService->getInquiry($owner, $id),
        ]);
    }

    public function storeInquiry(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'provider_type' => ['required', 'string', 'in:shop,garage,mechanic'],
            'provider_id'   => ['required', 'string', 'max:128'],
            'subject'       => ['required', 'string', 'min:3', 'max:150'],
            'message'       => ['required', 'string', 'min:5', 'max:1500'],
            'part_id'       => ['sometimes', 'nullable', 'string', 'max:128'],
            'service_id'    => ['sometimes', 'nullable', 'string', 'max:128'],
            'vehicle_id'    => ['sometimes', 'nullable', 'string', 'max:128'],
            'booking_id'    => ['sometimes', 'nullable', 'string', 'max:128'],
            'request_id'    => ['sometimes', 'nullable', 'string', 'max:128'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid inquiry submission.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $inquiry = $this->communicationService->createInquiry($owner, $validator->validated());

        return VehicleOwnerAuth::success(['inquiry' => $inquiry], 201);
    }

    public function replyToInquiry(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'message' => ['required', 'string', 'min:1', 'max:1500'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid inquiry reply.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $inquiry = $this->communicationService->replyToInquiry($owner, $id, $validator->validated()['message']);

        return VehicleOwnerAuth::success(['inquiry' => $inquiry]);
    }

    public function closeInquiry(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $inquiry = $this->communicationService->closeInquiry($owner, $id);

        return VehicleOwnerAuth::success(['inquiry' => $inquiry]);
    }

    public function supportTickets(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'q'        => ['sometimes', 'nullable', 'string', 'max:120'],
            'category' => ['sometimes', 'nullable', 'string', 'max:80'],
            'priority' => ['sometimes', 'nullable', 'string', 'in:all,Low,Medium,High,Urgent,low,medium,high,urgent'],
            'status'   => ['sometimes', 'nullable', 'string', 'in:all,open,in_progress,awaiting_response,resolved,closed,Open,In Progress,Awaiting Response,Resolved,Closed'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid support ticket filter parameters.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        return VehicleOwnerAuth::success($this->communicationService->listSupportTickets($owner, $validator->validated()));
    }

    public function showSupportTicket(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'ticket' => $this->communicationService->getSupportTicket($owner, $id),
        ]);
    }

    public function storeSupportTicket(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'category'              => ['required', 'string', 'in:Account & Profile,Vehicle Records,Service Booking,Emergency Assistance,Spare Parts & Pricing,AI Diagnosis,Technical Bug,Other'],
            'priority'              => ['required', 'string', 'in:Low,Medium,High,Urgent'],
            'subject'               => ['required', 'string', 'min:4', 'max:150'],
            'description'           => ['required', 'string', 'min:10', 'max:2000'],
            'related_activity_type' => ['sometimes', 'nullable', 'string', 'in:service_booking,mechanic_request,vehicle,diagnosis'],
            'related_activity_id'   => ['sometimes', 'nullable', 'string', 'max:128'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid support ticket submission.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $ticket = $this->communicationService->createSupportTicket($owner, $validator->validated());

        return VehicleOwnerAuth::success(['ticket' => $ticket], 201);
    }

    public function replyToSupportTicket(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'message' => ['required', 'string', 'min:1', 'max:1500'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid support ticket reply.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $ticket = $this->communicationService->replyToSupportTicket($owner, $id, $validator->validated()['message']);

        return VehicleOwnerAuth::success(['ticket' => $ticket]);
    }

    public function closeSupportTicket(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

        $ticket = $this->communicationService->closeSupportTicket($owner, $id);

        return VehicleOwnerAuth::success(['ticket' => $ticket]);
    }
}
