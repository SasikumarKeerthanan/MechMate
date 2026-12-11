<?php

namespace App\Http\Middleware;

use App\Services\Contracts\AdminAuthServiceInterface;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class FirebaseAuthMiddleware
{
    public function __construct(
        private readonly AdminAuthServiceInterface $authService,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();

        if (!$token) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Authentication token is required.',
            ], 401);
        }

        $user = $this->authService->resolveSessionFromToken($token);

        if (!$user) {
            return response()->json([
                'status'  => 'error',
                'success' => false,
                'message' => 'Invalid or expired authentication token.',
            ], 401);
        }

        $request->attributes->set('auth_user', $user);

        return $next($request);
    }
}
