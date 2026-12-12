<?php

namespace App\Services\Contracts;

interface VehicleOwnerSparePartServiceInterface
{
    public function getCategories(): array;

    public function getFilterOptions(): array;

    public function searchSpareParts(array $ownerContext, array $filters): array;

    public function getSparePart(array $ownerContext, string $partId, ?array $vehicleContext = null): array;

    public function compareSpareParts(array $ownerContext, array $partIds, ?array $vehicleContext = null): array;

    public function getPublicShop(string $shopId): array;
}
