<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerVehicleServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerVehicleService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerVehicleTest extends TestCase
{
    private function bindAuthMock(): void
    {
        $mockAuth = $this->createMock(AdminAuthServiceInterface::class);
        $mockAuth->method('resolveSessionFromToken')
            ->willReturnCallback(function (string $token): ?array {
                return match ($token) {
                    'valid-vo-token' => [
                        'id'             => '1042',
                        'firebase_uid'   => 'uid-vo-1042',
                        'name'           => 'Kasun Perera',
                        'email'          => 'kasun@test.local',
                        'role'           => 'Vehicle Owner',
                        'status'         => 'active',
                        'approval_status'=> 'active',
                        'email_verified' => true,
                    ],
                    'unverified-vo-token' => [
                        'id'             => '1043',
                        'firebase_uid'   => 'uid-vo-1043',
                        'name'           => 'Unverified Owner',
                        'email'          => 'unverified@test.local',
                        'role'           => 'Vehicle Owner',
                        'status'         => 'active',
                        'approval_status'=> 'active',
                        'email_verified' => false,
                    ],
                    'shop-token' => [
                        'id'             => 'shop-1',
                        'firebase_uid'   => 'uid-shop-1',
                        'name'           => 'Shop Owner',
                        'email'          => 'shop@test.local',
                        'role'           => 'Shop Owner',
                        'status'         => 'approved',
                        'approval_status'=> 'approved',
                        'email_verified' => true,
                    ],
                    default => null,
                };
            });

        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
    }

    public function test_vehicle_endpoints_enforce_auth_role_and_email_verification(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/vehicles')->assertStatus(401);
        $this->withToken('shop-token')->getJson('/api/vehicle-owner/vehicles')->assertStatus(403);
        $this->withToken('unverified-vo-token')->getJson('/api/vehicle-owner/vehicles')->assertStatus(403);
    }

    public function test_vehicle_reference_data_and_crud_validation(): void
    {
        $this->bindAuthMock();

        $realRef = (new FirebaseVehicleOwnerVehicleService())->getReferenceData();
        $mockService = $this->createMock(VehicleOwnerVehicleServiceInterface::class);
        $mockService->method('getReferenceData')->willReturn($realRef);
        $mockService->method('listVehicles')->willReturn([
            [
                'id'           => 'veh_1',
                'vehicle_type' => 'Car',
                'brand'        => 'Toyota',
                'model'        => 'Corolla Axio',
                'year'         => 2018,
                'fuel_type'    => 'Hybrid (Petrol-Electric)',
                'transmission_type' => 'CVT',
                'is_default'   => true,
                'has_image'    => false,
            ],
        ]);
        $mockService->expects($this->once())
            ->method('createVehicle')
            ->willReturn([
                'id'           => 'veh_2',
                'vehicle_type' => 'SUV',
                'brand'        => 'Honda',
                'model'        => 'Vezel',
                'year'         => 2019,
                'fuel_type'    => 'Petrol',
                'transmission_type' => 'Automatic',
                'is_default'   => false,
                'has_image'    => false,
            ]);
        $mockService->expects($this->once())
            ->method('setDefaultVehicle')
            ->with($this->anything(), 'veh_2')
            ->willReturn(['id' => 'veh_2', 'is_default' => true]);
        $mockService->expects($this->once())
            ->method('deleteVehicle')
            ->with($this->anything(), 'veh_2')
            ->willReturn(['deleted' => true, 'replacement_default_id' => 'veh_1', 'superseded_storage_path' => null]);

        $this->app->instance(VehicleOwnerVehicleServiceInterface::class, $mockService);

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/vehicle-reference-data')
            ->assertStatus(200)
            ->assertJsonPath('reference_data.vehicle_types.0', 'Car');

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/vehicles')
            ->assertStatus(200)
            ->assertJsonPath('vehicles.0.id', 'veh_1');

        // Reject protected fields, invalid combination, negative mileage
        $this->withToken('valid-vo-token')
            ->postJson('/api/vehicle-owner/vehicles', [
                'vehicle_type' => 'Car',
                'brand' => 'Toyota',
                'model' => 'Corolla Axio',
                'year' => 2018,
                'fuel_type' => 'Petrol',
                'transmission_type' => 'Automatic',
                'owner_uid' => 'spoof',
            ])
            ->assertStatus(422);

        $this->withToken('valid-vo-token')
            ->postJson('/api/vehicle-owner/vehicles', [
                'vehicle_type' => 'Motorbike',
                'brand' => 'Toyota',
                'model' => 'Corolla Axio',
                'year' => 2018,
                'fuel_type' => 'Petrol',
                'transmission_type' => 'Manual',
            ])
            ->assertStatus(422);

        $this->withToken('valid-vo-token')
            ->postJson('/api/vehicle-owner/vehicles', [
                'vehicle_type' => 'Car',
                'brand' => 'Toyota',
                'model' => 'Corolla Axio',
                'year' => 2018,
                'fuel_type' => 'Petrol',
                'transmission_type' => 'Automatic',
                'mileage' => -10,
            ])
            ->assertStatus(422);

        // Valid create, set-default, delete
        $this->withToken('valid-vo-token')
            ->postJson('/api/vehicle-owner/vehicles', [
                'vehicle_type' => 'SUV',
                'brand' => 'Honda',
                'model' => 'Vezel',
                'year' => 2019,
                'fuel_type' => 'Petrol',
                'transmission_type' => 'Automatic',
            ])
            ->assertStatus(201)
            ->assertJsonPath('vehicle.id', 'veh_2');

        $this->withToken('valid-vo-token')
            ->patchJson('/api/vehicle-owner/vehicles/veh_2/default')
            ->assertStatus(200)
            ->assertJsonPath('vehicle.is_default', true);

        $this->withToken('valid-vo-token')
            ->deleteJson('/api/vehicle-owner/vehicles/veh_2')
            ->assertStatus(200)
            ->assertJsonPath('replacement_default_id', 'veh_1');
    }

    public function test_vehicle_image_upload_retrieval_replacement_failure_and_malicious_path_rejection(): void
    {
        $this->bindAuthMock();
        Storage::fake('local');

        $storedMeta = null;
        $failMode = null;

        $mockService = $this->createMock(VehicleOwnerVehicleServiceInterface::class);
        $mockService->method('getVehicle')->willReturn([
            'id' => 'veh_1',
            'vehicle_type' => 'Car',
            'brand' => 'Toyota',
            'model' => 'Corolla Axio',
            'has_image' => false,
        ]);
        $mockService->method('getImageMetadata')->willReturnCallback(function () use (&$storedMeta) {
            return $storedMeta;
        });
        $mockService->method('updateImageMetadata')->willReturnCallback(function ($owner, $id, $meta) use (&$storedMeta, &$failMode) {
            if ($failMode === '409') {
                throw new HttpException(409, 'Conflict updating vehicle image.');
            }
            $superseded = $storedMeta['storage_path'] ?? null;
            $storedMeta = $meta;
            return [
                'vehicle' => ['id' => $id, 'has_image' => true],
                'superseded_storage_path' => $superseded,
            ];
        });
        $mockService->method('clearImageMetadata')->willReturnCallback(function ($owner, $id) use (&$storedMeta) {
            $superseded = $storedMeta['storage_path'] ?? null;
            $storedMeta = null;
            return [
                'vehicle' => ['id' => $id, 'has_image' => false],
                'superseded_storage_path' => $superseded,
            ];
        });

        $this->app->instance(VehicleOwnerVehicleServiceInterface::class, $mockService);

        $pngBytes = $this->makeValidPngBytes(32, 32);
        $badFile = UploadedFile::fake()->create('bad.svg', 10, 'image/svg+xml');
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/vehicles/veh_1/image', ['image' => $badFile])
            ->assertStatus(422);

        $img1 = UploadedFile::fake()->createWithContent('car1.png', $pngBytes);
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/vehicles/veh_1/image', ['image' => $img1])
            ->assertStatus(200)
            ->assertJsonPath('vehicle.has_image', true);

        $firstPath = $storedMeta['storage_path'];
        Storage::disk('local')->assertExists($firstPath);

        $this->withToken('valid-vo-token')
            ->get('/api/vehicle-owner/vehicles/veh_1/image')
            ->assertStatus(200)
            ->assertHeader('Content-Type', 'image/png');

        // 409 cleans up new upload and keeps first image
        $failMode = '409';
        $img2 = UploadedFile::fake()->createWithContent('car2.png', $pngBytes);
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/vehicles/veh_1/image', ['image' => $img2])
            ->assertStatus(409);
        Storage::disk('local')->assertExists($firstPath);
        $this->assertCount(1, Storage::disk('local')->allFiles('vehicle-owner-vehicles/uid-vo-1042/veh_1'));

        // Malicious cross-owner metadata path is rejected and never deleted
        Storage::disk('local')->put('vehicle-owner-vehicles/other-uid/veh_9/victim.png', $pngBytes);
        $savedMeta = $storedMeta;
        $storedMeta = ['storage_path' => 'vehicle-owner-vehicles/other-uid/veh_9/victim.png', 'mime_type' => 'image/png'];
        $this->withToken('valid-vo-token')->get('/api/vehicle-owner/vehicles/veh_1/image')->assertStatus(404);
        $this->withToken('valid-vo-token')->deleteJson('/api/vehicle-owner/vehicles/veh_1/image')->assertStatus(200);
        Storage::disk('local')->assertExists('vehicle-owner-vehicles/other-uid/veh_9/victim.png');

        $storedMeta = $savedMeta;
        $this->withToken('valid-vo-token')->deleteJson('/api/vehicle-owner/vehicles/veh_1/image')->assertStatus(200);
        Storage::disk('local')->assertMissing($firstPath);
    }

    private function makeValidPngBytes(int $width, int $height): string
    {
        $chunk = static function (string $type, string $data): string {
            return pack('N', strlen($data)) . $type . $data . pack('N', crc32($type . $data));
        };
        $ihdr = pack('NNCCCCC', $width, $height, 8, 2, 0, 0, 0);
        $raw = str_repeat("\x00" . str_repeat("\x00\x00\x00", $width), $height);
        $idat = gzcompress($raw);

        return "\x89PNG\r\n\x1a\n" . $chunk('IHDR', $ihdr) . $chunk('IDAT', $idat) . $chunk('IEND', '');
    }
}
