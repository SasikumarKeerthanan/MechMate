<?php

namespace App\Services\Contracts;

interface MechanicPreferencesServiceInterface
{
    public function getPreferences(array $mechanicContext): array;

    public function updatePreferences(array $mechanicContext, array $fields): array;

    public function getWorkingHours(array $mechanicContext): array;

    public function updateWorkingHours(array $mechanicContext, array $schedule): array;

    public function getServiceAreas(array $mechanicContext): array;

    public function updateServiceAreas(array $mechanicContext, array $fields): array;

    public function getAvailability(array $mechanicContext): array;

    public function updateAvailability(array $mechanicContext, string $availability): array;
}
