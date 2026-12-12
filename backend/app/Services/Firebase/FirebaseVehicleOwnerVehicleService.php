<?php

namespace App\Services\Firebase;

use App\Services\Contracts\VehicleOwnerVehicleServiceInterface;
use App\Support\VehicleOwnerAuth;
use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Kreait\Firebase\Contract\Firestore;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class FirebaseVehicleOwnerVehicleService implements VehicleOwnerVehicleServiceInterface
{
    public const VEHICLE_TYPES = [
        'Car',
        'SUV',
        'Van',
        'Motorbike',
        'Three-Wheeler',
        'Heavy-Duty',
        'Electric-Hybrid',
    ];

    public const FUEL_TYPES = [
        'Petrol',
        'Diesel',
        'Hybrid (Petrol-Electric)',
        'Electric (EV)',
        'CNG / LPG',
    ];

    public const TRANSMISSION_TYPES = [
        'Automatic',
        'Manual',
        'CVT',
        'DCT (Dual-Clutch)',
        'Single-Speed (EV)',
    ];

    public const BRANDS_BY_TYPE = [
        'Car'             => ['Toyota', 'Honda', 'Suzuki', 'Nissan', 'Mazda', 'Mitsubishi', 'Kia', 'Hyundai', 'Perodua', 'Micro', 'Other'],
        'SUV'             => ['Toyota', 'Honda', 'Nissan', 'Mitsubishi', 'Kia', 'Hyundai', 'Mazda', 'MG', 'Land Rover', 'Other'],
        'Van'             => ['Toyota', 'Nissan', 'Suzuki', 'Mazda', 'Mitsubishi', 'DFSK', 'Other'],
        'Motorbike'       => ['Honda', 'Yamaha', 'Bajaj', 'TVS', 'Suzuki', 'Hero', 'Kawasaki', 'Other'],
        'Three-Wheeler'   => ['Bajaj', 'TVS', 'Piaggio', 'Mahindra', 'Other'],
        'Heavy-Duty'      => ['Tata', 'Ashok Leyland', 'Isuzu', 'Mitsubishi Fuso', 'Hino', 'Eicher', 'Other'],
        'Electric-Hybrid' => ['Nissan', 'Toyota', 'Honda', 'BYD', 'MG', 'Tesla', 'Hyundai', 'Other'],
    ];

    public const MODELS_BY_BRAND = [
        'Toyota'          => ['Corolla Axio', 'Premio', 'Allion', 'Prius', 'Aqua', 'Vitz', 'Yaris', 'Camry', 'CHR', 'RAV4', 'Land Cruiser Prado', 'HiAce', 'TownAce', 'Other'],
        'Honda'           => ['Civic', 'Fit', 'Grace', 'Insight', 'Vezel', 'CR-V', 'Dio', 'CB125', 'Hornet', 'Other'],
        'Suzuki'          => ['Alto', 'WagonR', 'Swift', 'Spacia', 'Every', 'Baleno', 'Gixxer', 'Access 125', 'Other'],
        'Nissan'          => ['Leaf', 'X-Trail', 'Sunny', 'Note', 'Dayz', 'Caravan', 'NV200', 'Other'],
        'Mazda'           => ['Mazda3', 'Mazda2', 'Axela', 'Demio', 'CX-5', 'Bongo', 'Other'],
        'Mitsubishi'      => ['Lancer', 'Outlander', 'Montero', 'Pajero', 'Mirage', 'Delica', 'Other'],
        'Kia'             => ['Picanto', 'Rio', 'Sorento', 'Sportage', 'Stonic', 'Other'],
        'Hyundai'         => ['Grand i10', 'Elantra', 'Tucson', 'Santa Fe', 'Ioniq', 'Kona', 'Other'],
        'Perodua'         => ['Axia', 'Bezza', 'Myvi', 'Alza', 'Other'],
        'Micro'           => ['Panda', 'Panda Cross', 'MX7', 'Emgrand', 'Other'],
        'MG'              => ['ZS EV', 'HS', 'MG4', 'Other'],
        'Land Rover'      => ['Defender', 'Discovery', 'Range Rover Evoque', 'Other'],
        'DFSK'            => ['Glory', 'K01S', 'C37', 'Other'],
        'Yamaha'          => ['FZ-S', 'R15', 'Ray ZR', 'Fascino', 'MT-15', 'Other'],
        'Bajaj'           => ['RE Compact', 'RE Optima', 'Pulsar 150', 'CT 100', 'Discover 125', 'Platina', 'Other'],
        'TVS'             => ['King Deluxe', 'Apache RTR', 'Ntorq 125', 'Scooty Pep+', 'Metro', 'Other'],
        'Hero'            => ['Splendor+', 'Hunk', 'Pleasure+', 'Dash', 'Other'],
        'Kawasaki'        => ['Ninja 250', 'KLX', 'Other'],
        'Piaggio'         => ['Ape City', 'Ape Xtra', 'Other'],
        'Mahindra'        => ['Alfa', 'Bolero', 'Other'],
        'Tata'            => ['Ace', 'LPT 1615', 'Xenon', 'Other'],
        'Ashok Leyland'   => ['Dost', 'Partner', 'Ecomet', 'Viking', 'Other'],
        'Isuzu'           => ['NKR', 'NPR', 'D-Max', 'Other'],
        'Mitsubishi Fuso' => ['Canter', 'Fighter', 'Other'],
        'Hino'            => ['Dutro', 'Ranger', 'Other'],
        'Eicher'          => ['Pro 2049', 'Pro 3015', 'Other'],
        'BYD'             => ['Atto 3', 'Dolphin', 'Seal', 'Other'],
        'Tesla'           => ['Model 3', 'Model Y', 'Other'],
        'Other'           => ['Other'],
    ];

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
            Log::error('FirebaseVehicleOwnerVehicleService: Firestore initialization failed.', [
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

    public function getReferenceData(): array
    {
        return [
            'vehicle_types'      => self::VEHICLE_TYPES,
            'brands_by_type'     => self::BRANDS_BY_TYPE,
            'models_by_brand'    => self::MODELS_BY_BRAND,
            'fuel_types'         => self::FUEL_TYPES,
            'transmission_types' => self::TRANSMISSION_TYPES,
            'year_min'           => 1950,
            'year_max'           => (int) date('Y') + 1,
            'source'             => 'backend_catalogue_pending_phase_09_master_data',
        ];
    }

    public static function isValidVehicleCombination(string $type, string $brand, string $model): bool
    {
        if (!in_array($type, self::VEHICLE_TYPES, true)) {
            return false;
        }
        $allowedBrands = self::BRANDS_BY_TYPE[$type] ?? ['Other'];
        if (!in_array($brand, $allowedBrands, true)) {
            return false;
        }
        $allowedModels = self::MODELS_BY_BRAND[$brand] ?? ['Other'];
        return in_array($model, $allowedModels, true);
    }

    private function formatSafeVehicle(array $data, string $docId): array
    {
        $image = is_array($data['image'] ?? null) ? $data['image'] : null;
        $hasImage = !empty($image['storage_path']);

        return [
            'id'                  => (string) ($data['id'] ?? $docId),
            'vehicle_type'        => (string) ($data['vehicle_type'] ?? ''),
            'brand'               => (string) ($data['brand'] ?? ''),
            'model'               => (string) ($data['model'] ?? ''),
            'year'                => isset($data['year']) ? (int) $data['year'] : null,
            'fuel_type'           => (string) ($data['fuel_type'] ?? ''),
            'transmission_type'   => (string) ($data['transmission_type'] ?? ''),
            'nickname'            => $data['nickname'] ?? null,
            'registration_number' => $data['registration_number'] ?? null,
            'mileage'             => isset($data['mileage']) ? (int) $data['mileage'] : null,
            'color'               => $data['color'] ?? null,
            'notes'               => $data['notes'] ?? null,
            'is_default'          => (bool) ($data['is_default'] ?? false),
            'has_image'           => $hasImage,
            'image_updated_at'    => $hasImage ? ($image['updated_at'] ?? $image['uploaded_at'] ?? null) : null,
            'created_at'          => $data['created_at'] ?? null,
            'updated_at'          => $data['updated_at'] ?? null,
        ];
    }

    private function queryOwnerVehicles(FirestoreClient $db, array $ownerContext): array
    {
        $uid = $ownerContext['firebase_uid'];
        $docs = $db->collection('vehicles')
            ->where('owner_uid', '=', $uid)
            ->limit(100)
            ->documents();

        $vehicles = [];
        foreach ($docs as $doc) {
            if (!$doc->exists()) {
                continue;
            }
            $data = $doc->data() ?? [];
            VehicleOwnerAuth::assertOwnership($data, $ownerContext);
            if (!empty($data['is_archived'])) {
                continue;
            }
            $vehicles[$doc->id()] = $data;
        }

        return $vehicles;
    }

    public function listVehicles(array $ownerContext): array
    {
        $db = $this->ensureDb();

        try {
            $rawMap = $this->queryOwnerVehicles($db, $ownerContext);
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to list vehicles.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load vehicles.');
        }

        $items = [];
        foreach ($rawMap as $docId => $data) {
            $items[] = $this->formatSafeVehicle($data, (string) $docId);
        }

        usort($items, static function (array $a, array $b): int {
            if ($a['is_default'] !== $b['is_default']) {
                return $b['is_default'] <=> $a['is_default'];
            }
            return strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? ''));
        });

        return $items;
    }

    public function getVehicle(array $ownerContext, string $vehicleId): array
    {
        $db = $this->ensureDb();

        try {
            $snap = $db->collection('vehicles')->document($vehicleId)->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to read vehicle.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to load vehicle details.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Vehicle not found.');
        }

        $data = $snap->data() ?? [];
        VehicleOwnerAuth::assertOwnership($data, $ownerContext);

        return $this->formatSafeVehicle($data, $snap->id());
    }

    public function createVehicle(array $ownerContext, array $data): array
    {
        $db = $this->ensureDb();
        $userRef = $db->collection('users')->document($ownerContext['user_doc_id']);
        $vehicleId = 'veh_' . (string) Str::uuid();
        $vehicleRef = $db->collection('vehicles')->document($vehicleId);
        $now = now()->toIso8601String();

        try {
            $existingMap = $this->queryOwnerVehicles($db, $ownerContext);
            $existingRefs = [];
            foreach ($existingMap as $eid => $edata) {
                $existingRefs[(string) $eid] = $db->collection('vehicles')->document((string) $eid);
            }

            $created = $db->runTransaction(function ($transaction) use (
                $userRef,
                $vehicleRef,
                $vehicleId,
                $existingRefs,
                $ownerContext,
                $data,
                $now
            ) {
                $userSnap = $transaction->snapshot($userRef);
                if (!$userSnap->exists()) {
                    throw new HttpException(404, 'Vehicle Owner profile not found.');
                }

                $hasExisting = !empty($existingRefs);
                $makeDefault = !$hasExisting || (bool) ($data['is_default'] ?? false);

                if ($makeDefault && $hasExisting) {
                    foreach ($existingRefs as $eref) {
                        $esnap = $transaction->snapshot($eref);
                        if ($esnap->exists()) {
                            $edata = $esnap->data() ?? [];
                            if (!empty($edata['is_default'])) {
                                $transaction->set($eref, [
                                    'is_default' => false,
                                    'updated_at' => $now,
                                ], ['merge' => true]);
                            }
                        }
                    }
                }

                $docPayload = [
                    'id'                  => $vehicleId,
                    'owner_uid'           => $ownerContext['firebase_uid'],
                    'owner_id'            => $ownerContext['user_doc_id'],
                    'vehicle_type'        => $data['vehicle_type'],
                    'brand'               => $data['brand'],
                    'model'               => $data['model'],
                    'year'                => (int) $data['year'],
                    'fuel_type'           => $data['fuel_type'],
                    'transmission_type'   => $data['transmission_type'],
                    'nickname'            => $data['nickname'] ?? null,
                    'registration_number' => $data['registration_number'] ?? null,
                    'mileage'             => isset($data['mileage']) ? (int) $data['mileage'] : null,
                    'color'               => $data['color'] ?? null,
                    'notes'               => $data['notes'] ?? null,
                    'is_default'          => $makeDefault,
                    'image'               => null,
                    'created_at'          => $now,
                    'updated_at'          => $now,
                ];

                $transaction->set($vehicleRef, $docPayload);

                if ($makeDefault) {
                    $transaction->set($userRef, [
                        'default_vehicle_id' => $vehicleId,
                        'updated_at'         => $now,
                    ], ['merge' => true]);
                }

                return $this->formatSafeVehicle($docPayload, $vehicleId);
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to create vehicle.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to create vehicle.');
        }

        return $created;
    }

    public function updateVehicle(array $ownerContext, string $vehicleId, array $fields): array
    {
        $db = $this->ensureDb();
        $userRef = $db->collection('users')->document($ownerContext['user_doc_id']);
        $vehicleRef = $db->collection('vehicles')->document($vehicleId);
        $now = now()->toIso8601String();

        try {
            $existingMap = $this->queryOwnerVehicles($db, $ownerContext);
            $otherRefs = [];
            foreach ($existingMap as $eid => $edata) {
                if ((string) $eid !== $vehicleId) {
                    $otherRefs[] = $db->collection('vehicles')->document((string) $eid);
                }
            }

            return $db->runTransaction(function ($transaction) use (
                $userRef,
                $vehicleRef,
                $vehicleId,
                $otherRefs,
                $ownerContext,
                $fields,
                $now
            ) {
                $snap = $transaction->snapshot($vehicleRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Vehicle not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                $combinedType = (string) ($fields['vehicle_type'] ?? $current['vehicle_type'] ?? '');
                $combinedBrand = (string) ($fields['brand'] ?? $current['brand'] ?? '');
                $combinedModel = (string) ($fields['model'] ?? $current['model'] ?? '');

                if (!self::isValidVehicleCombination($combinedType, $combinedBrand, $combinedModel)) {
                    throw new HttpException(422, 'The resulting vehicle type, brand, and model combination is invalid.');
                }

                $wantDefault = array_key_exists('is_default', $fields) ? (bool) $fields['is_default'] : null;
                if ($wantDefault === false && !empty($current['is_default']) && empty($otherRefs)) {
                    // Single remaining vehicle must stay default
                    $fields['is_default'] = true;
                }

                if (!empty($fields['is_default'])) {
                    foreach ($otherRefs as $oref) {
                        $osnap = $transaction->snapshot($oref);
                        if ($osnap->exists() && !empty(($osnap->data() ?? [])['is_default'])) {
                            $transaction->set($oref, [
                                'is_default' => false,
                                'updated_at' => $now,
                            ], ['merge' => true]);
                        }
                    }
                    $transaction->set($userRef, [
                        'default_vehicle_id' => $vehicleId,
                        'updated_at'         => $now,
                    ], ['merge' => true]);
                }

                $payload = array_merge($fields, ['updated_at' => $now]);
                $transaction->set($vehicleRef, $payload, ['merge' => true]);

                return $this->formatSafeVehicle(array_merge($current, $payload), $vehicleId);
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to update vehicle.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to update vehicle.');
        }
    }

    /**
     * VO-64: Inspect owner-scoped diagnosis, booking, and mechanic request dependencies
     * before allowing permanent vehicle removal.
     *
     * @return array{has_active: bool, has_historical: bool}
     */
    private function inspectVehicleActivityDependencies(FirestoreClient $db, array $ownerContext, string $vehicleId): array
    {
        $uid = $ownerContext['firebase_uid'];
        $hasActive = false;
        $hasHistorical = false;

        $activeBookingStatuses = ['pending', 'confirmed', 'in_progress', 'rescheduling_requested'];
        $activeRequestStatuses = ['pending', 'accepted', 'en_route', 'arrived', 'in_progress', 'submitted', 'mechanic_assigned'];

        $collections = [
            'diagnosis_logs'    => [],
            'service_bookings'  => $activeBookingStatuses,
            'mechanic_requests' => $activeRequestStatuses,
        ];

        foreach ($collections as $collectionName => $activeStatuses) {
            $docs = $db->collection($collectionName)
                ->where('owner_uid', '=', $uid)
                ->where('vehicle_id', '=', $vehicleId)
                ->limit(10)
                ->documents();

            foreach ($docs as $doc) {
                if (!$doc->exists()) {
                    continue;
                }
                $data = $doc->data() ?? [];
                VehicleOwnerAuth::assertOwnership($data, $ownerContext);
                $hasHistorical = true;
                $status = strtolower(str_replace(' ', '_', trim((string) ($data['status'] ?? ''))));
                if (!empty($activeStatuses) && in_array($status, $activeStatuses, true)) {
                    $hasActive = true;
                }
            }
        }

        return [
            'has_active'     => $hasActive,
            'has_historical' => $hasHistorical,
        ];
    }

    public function deleteVehicle(array $ownerContext, string $vehicleId): array
    {
        $db = $this->ensureDb();
        $userRef = $db->collection('users')->document($ownerContext['user_doc_id']);
        $vehicleRef = $db->collection('vehicles')->document($vehicleId);
        $now = now()->toIso8601String();

        try {
            $deps = $this->inspectVehicleActivityDependencies($db, $ownerContext, $vehicleId);
            if ($deps['has_active']) {
                throw new HttpException(409, 'Cannot remove a vehicle that has active service bookings or mechanic assistance requests.');
            }

            $shouldArchive = $deps['has_historical'];
            $existingMap = $this->queryOwnerVehicles($db, $ownerContext);
            $otherRefs = [];
            foreach ($existingMap as $eid => $edata) {
                if ((string) $eid !== $vehicleId) {
                    $otherRefs[(string) $eid] = $db->collection('vehicles')->document((string) $eid);
                }
            }

            return $db->runTransaction(function ($transaction) use (
                $userRef,
                $vehicleRef,
                $otherRefs,
                $ownerContext,
                $shouldArchive,
                $now
            ) {
                $snap = $transaction->snapshot($vehicleRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Vehicle not found.');
                }

                $current = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($current, $ownerContext);

                $image = is_array($current['image'] ?? null) ? $current['image'] : null;
                $supersededPath = (!$shouldArchive && is_string($image['storage_path'] ?? null))
                    ? $image['storage_path']
                    : null;
                $wasDefault = !empty($current['is_default']);

                $replacementDefaultId = null;
                if ($wasDefault) {
                    foreach ($otherRefs as $oid => $oref) {
                        $osnap = $transaction->snapshot($oref);
                        if ($osnap->exists()) {
                            $odata = $osnap->data() ?? [];
                            if (!empty($odata['is_archived'])) {
                                continue;
                            }
                            $replacementDefaultId = (string) $oid;
                            $transaction->set($oref, [
                                'is_default' => true,
                                'updated_at' => $now,
                            ], ['merge' => true]);
                            break;
                        }
                    }

                    $transaction->set($userRef, [
                        'default_vehicle_id' => $replacementDefaultId,
                        'updated_at'         => $now,
                    ], ['merge' => true]);
                }

                if ($shouldArchive) {
                    $transaction->set($vehicleRef, [
                        'is_archived' => true,
                        'is_default'  => false,
                        'archived_at' => $now,
                        'updated_at'  => $now,
                    ], ['merge' => true]);
                } else {
                    $transaction->delete($vehicleRef);
                }

                return [
                    'deleted'                 => !$shouldArchive,
                    'archived'                => $shouldArchive,
                    'replacement_default_id'  => $replacementDefaultId,
                    'superseded_storage_path' => $supersededPath,
                ];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to delete vehicle.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to delete vehicle.');
        }
    }

    public function setDefaultVehicle(array $ownerContext, string $vehicleId): array
    {
        return $this->updateVehicle($ownerContext, $vehicleId, ['is_default' => true]);
    }

    public function getImageMetadata(array $ownerContext, string $vehicleId): ?array
    {
        $db = $this->ensureDb();

        try {
            $snap = $db->collection('vehicles')->document($vehicleId)->snapshot();
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to read vehicle image metadata.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to access vehicle image metadata.');
        }

        if (!$snap->exists()) {
            throw new HttpException(404, 'Vehicle not found.');
        }

        $data = $snap->data() ?? [];
        VehicleOwnerAuth::assertOwnership($data, $ownerContext);
        $image = $data['image'] ?? null;

        return is_array($image) && !empty($image['storage_path']) ? $image : null;
    }

    public function updateImageMetadata(array $ownerContext, string $vehicleId, array $imageMeta): array
    {
        $db = $this->ensureDb();
        $vehicleRef = $db->collection('vehicles')->document($vehicleId);
        $now = now()->toIso8601String();

        try {
            return $db->runTransaction(function ($transaction) use ($vehicleRef, $vehicleId, $ownerContext, $imageMeta, $now) {
                $snap = $transaction->snapshot($vehicleRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Vehicle not found.');
                }

                $data = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($data, $ownerContext);

                $existingImage = is_array($data['image'] ?? null) ? $data['image'] : null;
                $supersededPath = is_string($existingImage['storage_path'] ?? null)
                    ? $existingImage['storage_path']
                    : null;

                $transaction->set($vehicleRef, [
                    'image'      => $imageMeta,
                    'updated_at' => $now,
                ], ['merge' => true]);

                $merged = array_merge($data, [
                    'image'      => $imageMeta,
                    'updated_at' => $now,
                ]);

                return [
                    'vehicle'                 => $this->formatSafeVehicle($merged, $vehicleId),
                    'superseded_storage_path' => $supersededPath,
                ];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to update vehicle image metadata.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to update vehicle image metadata.');
        }
    }

    public function clearImageMetadata(array $ownerContext, string $vehicleId): array
    {
        $db = $this->ensureDb();
        $vehicleRef = $db->collection('vehicles')->document($vehicleId);
        $now = now()->toIso8601String();

        try {
            return $db->runTransaction(function ($transaction) use ($vehicleRef, $vehicleId, $ownerContext, $now) {
                $snap = $transaction->snapshot($vehicleRef);
                if (!$snap->exists()) {
                    throw new HttpException(404, 'Vehicle not found.');
                }

                $data = $snap->data() ?? [];
                VehicleOwnerAuth::assertOwnership($data, $ownerContext);

                $existingImage = is_array($data['image'] ?? null) ? $data['image'] : null;
                $supersededPath = is_string($existingImage['storage_path'] ?? null)
                    ? $existingImage['storage_path']
                    : null;

                $transaction->set($vehicleRef, [
                    'image'      => null,
                    'updated_at' => $now,
                ], ['merge' => true]);

                $merged = array_merge($data, [
                    'image'      => null,
                    'updated_at' => $now,
                ]);

                return [
                    'vehicle'                 => $this->formatSafeVehicle($merged, $vehicleId),
                    'superseded_storage_path' => $supersededPath,
                ];
            });
        } catch (HttpException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('FirebaseVehicleOwnerVehicleService: Failed to clear vehicle image metadata.', [
                'error' => $e->getMessage(),
            ]);
            throw new HttpException(503, 'Unable to remove vehicle image metadata.');
        }
    }
}
