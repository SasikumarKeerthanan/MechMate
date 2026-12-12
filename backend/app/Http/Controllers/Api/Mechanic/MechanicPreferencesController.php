<?php

namespace App\Http\Controllers\Api\Mechanic;

use App\Http\Controllers\Controller;
use App\Services\Contracts\MechanicPreferencesServiceInterface;
use App\Support\MechanicAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class MechanicPreferencesController extends Controller
{
    private const ALLOWED_SKILLS = [
        'Engine systems',
        'Electrical systems',
        'Battery and starting systems',
        'Brake systems',
        'Transmission systems',
        'Cooling systems',
        'Tyres and wheels',
        'General mechanical repairs',
        'Roadside assistance',
    ];

    private const ALLOWED_VEHICLE_TYPES = [
        'Car',
        'SUV',
        'Van',
        'Motorbike',
        'Three-Wheeler',
        'Heavy-Duty',
        'Electric-Hybrid',
    ];

    private const ALLOWED_BREAKDOWN_CATEGORIES = [
        'Engine or starting problem',
        'Flat tyre or wheel problem',
        'Battery or electrical problem',
        'Overheating',
        'Fuel-related problem',
        'Brake or steering issue',
        'Transmission problem',
        'Other',
    ];

    private const DAYS_OF_WEEK = [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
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

    private const ALLOWED_AVAILABILITY_STATUSES = ['available', 'busy', 'offline'];

    public function __construct(
        private readonly MechanicPreferencesServiceInterface $preferencesService,
    ) {}

    public function showPreferences(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $preferences = $this->preferencesService->getPreferences($mechanic);

        return MechanicAuth::success(['preferences' => $preferences]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();
        $allowedKeys = ['skills', 'supported_vehicle_types', 'supported_breakdown_categories'];

        $unknown = array_values(array_diff(array_keys($input), $allowedKeys));
        if (!empty($unknown)) {
            return MechanicAuth::error(
                'Unsupported or protected preference fields supplied.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknown)]]]
            );
        }

        if (empty($input)) {
            return MechanicAuth::error('No editable preference fields provided.', 422);
        }

        $validator = Validator::make($input, [
            'skills'                         => ['sometimes', 'required', 'array', 'min:1', 'max:20'],
            'skills.*'                       => ['required', 'string', Rule::in(self::ALLOWED_SKILLS)],
            'supported_vehicle_types'        => ['sometimes', 'required', 'array', 'min:1', 'max:15'],
            'supported_vehicle_types.*'      => ['required', 'string', Rule::in(self::ALLOWED_VEHICLE_TYPES)],
            'supported_breakdown_categories' => ['sometimes', 'array', 'max:15'],
            'supported_breakdown_categories.*' => ['required', 'string', Rule::in(self::ALLOWED_BREAKDOWN_CATEGORIES)],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Validation failed.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $validated = $validator->validated();
        foreach ($validated as $key => $list) {
            if (count($list) !== count(array_unique($list))) {
                return MechanicAuth::error('Duplicate entries are not permitted.', 422, [
                    'errors' => [$key => ['Duplicate entries are not permitted.']],
                ]);
            }
            $validated[$key] = array_values($list);
        }

        $preferences = $this->preferencesService->updatePreferences($mechanic, $validated);

        return MechanicAuth::success([
            'message'     => 'Skills and vehicle preferences updated successfully.',
            'preferences' => $preferences,
        ]);
    }

    public function showWorkingHours(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $workingHours = $this->preferencesService->getWorkingHours($mechanic);

        return MechanicAuth::success($workingHours);
    }

    public function updateWorkingHours(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();

        $unknown = array_values(array_diff(array_keys($input), ['working_hours']));
        if (!empty($unknown)) {
            return MechanicAuth::error(
                'Unsupported fields supplied for working hours.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknown)]]]
            );
        }

        $rawSchedule = $input['working_hours'] ?? null;
        if (!is_array($rawSchedule) || count($rawSchedule) !== 7) {
            return MechanicAuth::error('Weekly working hours must include all 7 days (Monday to Sunday).', 422, [
                'errors' => ['working_hours' => ['Exactly 7 day entries (Monday through Sunday) are required.']],
            ]);
        }

        $byDay = [];
        foreach ($rawSchedule as $row) {
            if (!is_array($row)) {
                return MechanicAuth::error('Invalid working-hour entry format.', 422);
            }
            $rowUnknown = array_values(array_diff(array_keys($row), ['day', 'enabled', 'open_time', 'close_time']));
            if (!empty($rowUnknown)) {
                return MechanicAuth::error('Unsupported keys in working-hour entry.', 422);
            }

            $day = is_string($row['day'] ?? null) ? trim($row['day']) : '';
            if (!in_array($day, self::DAYS_OF_WEEK, true)) {
                return MechanicAuth::error("Invalid working day: {$day}.", 422);
            }
            if (isset($byDay[$day])) {
                return MechanicAuth::error("Duplicate day entry: {$day}.", 422);
            }
            if (!is_bool($row['enabled'] ?? null)) {
                return MechanicAuth::error("{$day}: enabled must be a boolean.", 422);
            }

            if (!$row['enabled']) {
                $byDay[$day] = [
                    'day'        => $day,
                    'enabled'    => false,
                    'open_time'  => '',
                    'close_time' => '',
                ];
                continue;
            }

            $open = is_string($row['open_time'] ?? null) ? trim($row['open_time']) : '';
            $close = is_string($row['close_time'] ?? null) ? trim($row['close_time']) : '';
            if (
                !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $open) ||
                !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $close)
            ) {
                return MechanicAuth::error("{$day}: opening and closing times must use valid 24-hour HH:MM format.", 422);
            }
            if ($close <= $open) {
                return MechanicAuth::error(
                    "{$day}: closing time must be later than opening time (overnight schedules are not supported).",
                    422
                );
            }

            $byDay[$day] = [
                'day'        => $day,
                'enabled'    => true,
                'open_time'  => $open,
                'close_time' => $close,
            ];
        }

        $ordered = [];
        foreach (self::DAYS_OF_WEEK as $day) {
            if (!isset($byDay[$day])) {
                return MechanicAuth::error("Missing schedule entry for {$day}.", 422);
            }
            $ordered[] = $byDay[$day];
        }

        $result = $this->preferencesService->updateWorkingHours($mechanic, $ordered);

        return MechanicAuth::success(array_merge([
            'message' => 'Working hours updated successfully.',
        ], $result));
    }

    public function showServiceAreas(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $serviceAreas = $this->preferencesService->getServiceAreas($mechanic);

        return MechanicAuth::success(['service_area' => $serviceAreas]);
    }

    public function updateServiceAreas(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();
        $allowedKeys = ['primary_district', 'primary_city', 'additional_areas', 'service_radius_km'];

        $unknown = array_values(array_diff(array_keys($input), $allowedKeys));
        if (!empty($unknown)) {
            return MechanicAuth::error(
                'Unsupported fields supplied for service areas.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknown)]]]
            );
        }

        $validator = Validator::make($input, [
            'primary_district'  => ['required', 'string', Rule::in(self::SRI_LANKAN_DISTRICTS)],
            'primary_city'      => ['required', 'string', 'min:2', 'max:100'],
            'additional_areas'  => ['sometimes', 'array', 'max:15'],
            'additional_areas.*'=> ['required', 'string', 'min:2', 'max:100'],
            'service_radius_km' => ['required', 'integer', 'min:1', 'max:200'],
        ]);

        if ($validator->fails()) {
            return MechanicAuth::error('Validation failed.', 422, ['errors' => $validator->errors()->toArray()]);
        }

        $validated = $validator->validated();
        $validated['primary_city'] = trim($validated['primary_city']);
        $seenLower = [];
        $cleanedAreas = [];
        foreach ($validated['additional_areas'] ?? [] as $rawArea) {
            $clean = trim($rawArea);
            $lower = strtolower($clean);
            if ($clean === '' || isset($seenLower[$lower])) {
                return MechanicAuth::error("Duplicate or invalid additional service area: {$clean}.", 422, [
                    'errors' => ['additional_areas' => ["Duplicate or invalid service area: {$clean}."]],
                ]);
            }
            $seenLower[$lower] = true;
            $cleanedAreas[] = $clean;
        }
        $validated['additional_areas'] = $cleanedAreas;

        $serviceArea = $this->preferencesService->updateServiceAreas($mechanic, $validated);

        return MechanicAuth::success([
            'message'      => 'Service area preferences updated successfully.',
            'service_area' => $serviceArea,
        ]);
    }

    public function showAvailability(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $availability = $this->preferencesService->getAvailability($mechanic);

        return MechanicAuth::success($availability);
    }

    public function updateAvailability(Request $request): JsonResponse
    {
        $mechanic = MechanicAuth::resolve($request);
        $input = $request->all();

        $unknown = array_values(array_diff(array_keys($input), ['availability']));
        if (!empty($unknown)) {
            return MechanicAuth::error(
                'Unsupported or protected fields supplied for availability.',
                422,
                ['errors' => ['fields' => ['Unsupported fields: ' . implode(', ', $unknown)]]]
            );
        }

        $raw = is_string($input['availability'] ?? null) ? strtolower(trim($input['availability'])) : '';
        if (!in_array($raw, self::ALLOWED_AVAILABILITY_STATUSES, true)) {
            return MechanicAuth::error('Availability must be available, busy, or offline.', 422, [
                'errors' => ['availability' => ['Invalid availability status.']],
            ]);
        }

        $result = $this->preferencesService->updateAvailability($mechanic, $raw);

        return MechanicAuth::success(array_merge([
            'message' => 'Availability status updated successfully.',
        ], $result));
    }
}
