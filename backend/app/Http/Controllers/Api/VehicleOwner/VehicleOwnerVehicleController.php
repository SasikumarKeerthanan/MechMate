<?php

namespace App\Http\Controllers\Api\VehicleOwner;

use App\Http\Controllers\Controller;
use App\Services\Contracts\VehicleOwnerVehicleServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerVehicleService;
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

class VehicleOwnerVehicleController extends Controller
{
    private const EDITABLE_VEHICLE_FIELDS = [
        'vehicle_type',
        'brand',
        'model',
        'year',
        'fuel_type',
        'transmission_type',
        'nickname',
        'registration_number',
        'mileage',
        'color',
        'notes',
        'is_default',
    ];

    private const PROTECTED_VEHICLE_FIELDS = [
        'id',
        'owner_uid',
        'owner_id',
        'firebase_uid',
        'user_id',
        'image',
        'image_url',
        'has_image',
        'created_at',
        'updated_at',
    ];

    private const ALLOWED_IMAGE_MIMES = [
        'image/jpeg',
        'image/png',
        'image/webp',
    ];

    public function __construct(
        private readonly VehicleOwnerVehicleServiceInterface $vehicleService,
    ) {}

    public function referenceData(Request $request): JsonResponse
    {
        VehicleOwnerAuth::resolve($request);

        return VehicleOwnerAuth::success([
            'reference_data' => $this->vehicleService->getReferenceData(),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $vehicles = $this->vehicleService->listVehicles($owner);

        return VehicleOwnerAuth::success(['vehicles' => $vehicles]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $vehicle = $this->vehicleService->getVehicle($owner, $id);

        return VehicleOwnerAuth::success(['vehicle' => $vehicle]);
    }

    public function store(Request $request): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $input = $request->all();

        $protectedAttempted = array_values(array_intersect(array_keys($input), self::PROTECTED_VEHICLE_FIELDS));
        if (!empty($protectedAttempted)) {
            return VehicleOwnerAuth::error(
                'Protected vehicle fields cannot be supplied.',
                422,
                ['errors' => ['protected' => ['Cannot supply protected fields: ' . implode(', ', $protectedAttempted)]]]
            );
        }

        $unknownFields = array_values(array_diff(array_keys($input), self::EDITABLE_VEHICLE_FIELDS));
        if (!empty($unknownFields)) {
            return VehicleOwnerAuth::error(
                'Unsupported vehicle fields supplied.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknownFields)]]]
            );
        }

        $prepared = $this->normalizeVehicleInput($input, false);
        $maxYear = (int) date('Y') + 1;

        $validator = Validator::make($prepared, [
            'vehicle_type'        => ['required', 'string', 'in:' . implode(',', FirebaseVehicleOwnerVehicleService::VEHICLE_TYPES)],
            'brand'               => ['required', 'string', 'max:60'],
            'model'               => ['required', 'string', 'max:80'],
            'year'                => ['required', 'integer', 'min:1950', "max:{$maxYear}"],
            'fuel_type'           => ['required', 'string', 'in:' . implode(',', FirebaseVehicleOwnerVehicleService::FUEL_TYPES)],
            'transmission_type'   => ['required', 'string', 'in:' . implode(',', FirebaseVehicleOwnerVehicleService::TRANSMISSION_TYPES)],
            'nickname'            => ['sometimes', 'nullable', 'string', 'max:60'],
            'registration_number' => ['sometimes', 'nullable', 'string', 'max:20', 'regex:/^[A-Z0-9\s-]{2,20}$/'],
            'mileage'             => ['sometimes', 'nullable', 'integer', 'min:0', 'max:2000000'],
            'color'               => ['sometimes', 'nullable', 'string', 'max:40'],
            'notes'               => ['sometimes', 'nullable', 'string', 'max:500'],
            'is_default'          => ['sometimes', 'boolean'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Validation failed.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $validated = $validator->validated();
        if (!FirebaseVehicleOwnerVehicleService::isValidVehicleCombination(
            $validated['vehicle_type'],
            $validated['brand'],
            $validated['model']
        )) {
            return VehicleOwnerAuth::error(
                'Selected brand and model do not match the selected vehicle type.',
                422,
                ['errors' => ['model' => ['Invalid vehicle type, brand, and model combination.']]]
            );
        }

        $vehicle = $this->vehicleService->createVehicle($owner, $validated);

        return VehicleOwnerAuth::success([
            'message' => 'Vehicle registered successfully.',
            'vehicle' => $vehicle,
        ], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $input = $request->all();

        $protectedAttempted = array_values(array_intersect(array_keys($input), self::PROTECTED_VEHICLE_FIELDS));
        if (!empty($protectedAttempted)) {
            return VehicleOwnerAuth::error(
                'Protected vehicle fields cannot be modified.',
                422,
                ['errors' => ['protected' => ['Cannot modify protected fields: ' . implode(', ', $protectedAttempted)]]]
            );
        }

        $unknownFields = array_values(array_diff(array_keys($input), self::EDITABLE_VEHICLE_FIELDS));
        if (!empty($unknownFields)) {
            return VehicleOwnerAuth::error(
                'Unsupported vehicle fields supplied.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknownFields)]]]
            );
        }

        $prepared = $this->normalizeVehicleInput($input, true);
        if (empty($prepared)) {
            return VehicleOwnerAuth::error('No editable vehicle fields provided.', 422);
        }

        $maxYear = (int) date('Y') + 1;
        $validator = Validator::make($prepared, [
            'vehicle_type'        => ['sometimes', 'required', 'string', 'in:' . implode(',', FirebaseVehicleOwnerVehicleService::VEHICLE_TYPES)],
            'brand'               => ['sometimes', 'required', 'string', 'max:60'],
            'model'               => ['sometimes', 'required', 'string', 'max:80'],
            'year'                => ['sometimes', 'required', 'integer', 'min:1950', "max:{$maxYear}"],
            'fuel_type'           => ['sometimes', 'required', 'string', 'in:' . implode(',', FirebaseVehicleOwnerVehicleService::FUEL_TYPES)],
            'transmission_type'   => ['sometimes', 'required', 'string', 'in:' . implode(',', FirebaseVehicleOwnerVehicleService::TRANSMISSION_TYPES)],
            'nickname'            => ['sometimes', 'nullable', 'string', 'max:60'],
            'registration_number' => ['sometimes', 'nullable', 'string', 'max:20', 'regex:/^[A-Z0-9\s-]{2,20}$/'],
            'mileage'             => ['sometimes', 'nullable', 'integer', 'min:0', 'max:2000000'],
            'color'               => ['sometimes', 'nullable', 'string', 'max:40'],
            'notes'               => ['sometimes', 'nullable', 'string', 'max:500'],
            'is_default'          => ['sometimes', 'boolean'],
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Validation failed.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $vehicle = $this->vehicleService->updateVehicle($owner, $id, $validator->validated());

        return VehicleOwnerAuth::success([
            'message' => 'Vehicle updated successfully.',
            'vehicle' => $vehicle,
        ]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $safeOwnerDir = $this->safeSegment($owner['firebase_uid'], 'owner');
        $safeVehicleDir = $this->safeSegment($id, 'vehicle');

        $result = $this->vehicleService->deleteVehicle($owner, $id);
        $supersededPath = is_string($result['superseded_storage_path'] ?? null)
            ? $result['superseded_storage_path']
            : null;

        if ($supersededPath) {
            $this->safeDeleteLocalImage($supersededPath, $safeOwnerDir, $safeVehicleDir);
        }

        return VehicleOwnerAuth::success([
            'message'                => 'Vehicle removed successfully.',
            'replacement_default_id' => $result['replacement_default_id'] ?? null,
        ]);
    }

    public function setDefault(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $vehicle = $this->vehicleService->setDefaultVehicle($owner, $id);

        return VehicleOwnerAuth::success([
            'message' => 'Default vehicle updated.',
            'vehicle' => $vehicle,
        ]);
    }

    public function uploadImage(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        // Verify vehicle exists and belongs to owner before storing any file
        $this->vehicleService->getVehicle($owner, $id);

        $validator = Validator::make($request->all(), [
            'image' => [
                'required',
                'file',
                'mimes:jpg,jpeg,png,webp',
                'max:5120',
                'dimensions:min_width=32,min_height=32,max_width=4096,max_height=4096',
            ],
        ], [
            'image.mimes'      => 'Only JPG, JPEG, PNG, and WEBP images are permitted.',
            'image.max'        => 'Vehicle image size must not exceed 5 MB.',
            'image.dimensions' => 'Vehicle image dimensions must be between 32x32 and 4096x4096 pixels.',
        ]);

        if ($validator->fails()) {
            return VehicleOwnerAuth::error('Invalid vehicle image.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $file = $request->file('image');
        $realMime = (string) ($file->getMimeType() ?? '');
        if (!in_array($realMime, self::ALLOWED_IMAGE_MIMES, true)) {
            return VehicleOwnerAuth::error('Unsupported image MIME type.', 422);
        }

        if (@getimagesize($file->getRealPath()) === false) {
            return VehicleOwnerAuth::error('Uploaded file is not a valid image.', 422);
        }

        $safeOwnerDir = $this->safeSegment($owner['firebase_uid'], 'owner');
        $safeVehicleDir = $this->safeSegment($id, 'vehicle');
        $ext = match ($realMime) {
            'image/png'  => 'png',
            'image/webp' => 'webp',
            default      => 'jpg',
        };
        $filename = (string) Str::uuid() . '.' . $ext;
        $directory = "vehicle-owner-vehicles/{$safeOwnerDir}/{$safeVehicleDir}";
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
            $result = $this->vehicleService->updateImageMetadata($owner, $id, $meta);
        } catch (HttpException $e) {
            if ($e->getStatusCode() < 500) {
                $this->safeDeleteLocalImage($storagePath, $safeOwnerDir, $safeVehicleDir);
            }
            throw $e;
        }

        $vehicle = $result['vehicle'] ?? $result;
        $supersededPath = is_string($result['superseded_storage_path'] ?? null)
            ? $result['superseded_storage_path']
            : null;

        if ($supersededPath && $supersededPath !== $storagePath) {
            $this->safeDeleteLocalImage($supersededPath, $safeOwnerDir, $safeVehicleDir);
        }

        return VehicleOwnerAuth::success([
            'message' => 'Vehicle image uploaded securely.',
            'vehicle' => $vehicle,
        ]);
    }

    public function showImage(Request $request, string $id): StreamedResponse|JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $safeOwnerDir = $this->safeSegment($owner['firebase_uid'], 'owner');
        $safeVehicleDir = $this->safeSegment($id, 'vehicle');
        $meta = $this->vehicleService->getImageMetadata($owner, $id);

        if (!$meta || empty($meta['storage_path'])) {
            return VehicleOwnerAuth::error('Vehicle image not found.', 404);
        }

        $storagePath = (string) $meta['storage_path'];
        if (!$this->isSafeVehicleImagePath($storagePath, $safeOwnerDir, $safeVehicleDir)) {
            return VehicleOwnerAuth::error('Invalid vehicle image reference.', 404);
        }

        if (!Storage::disk('local')->exists($storagePath)) {
            return VehicleOwnerAuth::error('Vehicle image file is unavailable on this server.', 404);
        }

        $fullPath = Storage::disk('local')->path($storagePath);
        if (is_link($fullPath)) {
            return VehicleOwnerAuth::error('Invalid vehicle image reference.', 404);
        }

        $mimeType = in_array($meta['mime_type'] ?? '', self::ALLOWED_IMAGE_MIMES, true)
            ? $meta['mime_type']
            : 'image/jpeg';

        return Storage::disk('local')->response($storagePath, null, [
            'Content-Type'  => $mimeType,
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    public function destroyImage(Request $request, string $id): JsonResponse
    {
        $owner = VehicleOwnerAuth::resolve($request);
        $safeOwnerDir = $this->safeSegment($owner['firebase_uid'], 'owner');
        $safeVehicleDir = $this->safeSegment($id, 'vehicle');

        $result = $this->vehicleService->clearImageMetadata($owner, $id);
        $vehicle = $result['vehicle'] ?? $result;
        $supersededPath = is_string($result['superseded_storage_path'] ?? null)
            ? $result['superseded_storage_path']
            : null;

        if ($supersededPath) {
            $this->safeDeleteLocalImage($supersededPath, $safeOwnerDir, $safeVehicleDir);
        }

        return VehicleOwnerAuth::success([
            'message' => 'Vehicle image removed.',
            'vehicle' => $vehicle,
        ]);
    }

    private function normalizeVehicleInput(array $input, bool $isPatch): array
    {
        $optionalStrings = ['nickname', 'registration_number', 'color', 'notes'];
        $prepared = [];

        foreach (self::EDITABLE_VEHICLE_FIELDS as $field) {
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
                if ($field === 'registration_number') {
                    $trimmed = strtoupper($trimmed);
                }
                if (in_array($field, $optionalStrings, true) && $trimmed === '') {
                    $prepared[$field] = null;
                } else {
                    $prepared[$field] = $trimmed;
                }
            } else {
                $prepared[$field] = $val;
            }
        }

        return $prepared;
    }

    private function safeSegment(string $raw, string $fallback): string
    {
        $safe = preg_replace('/[^a-zA-Z0-9_-]/', '', $raw) ?? '';

        return $safe !== '' ? $safe : $fallback;
    }

    private function isSafeVehicleImagePath(string $storagePath, string $safeOwnerDir, string $safeVehicleDir): bool
    {
        if (str_contains($storagePath, '..') || str_contains($storagePath, '\\')) {
            return false;
        }

        $prefix = "vehicle-owner-vehicles/{$safeOwnerDir}/{$safeVehicleDir}/";
        if (!str_starts_with($storagePath, $prefix)) {
            return false;
        }

        $filename = substr($storagePath, strlen($prefix));

        return (bool) preg_match('/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/', $filename);
    }

    private function safeDeleteLocalImage(string $storagePath, string $safeOwnerDir, string $safeVehicleDir): void
    {
        if (!$this->isSafeVehicleImagePath($storagePath, $safeOwnerDir, $safeVehicleDir)) {
            return;
        }

        try {
            Storage::disk('local')->delete($storagePath);
        } catch (Throwable $e) {
            Log::warning('VehicleOwnerVehicleController: Failed to delete superseded vehicle image.', [
                'error' => $e->getMessage(),
            ]);
        }
    }
}
