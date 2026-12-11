<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Contracts\ProviderServiceInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ProviderOnboardingController extends Controller
{
    private const PROVIDER_ROLES = [
        'Shop Owner',
        'Service Centre Owner',
        'Mechanic',
    ];

    public function __construct(
        private readonly ProviderServiceInterface $providerService,
    ) {}

    private function resolveAuthenticatedProvider(Request $request): array
    {
        $authUser = $request->attributes->get('auth_user');
        if (!$authUser || !in_array($authUser['role'] ?? '', self::PROVIDER_ROLES, true)) {
            abort(403, 'Provider account access required.');
        }

        $providerId = (string) ($authUser['provider_id'] ?? $authUser['id'] ?? '');
        if ($providerId === '') {
            abort(404, 'Provider profile not found.');
        }

        $provider = $this->providerService->getProviderById($providerId);
        if (!$provider) {
            abort(404, 'Provider profile not found.');
        }

        return [$authUser, $providerId, $provider];
    }

    // ── GET /api/provider/onboarding ──────────────────────────────────────
    public function show(Request $request): JsonResponse
    {
        [$authUser, , $provider] = $this->resolveAuthenticatedProvider($request);

        $emailVerified = (bool) ($authUser['email_verified'] ?? false);
        $type = (string) ($provider['type'] ?? $authUser['provider_type'] ?? 'shop');

        return response()->json([
            'success'            => true,
            'provider'           => $provider,
            'email_verified'     => $emailVerified,
            'required_documents' => $this->providerService->getRequiredDocumentsForType($type),
        ]);
    }

    // ── POST /api/provider/onboarding/documents ───────────────────────────
    public function uploadDocument(Request $request): JsonResponse
    {
        [$authUser, $providerId, $provider] = $this->resolveAuthenticatedProvider($request);

        if (!($authUser['email_verified'] ?? false)) {
            return response()->json([
                'success' => false,
                'message' => 'Please verify your email address before uploading documents.',
            ], 403);
        }

        $status = strtolower((string) ($provider['status'] ?? 'pending'));
        if (!in_array($status, ['pending', 'rejected'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Document submission is only permitted for pending or rejected applications.',
            ], 403);
        }

        $type = (string) ($provider['type'] ?? 'shop');
        $allowedRequirements = $this->providerService->getRequiredDocumentsForType($type);
        $allowedDocTypes = array_column($allowedRequirements, 'doc_type');

        $validated = $request->validate([
            'doc_type' => ['required', 'string', 'in:' . implode(',', $allowedDocTypes)],
            'document' => ['required', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
        ], [
            'document.mimes' => 'Only PDF, JPG, JPEG, and PNG files are permitted.',
            'document.max'   => 'Document file size must not exceed 5 MB.',
        ]);

        $file = $request->file('document');
        $docType = $validated['doc_type'];
        $docId = (string) Str::uuid();
        $ext = strtolower($file->getClientOriginalExtension() ?: 'pdf');
        $storagePath = "provider-documents/{$providerId}/{$docId}.{$ext}";

        // Collect previous file paths for this doc_type to clean up only after Firestore write succeeds
        $oldPaths = [];
        foreach (($provider['documents'] ?? []) as $existing) {
            if (is_array($existing) && ($existing['doc_type'] ?? '') === $docType && !empty($existing['id'])) {
                $fullExisting = $this->providerService->getProviderDocument($providerId, (string) $existing['id']);
                if (!empty($fullExisting['storage_path'])) {
                    $oldPaths[] = $fullExisting['storage_path'];
                }
            }
        }

        Storage::disk('local')->putFileAs(
            "provider-documents/{$providerId}",
            $file,
            "{$docId}.{$ext}"
        );

        $reqInfo = collect($allowedRequirements)->firstWhere('doc_type', $docType);
        $sizeBytes = (int) $file->getSize();
        $humanSize = $sizeBytes >= 1048576
            ? round($sizeBytes / 1048576, 2) . ' MB'
            : max(1, (int) round($sizeBytes / 1024)) . ' KB';

        $meta = [
            'id'            => $docId,
            'doc_type'      => $docType,
            'name'          => $reqInfo['label'] ?? $docType,
            'file'          => basename($file->getClientOriginalName()),
            'original_name' => basename($file->getClientOriginalName()),
            'mime_type'     => $file->getMimeType() ?: 'application/octet-stream',
            'size_bytes'    => $sizeBytes,
            'size'          => $humanSize,
            'storage_path'  => $storagePath,
            'uploaded_at'   => now()->toIso8601String(),
            'status'        => 'submitted',
        ];

        try {
            $updatedProvider = $this->providerService->attachProviderDocument($providerId, $docType, $meta);
        } catch (\Throwable $e) {
            Storage::disk('local')->delete($storagePath);
            throw $e;
        }

        // Remove superseded files only after metadata update succeeds
        foreach ($oldPaths as $oldPath) {
            if ($oldPath !== $storagePath) {
                Storage::disk('local')->delete($oldPath);
            }
        }

        $publicMeta = $meta;
        unset($publicMeta['storage_path']);

        return response()->json([
            'success'  => true,
            'message'  => 'Verification document uploaded securely.',
            'document' => $publicMeta,
            'provider' => $updatedProvider,
        ], 201);
    }

    // ── GET /api/provider/onboarding/documents/{docId} ────────────────────
    public function downloadOwnDocument(Request $request, string $docId): StreamedResponse|JsonResponse
    {
        [, $providerId] = $this->resolveAuthenticatedProvider($request);

        $doc = $this->providerService->getProviderDocument($providerId, $docId);
        if (!$doc || empty($doc['storage_path']) || !Storage::disk('local')->exists($doc['storage_path'])) {
            return response()->json([
                'success' => false,
                'message' => 'Document not found.',
            ], 404);
        }

        return Storage::disk('local')->response(
            $doc['storage_path'],
            $doc['original_name'] ?? $doc['file'] ?? 'document',
            ['Content-Type' => $doc['mime_type'] ?? 'application/octet-stream']
        );
    }

    // ── POST /api/provider/onboarding/resubmit ────────────────────────────
    public function resubmit(Request $request): JsonResponse
    {
        [$authUser, $providerId] = $this->resolveAuthenticatedProvider($request);

        if (!($authUser['email_verified'] ?? false)) {
            return response()->json([
                'success' => false,
                'message' => 'Please verify your email address before resubmitting.',
            ], 403);
        }

        $validated = $request->validate([
            'business_name' => 'sometimes|string|max:160',
            'phone'         => 'sometimes|string|max:30',
            'city'          => 'sometimes|string|max:100',
            'address'       => 'sometimes|string|max:500',
        ]);

        try {
            $updated = $this->providerService->resubmitProviderApplication($providerId, $validated);
            if (!$updated) {
                return response()->json([
                    'success' => false,
                    'message' => 'Provider profile not found.',
                ], 404);
            }

            return response()->json([
                'success'  => true,
                'message'  => 'Application resubmitted for administrator review.',
                'provider' => $updated,
            ]);
        } catch (HttpException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], $e->getStatusCode());
        }
    }
}
