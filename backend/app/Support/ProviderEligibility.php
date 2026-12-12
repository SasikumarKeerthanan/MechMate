<?php

namespace App\Support;

/**
 * Shared public provider eligibility & canonical type helper (VO-69 / VO-77).
 * Enforces consistent customer-facing visibility across shops, service centres, and mechanics.
 */
final class ProviderEligibility
{
    private const APPROVED_STATUSES = ['approved', 'active'];

    public static function normalizeType(?string $rawType): string
    {
        $t = strtolower(trim((string) $rawType));
        if (in_array($t, ['shop', 'spare_part_shop', 'shop_owner'], true)) {
            return 'shop';
        }
        if (in_array($t, ['garage', 'service_centre', 'service_center', 'service_centre_owner'], true)) {
            return 'garage';
        }
        if ($t === 'mechanic') {
            return 'mechanic';
        }

        return 'unknown';
    }

    /**
     * Authoritative check: provider must be active/approved, approval_status === 'approved',
     * and email_verified === true. Never falls back to unverified/missing fields.
     */
    public static function isEligible(array $providerData, ?array $allowedNormalizedTypes = null): bool
    {
        $status = strtolower(trim((string) ($providerData['status'] ?? '')));
        $approvalStatus = strtolower(trim((string) ($providerData['approval_status'] ?? '')));
        $emailVerified = ($providerData['email_verified'] ?? false) === true;

        if (!in_array($status, self::APPROVED_STATUSES, true)) {
            return false;
        }
        if ($approvalStatus !== 'approved') {
            return false;
        }
        if (!$emailVerified) {
            return false;
        }

        $normalizedType = self::normalizeType($providerData['type'] ?? null);
        if ($normalizedType === 'unknown') {
            return false;
        }

        if ($allowedNormalizedTypes !== null && !in_array($normalizedType, $allowedNormalizedTypes, true)) {
            return false;
        }

        return true;
    }

    public static function sanitizePublicUrl(?string $url): ?string
    {
        if (!is_string($url) || trim($url) === '') {
            return null;
        }
        $trimmed = trim($url);

        return preg_match('#^https?://#i', $trimmed) ? $trimmed : null;
    }
}
