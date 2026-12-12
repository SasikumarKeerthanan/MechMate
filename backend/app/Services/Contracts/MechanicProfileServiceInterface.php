<?php

namespace App\Services\Contracts;

interface MechanicProfileServiceInterface
{
    public function getProfile(array $mechanicContext): ?array;

    public function updateProfile(array $mechanicContext, array $fields): array;

    public function getProfessionalDetails(array $mechanicContext): ?array;

    public function updateProfessionalDetails(array $mechanicContext, array $fields): array;

    public function getAvatarMetadata(array $mechanicContext): ?array;

    /**
     * Atomically update avatar metadata in Firestore and return ['profile' => array, 'superseded_storage_path' => ?string].
     */
    public function updateAvatarMetadata(array $mechanicContext, array $avatarMeta): array;

    /**
     * Atomically clear avatar metadata in Firestore and return ['profile' => array, 'superseded_storage_path' => ?string].
     */
    public function clearAvatarMetadata(array $mechanicContext): array;
}
