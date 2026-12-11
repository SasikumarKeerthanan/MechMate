<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RoleMiddleware
{
    private const PROVIDER_ROLES = [
        'Shop Owner',
        'Service Centre Owner',
        'Mechanic',
    ];

    private const APPROVED_STATUSES = [
        'approved',
        'active',
    ];

    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $authUser = $request->attributes->get('auth_user');

        if (!$authUser) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Unauthenticated.',
            ], 401);
        }

        $userRole = (string) ($authUser['role'] ?? '');
        if (!in_array($userRole, $roles, true)) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'You do not have permission to access this resource.',
            ], 403);
        }

        if (!($authUser['email_verified'] ?? false)) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'code'    => 'EMAIL_NOT_VERIFIED',
                'message' => 'Please verify your email address before accessing this resource.',
            ], 403);
        }

        $status = strtolower((string) ($authUser['status'] ?? ''));
        $approvalStatus = strtolower((string) ($authUser['approval_status'] ?? ''));

        if (in_array($userRole, self::PROVIDER_ROLES, true)) {
            if (
                !in_array($status, self::APPROVED_STATUSES, true) ||
                !in_array($approvalStatus, self::APPROVED_STATUSES, true)
            ) {
                return response()->json([
                    'status'  => 'error',
                    'success' => false,
                    'message' => 'Your provider account is not approved for operational access.',
                ], 403);
            }
        } elseif (!in_array($status, ['active', 'approved'], true)) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Your account is not active.',
            ], 403);
        }

        return $next($request);
    }
}
