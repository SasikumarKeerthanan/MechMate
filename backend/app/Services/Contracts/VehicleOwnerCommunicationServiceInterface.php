<?php

namespace App\Services\Contracts;

interface VehicleOwnerCommunicationServiceInterface
{
    public function listInquiries(array $ownerContext, array $filters): array;

    public function getInquiry(array $ownerContext, string $inquiryId): array;

    public function createInquiry(array $ownerContext, array $payload): array;

    public function replyToInquiry(array $ownerContext, string $inquiryId, string $message): array;

    public function closeInquiry(array $ownerContext, string $inquiryId): array;

    public function listSupportTickets(array $ownerContext, array $filters): array;

    public function getSupportTicket(array $ownerContext, string $ticketId): array;

    public function createSupportTicket(array $ownerContext, array $payload): array;

    public function replyToSupportTicket(array $ownerContext, string $ticketId, string $message): array;

    public function closeSupportTicket(array $ownerContext, string $ticketId): array;
}
