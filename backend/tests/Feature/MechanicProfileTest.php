<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\MechanicProfileServiceInterface;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class MechanicProfileTest extends TestCase
{
    private function bindSession(array $sessionUser): void
    {
        $mock = $this->createMock(AdminAuthServiceInterface::class);
        $mock->method('resolveSessionFromToken')->willReturn($sessionUser);
        $this->app->instance(AdminAuthServiceInterface::class, $mock);
    }

    private function mechanicUser(array $overrides = []): array
    {
        return array_merge([
            'id'              => 'uid-mech-1',
            'provider_id'     => 'prov-mech-1',
            'firebase_uid'    => 'uid-mech-1',
            'email'           => 'mechanic@example.com',
            'name'            => 'Roshan Perera',
            'role'            => 'Mechanic',
            'provider_type'   => 'mechanic',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ], $overrides);
    }

    public function test_mechanic_profile_endpoints_enforce_auth_role_verification_and_approval(): void
    {
        $this->getJson('/api/mechanic/profile')->assertStatus(401);

        // Wrong role (Vehicle Owner / Administrator / Shop Owner) denied 403
        foreach (['Vehicle Owner', 'Shop Owner', 'Service Centre Owner', 'Administrator'] as $role) {
            $this->bindSession($this->mechanicUser(['role' => $role]));
            $this->withToken('valid-token')->getJson('/api/mechanic/profile')->assertStatus(403);
        }

        // Unverified Mechanic denied 403
        $this->bindSession($this->mechanicUser(['email_verified' => false]));
        $this->withToken('valid-token')->getJson('/api/mechanic/profile')->assertStatus(403);

        // Pending / suspended / MC-27 conflicting approved+pending denied 403
        foreach (['pending', 'rejected', 'suspended'] as $bad) {
            $this->bindSession($this->mechanicUser(['status' => $bad]));
            $this->withToken('valid-token')->getJson('/api/mechanic/profile')->assertStatus(403);

            $this->bindSession($this->mechanicUser(['approval_status' => $bad]));
            $this->withToken('valid-token')->getJson('/api/mechanic/profile/professional')->assertStatus(403);
        }
    }

    public function test_personal_profile_get_and_patch_validation_and_protected_fields(): void
    {
        $this->bindSession($this->mechanicUser());

        $serviceMock = $this->createMock(MechanicProfileServiceInterface::class);
        $serviceMock->method('getProfile')->willReturn([
            'provider_id'       => 'prov-mech-1',
            'firebase_uid'      => 'uid-mech-1',
            'full_name'         => 'Roshan Perera',
            'email'             => 'mechanic@example.com',
            'phone'             => '0771234567',
            'district'          => 'Colombo',
            'city'              => 'Nugegoda',
            'postal_code'       => '10250',
            'role'              => 'Mechanic',
            'provider_type'     => 'mechanic',
            'status'            => 'approved',
            'approval_status'   => 'approved',
            'email_verified'    => true,
            'has_avatar'        => false,
            'avatar_url'        => null,
            'avatar_updated_at' => null,
        ]);
        $serviceMock->expects($this->once())
            ->method('updateProfile')
            ->with(
                $this->callback(fn ($ctx) => $ctx['provider_id'] === 'prov-mech-1'),
                $this->callback(fn ($fields) => ($fields['full_name'] ?? null) === 'Roshan Silva'
                    && ($fields['phone'] ?? null) === '+94771234567'
                    && ($fields['postal_code'] ?? null) === '00500')
            )
            ->willReturn([
                'provider_id' => 'prov-mech-1',
                'full_name'   => 'Roshan Silva',
                'phone'       => '+94771234567',
                'postal_code' => '00500',
            ]);
        $this->app->instance(MechanicProfileServiceInterface::class, $serviceMock);

        $this->withToken('valid-token')
            ->getJson('/api/mechanic/profile')
            ->assertStatus(200)
            ->assertJsonPath('profile.provider_id', 'prov-mech-1')
            ->assertJsonMissingPath('profile.verification_documents');

        // Reject protected & unknown fields with 422
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile', ['approval_status' => 'pending'])
            ->assertStatus(422);

        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile', ['skills' => ['Brakes']])
            ->assertStatus(422);

        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile', ['unknown_field' => 'abc'])
            ->assertStatus(422);

        // Reject invalid Sri Lankan phone, district, postal code
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile', ['phone' => '12345', 'district' => 'Atlantis', 'postal_code' => '12'])
            ->assertStatus(422);

        // Valid partial update
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile', [
                'full_name'   => '  Roshan Silva ',
                'phone'       => '+94 771234567',
                'postal_code' => '00500',
            ])
            ->assertStatus(200)
            ->assertJsonPath('profile.full_name', 'Roshan Silva');
    }

    public function test_professional_details_get_and_patch_validation(): void
    {
        $this->bindSession($this->mechanicUser());

        $serviceMock = $this->createMock(MechanicProfileServiceInterface::class);
        $serviceMock->method('getProfessionalDetails')->willReturn([
            'professional_title' => 'Senior Roadside Mechanic',
            'experience_years'   => 8,
            'bio'                => 'Battery and electrical specialist.',
            'qualifications'     => 'NVQ Level 4',
            'is_self_declared'   => true,
        ]);
        $serviceMock->expects($this->once())
            ->method('updateProfessionalDetails')
            ->with(
                $this->anything(),
                $this->callback(fn ($fields) => ($fields['experience_years'] ?? null) === 9)
            )
            ->willReturn([
                'professional_title' => 'Senior Roadside Mechanic',
                'experience_years'   => 9,
                'is_self_declared'   => true,
            ]);
        $this->app->instance(MechanicProfileServiceInterface::class, $serviceMock);

        $this->withToken('valid-token')
            ->getJson('/api/mechanic/profile/professional')
            ->assertStatus(200)
            ->assertJsonPath('professional.is_self_declared', true);

        // Reject non-integer experience_years & protected approval_status
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile/professional', ['experience_years' => '4.5'])
            ->assertStatus(422);

        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile/professional', ['approval_status' => 'approved'])
            ->assertStatus(422);

        // Valid update
        $this->withToken('valid-token')
            ->patchJson('/api/mechanic/profile/professional', ['experience_years' => 9])
            ->assertStatus(200)
            ->assertJsonPath('professional.experience_years', 9);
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

    public function test_avatar_upload_retrieval_replacement_failure_and_removal(): void
    {
        Storage::fake('local');
        $this->bindSession($this->mechanicUser());

        $pngBytes = $this->makeValidPngBytes(32, 32);
        $uploadedFile = UploadedFile::fake()->createWithContent('avatar.png', $pngBytes);
        $storedPath = null;

        $serviceMock = $this->createMock(MechanicProfileServiceInterface::class);
        $serviceMock->expects($this->exactly(2))
            ->method('updateAvatarMetadata')
            ->willReturnCallback(function ($ctx, $meta) use (&$storedPath) {
                if ($storedPath === null) {
                    $storedPath = $meta['storage_path'];
                    return [
                        'profile' => ['provider_id' => $ctx['provider_id'], 'has_avatar' => true],
                        'superseded_storage_path' => null,
                    ];
                }
                // Simulate Firestore validation failure on second upload -> should keep old file
                throw new HttpException(422, 'Simulated metadata failure');
            });

        $serviceMock->method('getAvatarMetadata')->willReturnCallback(function () use (&$storedPath) {
            return $storedPath ? ['storage_path' => $storedPath, 'mime_type' => 'image/png'] : null;
        });

        $serviceMock->expects($this->once())
            ->method('clearAvatarMetadata')
            ->willReturnCallback(function ($ctx) use (&$storedPath) {
                $old = $storedPath;
                $storedPath = null;
                return [
                    'profile' => ['provider_id' => $ctx['provider_id'], 'has_avatar' => false],
                    'superseded_storage_path' => $old,
                ];
            });

        $this->app->instance(MechanicProfileServiceInterface::class, $serviceMock);

        // Reject invalid non-image file
        $this->withToken('valid-token')
            ->post('/api/mechanic/profile/avatar', [
                'avatar' => UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf'),
            ], ['Accept' => 'application/json'])
            ->assertStatus(422);

        // Upload valid PNG
        $this->withToken('valid-token')
            ->post('/api/mechanic/profile/avatar', ['avatar' => $uploadedFile], ['Accept' => 'application/json'])
            ->assertStatus(200)
            ->assertJsonPath('profile.has_avatar', true);

        $this->assertNotNull($storedPath);
        Storage::disk('local')->assertExists($storedPath);

        // Retrieve avatar
        $this->withToken('valid-token')
            ->get('/api/mechanic/profile/avatar')
            ->assertStatus(200)
            ->assertHeader('Content-Type', 'image/png');

        // Failed replacement preserves original avatar and cleans up failed upload
        $this->withToken('valid-token')
            ->post('/api/mechanic/profile/avatar', [
                'avatar' => UploadedFile::fake()->createWithContent('new.png', $pngBytes),
            ], ['Accept' => 'application/json'])
            ->assertStatus(422);

        Storage::disk('local')->assertExists($storedPath);

        // Delete avatar removes file
        $oldPath = $storedPath;
        $this->withToken('valid-token')
            ->deleteJson('/api/mechanic/profile/avatar')
            ->assertStatus(200)
            ->assertJsonPath('profile.has_avatar', false);

        Storage::disk('local')->assertMissing($oldPath);
    }

    public function test_avatar_upload_preserves_files_on_ambiguous_503_commit_outcome(): void
    {
        Storage::fake('local');
        $this->bindSession($this->mechanicUser());
        $pngBytes = $this->makeValidPngBytes(32, 32);

        $serviceMock = $this->createMock(MechanicProfileServiceInterface::class);
        $serviceMock->expects($this->once())
            ->method('updateAvatarMetadata')
            ->willThrowException(new HttpException(503, 'Ambiguous commit outcome'));
        $this->app->instance(MechanicProfileServiceInterface::class, $serviceMock);

        $this->withToken('valid-token')
            ->post('/api/mechanic/profile/avatar', [
                'avatar' => UploadedFile::fake()->createWithContent('ambiguous.png', $pngBytes),
            ], ['Accept' => 'application/json'])
            ->assertStatus(503);

        // Newly uploaded file is preserved when commit outcome is ambiguous (>= 500)
        $files = Storage::disk('local')->allFiles('mechanic-avatars/uid-mech-1');
        $this->assertCount(1, $files);
    }
}
