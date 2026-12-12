<?php

namespace App\Services\Contracts;

interface VehicleOwnerDashboardServiceInterface
{
    public function getSummary(array $ownerContext): array;

    public function getRecentActivities(array $ownerContext, int $limit = 10): array;
}
