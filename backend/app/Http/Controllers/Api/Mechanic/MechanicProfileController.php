<?php

namespace App\Http\Controllers\Api\Mechanic;

use App\Http\Controllers\Controller;
use App\Services\Contracts\MechanicProfileServiceInterface;
use App\Support\MechanicAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class MechanicProfileController extends Controller
{
    private const EDITABLE_PERSONAL_FIELDS = [
        'full_name',
        'phone',
        'address',
        'district',
        'city',
        'postal_code',
    ];

    private const EDITABLE_PROFESSIONAL_FIELDS = [
        'professional_title',
        'experience_years',
        'bio',
        'qualifications',
    ];

    private const PROTECTED_FIELDS = [
        'id',
        'provider_id',
        'user_doc_id',
        'firebase_uid',
        'owner_uid',
        'owner_id',
        'email',
        'role',
        'type',
        'provider_type',
        'status',
        'approval_status',
        'email_verified',
        'email_verified_at',
        'email_verification_status',
        'verification_documents',
        'admin_notes',
        'created_at',
        'password',
        'avatar',
        'skills',
        'supported_vehicle_types',
        'working_hours',
        'service_area',
        'availability',
    ];

    private const SRI_LANKAN_DISTRICTS = [
        'Colombo',
        'Gampaha',
        'Kalutara',
        'Kandy',
        'Matale',
        'Nuwara Eliya',
        'Galle',
        'Matara',
        'Hambantota',
        'Jaffna',
        'Kilinochchi',
        'Mannar',
        'Vavuniya',
        'Mullaitivu',
        'Batticaloa',
        'Ampara',
        'Trincomalee',
        'Kurunegala',
        'Puttalam',
        'Anuradhapura',
        'Polonnaruwa',
        'Badulla',
        'Moneragala',
        'Ratnapura',
        'Kegalle',
    ];

    private const ALLOWED_AVATAR_MIMES = [
        'image/jpeg',
        'image/png',
        'image/webp',
    ];

    public function __construct(
        private readonly MechanicProfileServiceInterface $profileService,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $profile = $this->profileService->getProfile($mechanic);

        if (!$profile) {
            return MechanicAuth::error('Mechanic profile not found.', 404);
        }

        return MechanicAuth::success(['profile' => $profile]);
    }

    public function update(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();

        $protectedAttempted = array_values(array_intersect(array_keys($input), self::PROTECTED_FIELDS));
        if (!empty($protectedAttempted)) {
            return MechanicAuth::error(
                'Protected profile fields cannot be modified.',
                422,
                ['errors' => ['protected' => ['Cannot modify protected fields: ' . implode(', ', $protectedAttempted)]]]
            );
        }

        $unknownFields = array_values(array_diff(array_keys($input), self::EDITABLE_PERSONAL_FIELDS));
        if (!empty($unknownFields)) {
            return MechanicAuth::error(
                'Unsupported profile fields supplied.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknownFields)]]]
            );
        }

        $prepared = [];
        foreach (self::EDITABLE_PERSONAL_FIELDS as $field) {
            if (!array_key_exists($field, $input)) {
                continue;
            }
            $val = $input[$field];
            if ($val === null) {
                $prepared[$field] = null;
                continue;
            }
            if (is_string($val)) {
                $trimmed = trim($val);
                if ($field === 'phone') {
                    $trimmed = preg_replace('/\s+/', '', $trimmed) ?? $trimmed;
                }
                $prepared[$field] = ($trimmed === '' && !in_array($field, ['full_name', 'phone'], true))
                    ? null
                    : $trimmed;
            } else {
                $prepared[$field] = $val;
            }
        }

        if (empty($prepared)) {
            return MechanicAuth::error('No editable profile fields provided.', 422);
        }

        $validator = Validator::make($prepared, [
            'full_name'   => ['sometimes', 'required', 'string', 'min:2', 'max:100'],
            'phone'       => ['sometimes', 'required', 'string', 'regex:/^(?:\+94|0)[1-9][0-9]{8}$/'],
            'address'     => ['sometimes', 'nullable', 'string', 'max:250'],
            'district'    => ['sometimes', 'nullable', 'string', Rule::in(self::SRI_LANKAN_DISTRICTS)],
            'city'        => ['sometimes', 'nullable', 'string', 'max:100'],
            'postal_code' => ['sometimes', 'nullable', 'string', 'regex:/^\d{5}$/'],
        ], [
            'phone.regex'       => 'Please enter a valid Sri Lankan phone number (e.g. 0771234567 or +94771234567).',
            'district.in'       => 'Please select a valid Sri Lankan district.',
            'postal_code.regex' => 'Postal code must be a 5-digit Sri Lankan postal code.',
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Validation failed.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $profile = $this->profileService->updateProfile($mechanic, $validator->validated());

        return MechanicAuth::success([
            'message' => 'Personal profile updated successfully.',
            'profile' => $profile,
        ]);
    }

    public function showProfessional(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $professional = $this->profileService->getProfessionalDetails($mechanic);

        if (!$professional) {
            return MechanicAuth::error('Mechanic profile not found.', 404);
        }

        return MechanicAuth::success(['professional' => $professional]);
    }

    public function updateProfessional(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();

        $protectedAttempted = array_values(array_intersect(array_keys($input), self::PROTECTED_FIELDS));
        if (!empty($protectedAttempted)) {
            return MechanicAuth::error(
                'Protected or verification fields cannot be modified.',
                422,
                ['errors' => ['protected' => ['Cannot modify protected fields: ' . implode(', ', $protectedAttempted)]]]
            );
        }

        $unknownFields = array_values(array_diff(array_keys($input), self::EDITABLE_PROFESSIONAL_FIELDS));
        if (!empty($unknownFields)) {
            return MechanicAuth::error(
                'Unsupported professional fields supplied.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknownFields)]]]
            );
        }

        $prepared = [];
        foreach (self::EDITABLE_PROFESSIONAL_FIELDS as $field) {
            if (!array_key_exists($field, $input)) {
                continue;
            }
            $val = $input[$field];
            if ($field === 'experience_years') {
                if (is_int($val)) {
                    $prepared[$field] = $val;
                } elseif (is_string($val) && preg_match('/^\d+$/', trim($val))) {
                    $prepared[$field] = (int) trim($val);
                } else {
                    $prepared[$field] = $val;
                }
                continue;
            }
            if ($val === null) {
                $prepared[$field] = null;
                continue;
            }
            if (is_string($val)) {
                $trimmed = trim($val);
                $prepared[$field] = ($trimmed === '' && $field !== 'professional_title') ? null : $trimmed;
            } else {
                $prepared[$field] = $val;
            }
        }

        if (empty($prepared)) {
            return MechanicAuth::error('No editable professional fields provided.', 422);
        }

        $validator = Validator::make($prepared, [
            'professional_title' => ['sometimes', 'required', 'string', 'min:3', 'max:100'],
            'experience_years'   => ['sometimes', 'required', 'integer', 'min:0', 'max:70'],
            'bio'                => ['sometimes', 'nullable', 'string', 'max:1000'],
            'qualifications'     => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Validation failed.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $professional = $this->profileService->updateProfessionalDetails($mechanic, $validator->validated());

        return MechanicAuth::success([
            'message'      => 'Professional details updated successfully.',
            'professional' => $professional,
        ]);
    }

    public function uploadAvatar(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);

        $validator = Validator::make($request->all(), [
            'avatar' => [
                'required',
                'file',
                'mimes:jpg,jpeg,png,webp',
                'max:2048',
                'dimensions:min_width=32,min_height=32,max_width=4096,max_height=4096',
            ],
        ], [
            'avatar.mimes'      => 'Only JPG, JPEG, PNG, and WEBP images are permitted.',
            'avatar.max'        => 'Profile image size must not exceed 2 MB.',
            'avatar.dimensions' => 'Profile image dimensions must be between 32x32 and 4096x4096 pixels.',
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Invalid profile image.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $file = $request->file('avatar');
        $realMime = (string) ($file->getMimeType() ?? '');
        if (!in_array($realMime, self::ALLOWED_AVATAR_MIMES, true)) {
            return MechanicAuth::error('Unsupported image MIME type.', 422);
        }

        $imageInfo = @getimagesize($file->getRealPath());
        if ($imageInfo === false) {
            return MechanicAuth::error('Uploaded file is not a valid image.', 422);
        }

        $safeDir = $this->safeAccountDirectory($mechanic['firebase_uid']);
        $ext = match ($realMime) {
            'image/png'  => 'png',
            'image/webp' => 'webp',
            default      => 'jpg',
        };
        $filename = (string) Str::uuid() . '.' . $ext;
        $directory = "mechanic-avatars/{$safeDir}";
        $storagePath = "{$directory}/{$filename}";

        Storage::disk('local')->putFileAs($directory, $file, $filename);

        $now = now()->toIso8601String();
        $meta = [
            'storage_path' => $storagePath,
            'mime_type'    => $realMime,
            'size_bytes'   => (int) $file->getSize(),
            'uploaded_at'  => $now,
            'updated_at'   => $now,
        ];

        try {
            $result = $this->profileService->updateAvatarMetadata($mechanic, $meta);
        } catch (HttpException $e) {
            if ($e->getStatusCode() < 500) {
                $this->safeDeleteLocalAvatar($storagePath, $safeDir);
            }
            throw $e;
        } catch (Throwable $e) {
            throw $e;
        }

        $profile = $result['profile'] ?? $result;
        $supersededPath = is_string($result['superseded_storage_path'] ?? null)
            ? $result['superseded_storage_path']
            : null;

        if ($supersededPath && $supersededPath !== $storagePath) {
            $this->safeDeleteLocalAvatar($supersededPath, $safeDir);
        }

        return MechanicAuth::success([
            'message' => 'Profile image uploaded securely.',
            'profile' => $profile,
        ]);
    }

    public function showAvatar(Request $request): StreamedResponse|JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $safeDir = $this->safeAccountDirectory($mechanic['firebase_uid']);
        $meta = $this->profileService->getAvatarMetadata($mechanic);

        if (!$meta || empty($meta['storage_path'])) {
            return MechanicAuth::error('Profile image not found.', 404);
        }

        $storagePath = (string) $meta['storage_path'];
        if (!$this->isSafeAvatarPath($storagePath, $safeDir)) {
            return MechanicAuth::error('Invalid avatar reference.', 404);
        }

        if (!Storage::disk('local')->exists($storagePath)) {
            return MechanicAuth::error('Profile image file is unavailable on this server.', 404);
        }

        $fullPath = Storage::disk('local')->path($storagePath);
        if (is_link($fullPath)) {
            return MechanicAuth::error('Invalid avatar reference.', 404);
        }

        $mimeType = in_array($meta['mime_type'] ?? '', self::ALLOWED_AVATAR_MIMES, true)
            ? $meta['mime_type']
            : 'image/jpeg';

        return Storage::disk('local')->response($storagePath, null, [
            'Content-Type'  => $mimeType,
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    public function destroyAvatar(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $safeDir = $this->safeAccountDirectory($mechanic['firebase_uid']);
        $result = $this->profileService->clearAvatarMetadata($mechanic);

        $profile = $result['profile'] ?? $result;
        $supersededPath = is_string($result['superseded_storage_path'] ?? null)
            ? $result['superseded_storage_path']
            : null;

        if ($supersededPath) {
            $this->safeDeleteLocalAvatar($supersededPath, $safeDir);
        }

        return MechanicAuth::success([
            'message' => 'Profile image removed.',
            'profile' => $profile,
        ]);
    }

    private function safeAccountDirectory(string $firebaseUid): string
    {
        $safe = preg_replace('/[^a-zA-Z0-9_-]/', '', $firebaseUid) ?? '';

        return $safe !== '' ? $safe : 'mechanic';
    }

    private function isSafeAvatarPath(string $storagePath, string $safeDir): bool
    {
        $expectedPrefix = "mechanic-avatars/{$safeDir}/";
        if (!str_starts_with($storagePath, $expectedPrefix) || str_contains($storagePath, '..')) {
            return false;
        }

        $relative = substr($storagePath, strlen($expectedPrefix));

        return $relative !== '' && !str_contains($relative, '/') && !str_contains($relative, '\\');
    }

    private function safeDeleteLocalAvatar(string $storagePath, string $safeDir): void
    {
        if (!$this->isSafeAvatarPath($storagePath, $safeDir)) {
            return;
        }

        try {
            Storage::disk('local')->delete($storagePath);
        } catch (Throwable $e) {
            Log::warning('MechanicProfileController: Failed to delete superseded avatar file.', [
                'error' => $e->getMessage(),
            ]);
        }
    }
}
