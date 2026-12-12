<?php

namespace App\Services\Contracts;

interface MechanicDashboardServiceInterface
{
    public function getSummary(array $mechanicContext): array;

    public function getRecentActivities(array $mechanicContext, int $limit = 10): array;
}
