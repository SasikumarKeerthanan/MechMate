<?php

namespace App\Services\Firebase;

use App\Services\Contracts\MechanicPreferencesServiceInterface;
use App\Support\MechanicRequestHelper;
use App\Support\ProviderEligibility;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseMechanicPreferencesService implements MechanicPreferencesServiceInterface
{
    private const ACTIVE_JOB_STATUSES = ['accepted', 'en_route', 'arrived', 'in_progress'];
    private const NON_ACTIVE_JOB_STATUSES = ['pending', 'rejected', 'completed', 'cancelled'];
    private const ELIGIBLE_PROVIDER_STATUSES = ['approved', 'active'];

    private ?FirestoreClient $db = null;

    public function __construct(
        private readonly ?Firestore $firestore = null,
    ) {
        $this->initializeFirestore();
    }

    private function initializeFirestore(): void
    {
        try {
            $service = $this->firestore ?? app(Firestore::class);
            $this->db = $service->database();
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicPreferencesService: Firestore initialization failed.', [
                'error' => $e->getMessage(),
            ]);
            $this->db = null;
        }
    }

    private function ensureDb(): FirestoreClient
    {
        if (!$this->db) {
            throw new HttpException(503, 'Database service is temporarily unavailable.');
        }

        return $this->db;
    }

    /**
     * Resolve and validate the authenticated Mechanic's `providers` document.
     *
     * @return array{ref: DocumentReference, data: array}
     */
    private function resolveProviderDocument(array $mechanicContext): array
    {
        $db = $this->ensureDb();
        $providerId = $mechanicContext['provider_id'];
        $uid = $mechanicContext['firebase_uid'];

        try {
            $ref = $db->collection('providers')->document($providerId);
            $snap = $ref->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicPreferencesService: Failed to read provider document.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to access Mechanic preferences storage.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Mechanic profile not found.');
        }

        $data = $snap->data() ?? [];
        $this->assertEligibleProviderIdentity($data, $providerId, $uid);

        return ['ref' => $ref, 'data' => $data];
    }

    private function assertEligibleProviderIdentity(array $data, string $expectedProviderId, string $expectedUid): void
    {
        $storedUid = trim((string) ($data['firebase_uid'] ?? ''));
        if ($storedUid === '' || $storedUid !== $expectedUid) {
            throw new HttpException(403, 'Mechanic account identity mismatch.');
        }

        if (isset($data['id']) && trim((string) $data['id']) !== '' && trim((string) $data['id']) !== $expectedProviderId) {
            throw new HttpException(403, 'Mechanic provider document identifier mismatch.');
        }

        if (ProviderEligibility::normalizeType($data['type'] ?? null) !== 'mechanic') {
            throw new HttpException(403, 'Provider account is not a Mechanic profile.');
        }

        $status = strtolower(trim((string) ($data['status'] ?? '')));
        $approvalStatus = strtolower(trim((string) ($data['approval_status'] ?? '')));
        if (
            !in_array($status, self::ELIGIBLE_PROVIDER_STATUSES, true) ||
            !in_array($approvalStatus, self::ELIGIBLE_PROVIDER_STATUSES, true)
        ) {
            throw new HttpException(403, 'Your Mechanic account is not approved or active for operational updates.');
        }
    }

    private function formatPreferences(array $data): array
    {
        $hasSkills = array_key_exists('skills', $data) && is_array($data['skills']);
        $hasVehicles = array_key_exists('supported_vehicle_types', $data) && is_array($data['supported_vehicle_types']);
        $hasCategories = array_key_exists('supported_breakdown_categories', $data) && is_array($data['supported_breakdown_categories']);

        return [
            'skills'                         => $hasSkills ? array_values($data['skills']) : [],
            'supported_vehicle_types'        => $hasVehicles ? array_values($data['supported_vehicle_types']) : [],
            'supported_breakdown_categories' => $hasCategories ? array_values($data['supported_breakdown_categories']) : [],
            'is_configured'                  => $hasSkills || $hasVehicles || $hasCategories,
            'preferences_updated_at'         => $data['preferences_updated_at'] ?? null,
        ];
    }

    private function formatWorkingHours(array $data): array
    {
        $hasHours = array_key_exists('working_hours', $data) && is_array($data['working_hours']) && count($data['working_hours']) === 7;

        return [
            'working_hours'            => $hasHours ? array_values($data['working_hours']) : [],
            'timezone'                 => (string) ($data['working_hours_timezone'] ?? 'Asia/Colombo'),
            'is_configured'            => $hasHours,
            'working_hours_updated_at' => $data['working_hours_updated_at'] ?? null,
        ];
    }

    private function formatServiceAreas(array $data): array
    {
        $district = $data['service_district'] ?? null;
        $city = $data['service_city'] ?? null;
        $additional = is_array($data['additional_service_areas'] ?? null)
            ? array_values($data['additional_service_areas'])
            : [];
        $radius = isset($data['service_radius_km']) && is_numeric($data['service_radius_km'])
            ? (int) $data['service_radius_km']
            : null;

        return [
            'primary_district'         => $district,
            'primary_city'             => $city,
            'additional_areas'         => $additional,
            'service_radius_km'        => $radius,
            'is_configured'            => $district !== null || $city !== null || $radius !== null,
            'service_areas_updated_at' => $data['service_areas_updated_at'] ?? null,
        ];
    }

    public function getPreferences(array $mechanicContext): array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);

        return $this->formatPreferences($resolved['data']);
    }

    public function updatePreferences(array $mechanicContext, array $fields): array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);
        $now = now()->toIso8601String();
        $payload = array_merge($fields, [
            'preferences_updated_at' => $now,
            'updated_at'             => $now,
        ]);

        try {
            $resolved['ref']->set($payload, ['merge' => true]);
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicPreferencesService: Failed to update preferences.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save Mechanic preferences.');
        }

        return $this->formatPreferences(array_merge($resolved['data'], $payload));
    }

    public function getWorkingHours(array $mechanicContext): array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);

        return $this->formatWorkingHours($resolved['data']);
    }

    public function updateWorkingHours(array $mechanicContext, array $schedule): array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);
        $now = now()->toIso8601String();
        $payload = [
            'working_hours'            => array_values($schedule),
            'working_hours_timezone'   => 'Asia/Colombo',
            'working_hours_updated_at' => $now,
            'updated_at'               => $now,
        ];

        try {
            $resolved['ref']->set($payload, ['merge' => true]);
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicPreferencesService: Failed to update working hours.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save working hours.');
        }

        return $this->formatWorkingHours(array_merge($resolved['data'], $payload));
    }

    public function getServiceAreas(array $mechanicContext): array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);

        return $this->formatServiceAreas($resolved['data']);
    }

    public function updateServiceAreas(array $mechanicContext, array $fields): array
    {
        $resolved = $this->resolveProviderDocument($mechanicContext);
        $now = now()->toIso8601String();
        $payload = [
            'service_district'         => $fields['primary_district'],
            'service_city'             => $fields['primary_city'],
            'additional_service_areas' => array_values($fields['additional_areas']),
            'service_radius_km'        => (int) $fields['service_radius_km'],
            'service_areas_updated_at' => $now,
            'updated_at'               => $now,
        ];

        try {
            $resolved['ref']->set($payload, ['merge' => true]);
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicPreferencesService: Failed to update service areas.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to save service areas.');
        }

        return $this->formatServiceAreas(array_merge($resolved['data'], $payload));
    }

    /**
     * Authoritative check of `mechanic_requests` for any active or ambiguous assigned job.
     * Fails closed (known: false) if Firestore queries fail.
     *
     * @return array{known: bool, has_active_job: bool, reason: ?string}
     */
    private function checkActiveAssignedJobs(FirestoreClient $db, array $mechanicContext): array
    {
        $fetched = MechanicRequestHelper::fetchMechanicAssignedCandidates($db, $mechanicContext);
        if ($fetched['query_failed']) {
            return [
                'known'          => false,
                'has_active_job' => false,
                'reason'         => $fetched['error_reason'] ?? 'Authoritative active-job verification is temporarily unavailable.',
            ];
        }

        foreach ($fetched['records'] as $docData) {
            $rawStatus = MechanicRequestHelper::normalizeStatus($docData['status'] ?? null);
            if (in_array($rawStatus, MechanicRequestHelper::NON_ACTIVE_STATUSES, true)) {
                continue;
            }

            $assignment = MechanicRequestHelper::hasConsistentAssignment($docData, $mechanicContext);
            if (!$assignment['valid']) {
                return [
                    'known'          => false,
                    'has_active_job' => true,
                    'reason'         => $assignment['reason'] ?? 'Conflicting active-job assignment detected; cannot switch to Available.',
                ];
            }

            if (in_array($rawStatus, MechanicRequestHelper::ACTIVE_STATUSES, true)) {
                return [
                    'known'          => true,
                    'has_active_job' => true,
                    'reason'         => 'Availability cannot be set to Available while an active job is in progress.',
                ];
            }

            return [
                'known'          => false,
                'has_active_job' => true,
                'reason'         => 'An assigned request has an unknown status; cannot switch to Available.',
            ];
        }

        if ($fetched['is_truncated']) {
            return [
                'known'          => false,
                'has_active_job' => false,
                'reason'         => 'Active-job verification query reached the bounded limit; cannot confirm absence of active jobs.',
            ];
        }

        return [
            'known'          => true,
            'has_active_job' => false,
            'reason'         => null,
        ];
    }

    private function formatAvailability(array $data, array $activeCheck): array
    {
        $raw = strtolower(trim((string) ($data['availability_status'] ?? '')));
        $availability = in_array($raw, ['available', 'busy', 'offline'], true) ? $raw : null;

        return [
            'availability'            => $availability,
            'is_configured'           => $availability !== null,
            'availability_updated_at' => $data['availability_updated_at'] ?? null,
            'active_job_check_known'  => $activeCheck['known'],
            'has_active_job'          => $activeCheck['has_active_job'],
            'can_set_available'       => $activeCheck['known'] && !$activeCheck['has_active_job'],
            'restriction_reason'      => $activeCheck['reason'],
        ];
    }

    public function getAvailability(array $mechanicContext): array
    {
        $db = $this->ensureDb();
        $resolved = $this->resolveProviderDocument($mechanicContext);
        $activeCheck = $this->checkActiveAssignedJobs($db, $mechanicContext);

        return $this->formatAvailability($resolved['data'], $activeCheck);
    }

    public function updateAvailability(array $mechanicContext, string $availability): array
    {
        $db = $this->ensureDb();
        $providerId = $mechanicContext['provider_id'];
        $uid = $mechanicContext['firebase_uid'];

        $activeCheck = $this->checkActiveAssignedJobs($db, $mechanicContext);

        if ($availability === 'available') {
            if (!$activeCheck['known']) {
                throw new HttpException(503, $activeCheck['reason'] ?? 'Unable to verify active jobs.');
            }
            if ($activeCheck['has_active_job']) {
                throw new HttpException(409, $activeCheck['reason'] ?? 'Cannot set availability to Available while an active job is in progress.');
            }
        }

        $ref = $db->collection('providers')->document($providerId);
        $now = now()->toIso8601String();

        try {
            $mergedData = $db->runTransaction(function ($transaction) use ($ref, $providerId, $uid, $availability, $now) {
                $snap = $transaction->snapshot($ref);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Mechanic profile not found.');
                }

                $data = $snap->data() ?? [];
                $this->assertEligibleProviderIdentity($data, $providerId, $uid);

                $payload = [
                    'availability_status'     => $availability,
                    'availability_updated_at' => $now,
                    'updated_at'              => $now,
                ];
                $transaction->set($ref, $payload, ['merge' => true]);

                return array_merge($data, $payload);
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseMechanicPreferencesService: Failed to update availability.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to update Mechanic availability.');
        }

        return $this->formatAvailability($mergedData, $activeCheck);
    }
}
