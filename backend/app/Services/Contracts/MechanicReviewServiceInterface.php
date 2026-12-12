<?php

namespace App\Services\Contracts;

interface MechanicReviewServiceInterface
{
    public function getReviews(array $mechanicContext, array $filters = []): array;

    public function getSummary(array $mechanicContext): array;

    public function getReview(array $mechanicContext, string $id): array;

    public function submitReply(array $mechanicContext, string $id, string $replyText): array;
}
