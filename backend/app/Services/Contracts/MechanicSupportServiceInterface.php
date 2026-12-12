<?php

namespace App\Services\Contracts;

interface MechanicSupportServiceInterface
{
    public function getSupportTickets(array $mechanicContext, array $filters = []): array;

    public function getSummary(array $mechanicContext): array;

    public function getSupportTicket(array $mechanicContext, string $id, array $options = []): array;

    public function createSupportTicket(array $mechanicContext, array $payload): array;

    public function replyToSupportTicket(array $mechanicContext, string $id, string $message): array;

    public function closeSupportTicket(array $mechanicContext, string $id): array;
}
