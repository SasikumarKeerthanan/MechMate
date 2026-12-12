<?php

namespace App\Services\Contracts;

interface VehicleOwnerActivityServiceInterface
{
    public function listDiagnoses(array $ownerContext, array $filters): array;

    public function getDiagnosis(array $ownerContext, string $diagnosisId): array;

    public function listServiceBookings(array $ownerContext, array $filters): array;

    public function getServiceBooking(array $ownerContext, string $bookingId): array;

    public function listMechanicRequests(array $ownerContext, array $filters): array;

    public function getMechanicRequest(array $ownerContext, string $requestId): array;
}
