<?php

namespace App\Services\Contracts;

interface MechanicActivityServiceInterface
{
    public function getAssistanceRequests(array $mechanicContext, array $filters = []): array;

    public function getAssistanceRequest(array $mechanicContext, string $id): array;

    public function getActiveJobs(array $mechanicContext, array $filters = []): array;

    public function getActiveJob(array $mechanicContext, string $id): array;

    public function getJobHistory(array $mechanicContext, array $filters = []): array;

    public function getJobHistoryDetails(array $mechanicContext, string $id): array;
}
