<?php

namespace App\Services\Contracts;

interface VehicleOwnerProfileServiceInterface
{
    public function getProfile(array $ownerContext): ?array;

    public function updateProfile(array $ownerContext, array $fields): array;

    public function getAvatarMetadata(array $ownerContext): ?array;

    public function updateAvatarMetadata(array $ownerContext, array $avatarMeta): array;

    public function clearAvatarMetadata(array $ownerContext): array;

    public function getPreferences(array $ownerContext): array;

    public function updatePreferences(array $ownerContext, array $preferences): array;
}
