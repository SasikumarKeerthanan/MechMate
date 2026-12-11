<?php

namespace App\Services\Contracts;

interface ProviderServiceInterface
{
    public function getAllProviders(array $filters = []): array;
    public function getPendingProviders(): array;
    public function getProviderById(string $id): ?array;
    public function approveProvider(string $id): ?array;
    public function rejectProvider(string $id, ?string $reason = null): ?array;
    public function updateProviderStatus(string $id, string $status): ?array;
    public function requestProviderInfo(string $id, string $feedback): ?array;
    public function getRequiredDocumentsForType(string $type): array;
    public function attachProviderDocument(string $id, string $docType, array $documentMeta): ?array;
    public function getProviderDocument(string $id, string $docId): ?array;
    public function resubmitProviderApplication(string $id, array $updates = []): ?array;
    public function getEmailVerificationStats(): array;
}
