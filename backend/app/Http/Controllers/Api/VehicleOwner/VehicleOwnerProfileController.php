<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerProfileServiceInterface;
use App\Support\VehicleOwnerAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class VehicleOwnerProfileController extends Controller
{
    private const EDITABLE_PROFILE_FIELDS = [
        'name',
        'phone',
        'city',
        'district',
        'address',
        'postal_code',
    ];

    private const PROTECTED_PROFILE_FIELDS = [
        'id',
        'firebase_uid',
        'owner_uid',
        'owner_id',
        'email',
        'role',
        'status',
        'approval_status',
        'email_verified',
        'email_verified_at',
        'email_verification_status',
        'created_at',
        'password',
        'vehicles',
        'avatar',
        'preferences',
    ];

    private const ALLOWED_PREFERENCE_KEYS = [
        'booking_updates',
        'emergency_updates',
        'inquiry_replies',
        'ticket_updates',
        'review_updates',
        'maintenance_reminders',
        'in_app_notifications',
        'email_updates',
    ];

    private const ALLOWED_AVATAR_MIMES = [
        'image/jpeg',
        'image/png',
        'image/webp',
    ];

    public function __construct(
        private readonly VehicleOwnerProfileServiceInterface $profileService,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $profile = $this->profileService->getProfile($owner);

        if (!$profile) {
            return VehicleOwnerAuth::error('Vehicle Owner profile not found.', 404);
        }

        return VehicleOwnerAuth::success(['profile' => $profile]);
    }

    public function update(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $input = $request->all();

        $protectedAttempted = array_values(array_intersect(array_keys($input), self::PROTECTED_PROFILE_FIELDS));
        if (!empty($protectedAttempted)) {
            return VehicleOwnerAuth::error(
                'Protected profile fields cannot be modified.',
                422,
                ['errors' => ['protected' => ['Cannot modify protected fields: ' . implode(', ', $protectedAttempted)]]]
            );
        }

        $unknownFields = array_values(array_diff(array_keys($input), self::EDITABLE_PROFILE_FIELDS));
        if (!empty($unknownFields)) {
            return VehicleOwnerAuth::error(
                'Unsupported profile fields supplied.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknownFields)]]]
            );
        }

        $prepared = [];
        foreach (self::EDITABLE_PROFILE_FIELDS as $field) {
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
                $prepared[$field] = ($trimmed === '' && $field !== 'name') ? null : $trimmed;
            } else {
                $prepared[$field] = $val;
            }
        }

        if (empty($prepared)) {
            return VehicleOwnerAuth::error('No editable profile fields provided.', 422);
        }

        $validator = Validator::make($prepared, [
            'name'        => ['sometimes', 'required', 'string', 'min:2', 'max:100'],
            'phone'       => ['sometimes', 'nullable', 'string', 'regex:/^(?:\+94|0)[1-9][0-9]{8}$/'],
            'city'        => ['sometimes', 'nullable', 'string', 'max:80'],
            'district'    => ['sometimes', 'nullable', 'string', 'max:80'],
            'address'     => ['sometimes', 'nullable', 'string', 'max:255'],
            'postal_code' => ['sometimes', 'nullable', 'string', 'regex:/^\d{5}$/'],
        ], [
            'phone.regex'       => 'Please enter a valid Sri Lankan phone number (e.g. 0771234567 or +94771234567).',
            'postal_code.regex' => 'Postal code must be a 5-digit Sri Lankan postal code.',
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Validation failed.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $validated = $validator->validated();
        $profile = $this->profileService->updateProfile($owner, $validated);

        return VehicleOwnerAuth::success([
            'message' => 'Profile updated successfully.',
            'profile' => $profile,
        ]);
    }

    public function uploadAvatar(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);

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
            return VehicleOwnerAuth::error('Invalid profile image.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $file = $request->file('avatar');
        $realMime = (string) ($file->getMimeType() ?? '');
        if (!in_array($realMime, self::ALLOWED_AVATAR_MIMES, true)) {
            return VehicleOwnerAuth::error('Unsupported image MIME type.', 422);
        }

        $imageInfo = @getimagesize($file->getRealPath());
        if ($imageInfo === false) {
            return VehicleOwnerAuth::error('Uploaded file is not a valid image.', 422);
        }

        $safeOwnerDir = $this->safeOwnerDirectory($owner['firebase_uid']);
        $ext = match ($realMime) {
            'image/png'  => 'png',
            'image/webp' => 'webp',
            default      => 'jpg',
        };
        $filename = (string) Str::uuid() . '.' . $ext;
        $directory = "vehicle-owner-avatars/{$safeOwnerDir}";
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
            $result = $this->profileService->updateAvatarMetadata($owner, $meta);
        } catch (HttpException $e) {
            // Only delete newly uploaded file when Firestore commit definitively did not occur (< 500)
            if ($e->getStatusCode() < 500) {
                $this->safeDeleteLocalAvatar($storagePath, $safeOwnerDir);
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
            $this->safeDeleteLocalAvatar($supersededPath, $safeOwnerDir);
        }

        return VehicleOwnerAuth::success([
            'message' => 'Profile image uploaded securely.',
            'profile' => $profile,
        ]);
    }

    public function showAvatar(Request $request): StreamedResponse|JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $safeOwnerDir = $this->safeOwnerDirectory($owner['firebase_uid']);
        $meta = $this->profileService->getAvatarMetadata($owner);

        if (!$meta || empty($meta['storage_path'])) {
            return VehicleOwnerAuth::error('Profile image not found.', 404);
        }

        $storagePath = (string) $meta['storage_path'];
        if (!$this->isSafeOwnerAvatarPath($storagePath, $safeOwnerDir)) {
            return VehicleOwnerAuth::error('Invalid avatar reference.', 404);
        }

        if (!Storage::disk('local')->exists($storagePath)) {
            return VehicleOwnerAuth::error('Profile image file is unavailable on this server.', 404);
        }

        $fullPath = Storage::disk('local')->path($storagePath);
        if (is_link($fullPath)) {
            return VehicleOwnerAuth::error('Invalid avatar reference.', 404);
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
        $owner = VehicleOwnerAuth::resolve($request);
        $safeOwnerDir = $this->safeOwnerDirectory($owner['firebase_uid']);
        $result = $this->profileService->clearAvatarMetadata($owner);

        $profile = $result['profile'] ?? $result;
        $supersededPath = is_string($result['superseded_storage_path'] ?? null)
            ? $result['superseded_storage_path']
            : null;

        if ($supersededPath) {
            $this->safeDeleteLocalAvatar($supersededPath, $safeOwnerDir);
        }

        return VehicleOwnerAuth::success([
            'message' => 'Profile image removed.',
            'profile' => $profile,
        ]);
    }

    private function safeOwnerDirectory(string $firebaseUid): string
    {
        $safe = preg_replace('/[^a-zA-Z0-9_-]/', '', $firebaseUid) ?? '';

        return $safe !== '' ? $safe : 'owner';
    }

    private function isSafeOwnerAvatarPath(string $storagePath, string $safeOwnerDir): bool
    {
        if (str_contains($storagePath, '..') || str_contains($storagePath, '\\')) {
            return false;
        }

        $prefix = "vehicle-owner-avatars/{$safeOwnerDir}/";
        if (!str_starts_with($storagePath, $prefix)) {
            return false;
        }

        $filename = substr($storagePath, strlen($prefix));

        return (bool) preg_match('/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/', $filename);
    }

    private function safeDeleteLocalAvatar(string $storagePath, string $safeOwnerDir): void
    {
        if (!$this->isSafeOwnerAvatarPath($storagePath, $safeOwnerDir)) {
            return;
        }

        try {
            Storage::disk('local')->delete($storagePath);
        } catch (Throwable $e) {
            Log::warning('VehicleOwnerProfileController: Failed to delete superseded avatar file.', [
                'error' => $e->getMessage(),
            ]);
        }
    }

    public function getPreferences(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $result = $this->profileService->getPreferences($owner);

        return VehicleOwnerAuth::success($result);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $input = $request->all();

        if (empty($input)) {
            return VehicleOwnerAuth::error('No preference fields supplied.', 422);
        }

        $unknownKeys = array_values(array_diff(array_keys($input), self::ALLOWED_PREFERENCE_KEYS));
        if (!empty($unknownKeys)) {
            return VehicleOwnerAuth::error(
                'Unsupported preference keys supplied.',
                422,
                ['errors' => ['preferences' => ['Unsupported preference keys: ' . implode(', ', $unknownKeys)]]]
            );
        }

        foreach ($input as $key => $val) {
            if (!is_bool($val)) {
                return VehicleOwnerAuth::error(
                    'Preference values must be booleans.',
                    422,
                    ['errors' => [$key => ["The {$key} field must be true or false."]]]
                );
            }
        }

        $result = $this->profileService->updatePreferences($owner, $input);

        return VehicleOwnerAuth::success(array_merge([
            'message' => 'Preferences updated successfully.',
        ], $result));
    }
}
