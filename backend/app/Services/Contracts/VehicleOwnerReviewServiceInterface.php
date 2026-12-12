<?php

namespace App\Services\Contracts;

interface VehicleOwnerReviewServiceInterface
{
    public function listReviews(array $ownerContext, array $filters): array;

    public function getReview(array $ownerContext, string $reviewId): array;

    public function createReview(array $ownerContext, array $payload): array;

    public function updateReview(array $ownerContext, string $reviewId, array $payload): array;

    public function deleteReview(array $ownerContext, string $reviewId): array;
}
