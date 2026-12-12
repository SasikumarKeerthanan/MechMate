<?php

namespace App\Services\Contracts;

interface VehicleOwnerProviderServiceInterface
{
    public function getServiceCategories(): array;

    public function getFilterOptions(): array;

    public function listProviders(array $ownerContext, array $filters): array;

    public function getProvider(array $ownerContext, string $providerId, ?array $vehicleContext = null): array;

    public function getProviderServices(string $providerId): array;

    public function getProviderSupportedVehicles(string $providerId): array;

    public function getProviderReviews(string $providerId): array;
}
