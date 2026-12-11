<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Contracts\AdminAuthServiceInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

class AuthController extends Controller
{
    public function __construct(
        private readonly AdminAuthServiceInterface $authService,
    ) {}

    // ── POST /api/auth/admin/login ────────────────────────────────────────
    public function adminLogin(Request $request): JsonResponse
    {
        if ($request->filled('idToken')) {
            $request->validate([
                'idToken' => 'required|string',
            ]);

            try {
                $result = $this->authService->loginWithFirebaseToken(
                    $request->string('idToken')->toString(),
                    'admin',
                );

                return response()->json([
                    'status'  => 'success',
                    'success' => true,
                    'token'   => $result['token'],
                    'admin'   => $result['user'],
                    'user'    => $result['user'],
                ]);
            } catch (HttpException $e) {
                return response()->json([
                    'status'  => 'error',
                    'success' => false,
                    'message' => $e->getMessage(),
                ], $e->getStatusCode());
            } catch (ValidationException $e) {
                return response()->json([
                    'status'  => 'error',
                    'success' => false,
                    'message' => 'Invalid credentials.',
                    'errors'  => $e->errors(),
                ], 401);
            }
        }

        $request->validate([
            'email'    => 'required|email',
            'password' => 'required|string|min:6',
        ]);

        try {
            $result = $this->authService->login(
                $request->string('email'),
                $request->string('password'),
            );

            return response()->json([
                'status'  => 'success',
                'success' => true,
                'token'   => $result['token'],
                'admin'   => $result['admin'],
                'user'    => $result['admin'],
            ]);
        } catch (HttpException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => $e->getMessage(),
            ], $e->getStatusCode());
        } catch (ValidationException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Invalid credentials.',
                'errors'  => $e->errors(),
            ], 401);
        }
    }

    // ── POST /api/auth/login ──────────────────────────────────────────────
    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'idToken' => 'required|string',
            'portal'  => 'nullable|string|in:admin,vehicle_owner,provider,any',
        ]);

        try {
            $result = $this->authService->loginWithFirebaseToken(
                $validated['idToken'],
                $validated['portal'] ?? 'any',
            );

            return response()->json([
                'status'      => 'success',
                'success'     => true,
                'token'       => $result['token'],
                'user'        => $result['user'],
                'redirect_to' => $result['redirect_to'] ?? '/',
            ]);
        } catch (HttpException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => $e->getMessage(),
            ], $e->getStatusCode());
        } catch (ValidationException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Authentication failed.',
                'errors'  => $e->errors(),
            ], 401);
        }
    }

    // ── POST /api/auth/register/vehicle-owner ─────────────────────────────
    public function registerVehicleOwner(Request $request): JsonResponse
    {
        $normalizedPhone = preg_replace('/[\s\-()]+/', '', (string) $request->input('phone', ''));
        $request->merge(['phone' => $normalizedPhone]);

        try {
            $validated = $request->validate([
                'idToken'        => 'required|string',
                'name'           => 'required|string|max:120',
                'phone'          => ['required', 'string', 'regex:/^(?:\+94|0)[1-9][0-9]{8}$/'],
                'city'           => 'required|string|max:100',
                'accepted_terms' => 'required|accepted',
            ], [
                'phone.regex'             => 'Please enter a valid Sri Lankan phone number (e.g. 0771234567 or +94771234567).',
                'accepted_terms.accepted' => 'You must acknowledge the Terms and Conditions and Privacy Policy notice.',
            ]);

            $result = $this->authService->registerVehicleOwner($validated['idToken'], $validated);

            return response()->json([
                'status'  => 'success',
                'success' => true,
                'message' => 'Vehicle Owner account registered successfully.',
                'token'   => $result['token'],
                'user'    => $result['user'],
            ], 201);
        } catch (HttpException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => $e->getMessage(),
            ], $e->getStatusCode());
        } catch (ValidationException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => $e->validator->errors()->first() ?: 'Validation failed.',
                'errors'  => $e->errors(),
            ], 422);
        }
    }

    // ── POST /api/auth/register/provider ──────────────────────────────────
    public function registerProvider(Request $request): JsonResponse
    {
        $normalizedPhone = preg_replace('/[\s\-()]+/', '', (string) $request->input('phone', ''));
        $request->merge(['phone' => $normalizedPhone]);

        try {
            $validated = $request->validate([
                'idToken'        => 'required|string',
                'provider_type'  => 'required|string|in:shop,garage,mechanic',
                'owner_name'     => 'required|string|max:120',
                'business_name'  => 'required_if:provider_type,shop,garage|nullable|string|max:160',
                'phone'          => ['required', 'string', 'regex:/^(?:\+94|0)[1-9][0-9]{8}$/'],
                'city'           => 'required|string|max:100',
                'address'        => 'required|string|max:500',
                'accepted_terms' => 'required|accepted',
            ], [
                'phone.regex'               => 'Please enter a valid Sri Lankan phone number (e.g. 0771234567 or +94771234567).',
                'business_name.required_if' => 'Business name is required for Spare Part Shop and Service Centre registrations.',
                'accepted_terms.accepted'   => 'You must acknowledge the Terms and Conditions and Privacy Policy notice.',
            ]);

            $result = $this->authService->registerProvider($validated['idToken'], $validated);

            return response()->json([
                'status'          => 'success',
                'success'         => true,
                'approval_status' => $result['status'],
                'message'         => $result['message'],
                'user'            => $result['user'],
            ], 201);
        } catch (HttpException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => $e->getMessage(),
            ], $e->getStatusCode());
        } catch (ValidationException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => $e->validator->errors()->first() ?: 'Validation failed.',
                'errors'  => $e->errors(),
            ], 422);
        }
    }

    // ── GET /api/auth/me ──────────────────────────────────────────────────
    public function me(Request $request): JsonResponse
    {
        return response()->json([
            'status'  => 'success',
            'success' => true,
            'user'    => $request->attributes->get('auth_user'),
        ]);
    }

    // ── GET /api/auth/email/status ────────────────────────────────────────
    public function emailStatus(Request $request): JsonResponse
    {
        $user = $request->attributes->get('auth_user');

        return response()->json([
            'status'                    => 'success',
            'success'                   => true,
            'email'                     => $user['email'] ?? null,
            'email_verified'            => (bool) ($user['email_verified'] ?? false),
            'email_verification_status' => $user['email_verification_status'] ?? 'pending',
        ]);
    }

    // ── POST /api/auth/email/sync-verification ────────────────────────────
    public function syncEmailVerification(Request $request): JsonResponse
    {
        $token = $request->bearerToken() ?: (string) $request->input('idToken', '');
        if ($token === '') {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Authentication token is required.',
            ], 401);
        }

        try {
            $result = $this->authService->syncEmailVerification($token);

            return response()->json([
                'status'         => 'success',
                'success'        => true,
                'email_verified' => $result['email_verified'],
                'user'           => $result['user'],
                'redirect_to'    => $result['redirect_to'],
            ]);
        } catch (HttpException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => $e->getMessage(),
            ], $e->getStatusCode());
        } catch (ValidationException $e) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Invalid or expired authentication token.',
            ], 401);
        }
    }

    // ── POST /api/auth/forgot-password ────────────────────────────────────
    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate([
            'email' => 'required|email',
        ]);

        return response()->json([
            'status'  => 'unavailable',
            'success' => false,
            'message' => 'Password recovery email delivery is not yet available. Genuine Firebase password recovery will be implemented in Phase 04.',
        ], 501);
    }

    // ── POST /api/auth/verify-code ────────────────────────────────────────
    public function verifyResetCode(Request $request): JsonResponse
    {
        $request->validate([
            'email' => 'required|email',
            'code'  => 'required|string|size:6',
        ]);

        return response()->json([
            'status'  => 'unavailable',
            'success' => false,
            'message' => 'Password recovery verification is not yet available. Genuine password recovery will be implemented in Phase 04.',
        ], 501);
    }

    // ── POST /api/auth/reset-password ─────────────────────────────────────
    public function resetPassword(Request $request): JsonResponse
    {
        $request->validate([
            'email'                 => 'required|email',
            'code'                  => 'nullable|string',
            'token'                 => 'nullable|string',
            'password'              => 'required|string|min:8|confirmed',
            'password_confirmation' => 'required|string|min:8',
        ]);

        return response()->json([
            'status'  => 'unavailable',
            'success' => false,
            'message' => 'Password reset is not yet available. Genuine Firebase password recovery will be implemented in Phase 04.',
        ], 501);
    }
}
