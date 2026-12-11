<?php

namespace App\Services\Contracts;

/**
 * Contract for Authentication, Registration, Token Verification, and Password Reset operations.
 * Supports all system roles: Vehicle Owner, Shop Owner, Service Centre Owner, Mechanic, Administrator.
 */
interface AdminAuthServiceInterface
{
    /**
     * Authenticate an admin user using email/password (legacy/mock) and return token + admin info.
     *
     * @param  string $email
     * @param  string $password
     * @return array{token: string, admin: array}
     *
     * @throws \Illuminate\Validation\ValidationException
     */
    public function login(string $email, string $password): array;

    /**
     * Verify a Firebase ID token and resolve the user profile for a given portal.
     *
     * @param  string $idToken
     * @param  string $portal  'admin' | 'vehicle_owner' | 'provider' | 'any'
     * @return array{token: string, user: array, redirect_to?: string}
     */
    public function loginWithFirebaseToken(string $idToken, string $portal = 'any'): array;

    /**
     * Register a new Vehicle Owner profile in Firestore after verifying their Firebase ID token.
     *
     * @param  string $idToken
     * @param  array  $data
     * @return array{token: string, user: array}
     */
    public function registerVehicleOwner(string $idToken, array $data): array;

    /**
     * Register a new Provider profile (shop, garage, mechanic) in Firestore after verifying their Firebase ID token.
     *
     * @param  string $idToken
     * @param  array  $data
     * @return array{user: array, status: string, message: string}
     */
    public function registerProvider(string $idToken, array $data): array;

    /**
     * Verify a Bearer token and return the resolved authenticated user array, or null if invalid.
     *
     * @param  string $token
     * @return array|null
     */
    public function resolveSessionFromToken(string $token): ?array;

    /**
     * Synchronise trusted email_verified status from Firebase ID token claims into Firestore.
     *
     * @param  string $idToken
     * @return array{user: array, email_verified: bool, redirect_to: string}
     */
    public function syncEmailVerification(string $idToken): array;

    /**
     * Initiate the forgot-password flow.
     *
     * @param  string $email
     * @return array{status: string, message: string, debug_code?: string, role?: string}
     */
    public function forgotPassword(string $email): array;

    /**
     * Verify the 6-digit confirmation code for an email.
     *
     * @param  string $email
     * @param  string $code
     * @return bool
     */
    public function verifyResetCode(string $email, string $code): bool;

    /**
     * Reset the user's password using the verified code.
     *
     * @param  array{email: string, code: string, password: string, password_confirmation?: string} $data
     * @return string Status message
     */
    public function resetPassword(array $data): string;
}
