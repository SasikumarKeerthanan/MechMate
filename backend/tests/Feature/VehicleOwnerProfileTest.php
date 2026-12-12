<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerProfileServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerProfileService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerProfileTest extends TestCase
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
                    'suspended-vo-token' => [
                        'id'             => '1044',
                        'firebase_uid'   => 'uid-vo-1044',
                        'name'           => 'Suspended Owner',
                        'email'          => 'suspended@test.local',
                        'role'           => 'Vehicle Owner',
                        'status'         => 'suspended',
                        'approval_status'=> 'suspended',
                        'email_verified' => true,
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

    public function test_profile_endpoints_enforce_auth_role_verification_and_status(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/profile')->assertStatus(401);
        $this->withToken('shop-token')->getJson('/api/vehicle-owner/profile')->assertStatus(403);
        $this->withToken('unverified-vo-token')->getJson('/api/vehicle-owner/profile')->assertStatus(403);
        $this->withToken('suspended-vo-token')->getJson('/api/vehicle-owner/profile')->assertStatus(403);
    }

    public function test_profile_get_and_patch_enforce_allowlist_validation_and_protected_fields(): void
    {
        $this->bindAuthMock();

        $mockProfile = $this->createMock(VehicleOwnerProfileServiceInterface::class);
        $mockProfile->method('getProfile')->willReturn([
            'id' => '1042',
            'firebase_uid' => 'uid-vo-1042',
            'name' => 'Kasun Perera',
            'email' => 'kasun@test.local',
            'role' => 'Vehicle Owner',
            'status' => 'active',
            'email_verified' => true,
            'phone' => '0771234567',
            'city' => 'Colombo',
            'district' => 'Colombo',
            'address' => null,
            'postal_code' => '10100',
            'has_avatar' => false,
            'avatar_updated_at' => null,
        ]);
        $mockProfile->expects($this->once())
            ->method('updateProfile')
            ->with(
                $this->callback(fn (array $owner) => $owner['firebase_uid'] === 'uid-vo-1042'),
                ['name' => 'Kasun P.', 'phone' => '+94771234567', 'postal_code' => '00100']
            )
            ->willReturn([
                'id' => '1042',
                'firebase_uid' => 'uid-vo-1042',
                'name' => 'Kasun P.',
                'email' => 'kasun@test.local',
                'role' => 'Vehicle Owner',
                'status' => 'active',
                'email_verified' => true,
                'phone' => '+94771234567',
                'city' => 'Colombo',
                'district' => 'Colombo',
                'address' => null,
                'postal_code' => '00100',
                'has_avatar' => false,
                'avatar_updated_at' => null,
            ]);

        $this->app->instance(VehicleOwnerProfileServiceInterface::class, $mockProfile);

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/profile')
            ->assertStatus(200)
            ->assertJsonPath('profile.id', '1042')
            ->assertJsonMissingPath('profile.password');

        // Reject protected field updates
        $this->withToken('valid-vo-token')
            ->patchJson('/api/vehicle-owner/profile', ['name' => 'Kasun', 'role' => 'Administrator'])
            ->assertStatus(422);

        // Reject invalid phone and postal code
        $this->withToken('valid-vo-token')
            ->patchJson('/api/vehicle-owner/profile', ['phone' => '0012345678', 'postal_code' => '123'])
            ->assertStatus(422);

        // Valid partial update (preserves leading zero in postal code)
        $this->withToken('valid-vo-token')
            ->patchJson('/api/vehicle-owner/profile', [
                'name' => '  Kasun P.  ',
                'phone' => '+94 77 123 4567',
                'postal_code' => '00100',
            ])
            ->assertStatus(200)
            ->assertJsonPath('profile.postal_code', '00100')
            ->assertJsonPath('profile.phone', '+94771234567');
    }

    public function test_avatar_upload_retrieval_replacement_failure_rollback_and_removal(): void
    {
        $this->bindAuthMock();
        Storage::fake('local');

        $storedMeta = null;
        $failMode = null; // null | '409' | '503'

        $mockProfile = $this->createMock(VehicleOwnerProfileServiceInterface::class);
        $mockProfile->method('getAvatarMetadata')->willReturnCallback(function () use (&$storedMeta) {
            return $storedMeta;
        });
        $mockProfile->method('updateAvatarMetadata')->willReturnCallback(function ($owner, $meta) use (&$storedMeta, &$failMode) {
            if ($failMode === '409') {
                throw new HttpException(409, 'Conflict updating avatar.');
            }
            if ($failMode === '503') {
                throw new HttpException(503, 'Connection timeout.');
            }
            $superseded = $storedMeta['storage_path'] ?? null;
            $storedMeta = $meta;
            return [
                'profile' => [
                    'id' => $owner['user_doc_id'],
                    'has_avatar' => true,
                    'avatar_updated_at' => $meta['updated_at'],
                ],
                'superseded_storage_path' => $superseded,
            ];
        });
        $mockProfile->method('clearAvatarMetadata')->willReturnCallback(function ($owner) use (&$storedMeta) {
            $superseded = $storedMeta['storage_path'] ?? null;
            $storedMeta = null;
            return [
                'profile' => [
                    'id' => $owner['user_doc_id'],
                    'has_avatar' => false,
                    'avatar_updated_at' => null,
                ],
                'superseded_storage_path' => $superseded,
            ];
        });

        $this->app->instance(VehicleOwnerProfileServiceInterface::class, $mockProfile);

        // Reject unsupported file and invalid image content disguised as PNG
        $badFile = UploadedFile::fake()->create('script.svg', 10, 'image/svg+xml');
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/profile/avatar', ['avatar' => $badFile])
            ->assertStatus(422);

        $fakePng = UploadedFile::fake()->createWithContent('fake.png', 'not-really-a-png');
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/profile/avatar', ['avatar' => $fakePng])
            ->assertStatus(422);

        // Valid upload (pure-PHP 32x32 PNG without requiring GD extension)
        $pngBytes = $this->makeValidPngBytes(32, 32);
        $img1 = UploadedFile::fake()->createWithContent('avatar1.png', $pngBytes);
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/profile/avatar', ['avatar' => $img1])
            ->assertStatus(200)
            ->assertJsonPath('profile.has_avatar', true)
            ->assertJsonMissingPath('profile.avatar.storage_path');

        $firstPath = $storedMeta['storage_path'];
        Storage::disk('local')->assertExists($firstPath);

        // Authorised retrieval
        $this->withToken('valid-vo-token')
            ->get('/api/vehicle-owner/profile/avatar')
            ->assertStatus(200)
            ->assertHeader('Content-Type', 'image/png');

        // Definitive metadata rejection (409) cleans up new file and preserves committed avatar
        $failMode = '409';
        $img2 = UploadedFile::fake()->createWithContent('avatar2.png', $pngBytes);
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/profile/avatar', ['avatar' => $img2])
            ->assertStatus(409);

        Storage::disk('local')->assertExists($firstPath);
        $this->assertCount(1, Storage::disk('local')->allFiles('vehicle-owner-avatars/uid-vo-1042'));

        // Ambiguous 503 connection failure preserves new file rather than risking orphan metadata
        $failMode = '503';
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/profile/avatar', ['avatar' => $img2])
            ->assertStatus(503);
        $this->assertCount(2, Storage::disk('local')->allFiles('vehicle-owner-avatars/uid-vo-1042'));

        // Successful replacement deletes old file
        $failMode = null;
        $img3 = UploadedFile::fake()->createWithContent('avatar3.png', $pngBytes);
        $this->withToken('valid-vo-token')
            ->post('/api/vehicle-owner/profile/avatar', ['avatar' => $img3])
            ->assertStatus(200);
        $secondPath = $storedMeta['storage_path'];
        Storage::disk('local')->assertMissing($firstPath);
        Storage::disk('local')->assertExists($secondPath);

        // Corrupted/malicious metadata path pointing outside owner directory is rejected and never deleted
        Storage::disk('local')->put('vehicle-owner-avatars/other-uid/victim.png', $pngBytes);
        $savedSecondMeta = $storedMeta;
        $storedMeta = ['storage_path' => 'vehicle-owner-avatars/other-uid/victim.png', 'mime_type' => 'image/png'];
        $this->withToken('valid-vo-token')->get('/api/vehicle-owner/profile/avatar')->assertStatus(404);
        $this->withToken('valid-vo-token')->deleteJson('/api/vehicle-owner/profile/avatar')->assertStatus(200);
        Storage::disk('local')->assertExists('vehicle-owner-avatars/other-uid/victim.png');

        // Restore and remove owner's genuine second avatar
        $storedMeta = $savedSecondMeta;
        $this->withToken('valid-vo-token')
            ->deleteJson('/api/vehicle-owner/profile/avatar')
            ->assertStatus(200)
            ->assertJsonPath('profile.has_avatar', false);
        Storage::disk('local')->assertMissing($secondPath);

        // Missing avatar returns 404
        $this->withToken('valid-vo-token')
            ->get('/api/vehicle-owner/profile/avatar')
            ->assertStatus(404);
    }

    public function test_preferences_get_update_and_validation(): void
    {
        $this->bindAuthMock();

        $savedPrefs = FirebaseVehicleOwnerProfileService::DEFAULT_PREFERENCES;

        $mockProfile = $this->createMock(VehicleOwnerProfileServiceInterface::class);
        $mockProfile->method('getPreferences')->willReturnCallback(function () use (&$savedPrefs) {
            return ['preferences' => $savedPrefs, 'is_default' => true];
        });
        $mockProfile->method('updatePreferences')->willReturnCallback(function ($owner, $updates) use (&$savedPrefs) {
            $savedPrefs = array_merge($savedPrefs, $updates);
            return ['preferences' => $savedPrefs, 'is_default' => false];
        });

        $this->app->instance(VehicleOwnerProfileServiceInterface::class, $mockProfile);

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/preferences')
            ->assertStatus(200)
            ->assertJsonPath('preferences.booking_updates', true)
            ->assertJsonPath('preferences.email_updates', false);

        // Reject unknown preference key
        $this->withToken('valid-vo-token')
            ->patchJson('/api/vehicle-owner/preferences', ['role' => 'Administrator'])
            ->assertStatus(422);

        // Reject non-boolean value
        $this->withToken('valid-vo-token')
            ->patchJson('/api/vehicle-owner/preferences', ['email_updates' => 'yes'])
            ->assertStatus(422);

        // Valid partial update
        $this->withToken('valid-vo-token')
            ->patchJson('/api/vehicle-owner/preferences', ['email_updates' => true])
            ->assertStatus(200)
            ->assertJsonPath('preferences.email_updates', true)
            ->assertJsonPath('preferences.booking_updates', true);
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
