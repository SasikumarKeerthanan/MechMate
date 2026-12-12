<?php

namespace App\Services\Contracts;

interface VehicleOwnerVehicleServiceInterface
{
    public function getReferenceData(): array;

    public function listVehicles(array $ownerContext): array;

    public function getVehicle(array $ownerContext, string $vehicleId): array;

    public function createVehicle(array $ownerContext, array $data): array;

    public function updateVehicle(array $ownerContext, string $vehicleId, array $fields): array;

    public function deleteVehicle(array $ownerContext, string $vehicleId): array;

    public function setDefaultVehicle(array $ownerContext, string $vehicleId): array;

    public function getImageMetadata(array $ownerContext, string $vehicleId): ?array;

    public function updateImageMetadata(array $ownerContext, string $vehicleId, array $imageMeta): array;

    public function clearImageMetadata(array $ownerContext, string $vehicleId): array;
}
