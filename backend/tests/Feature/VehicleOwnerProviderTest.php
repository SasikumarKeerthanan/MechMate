<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerProviderServiceInterface;
use App\Support\ProviderEligibility;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerProviderTest extends TestCase
{
    private function bindAuthMock(): void
    {
        $mockAuth = $this->createMock(AdminAuthServiceInterface::class);
        $mockAuth->method('resolveSessionFromToken')
            ->willReturnCallback(function (string $token): ?array {
                return match ($token) {
                    'valid-vo-token' => [
                        'id'              => '1042',
                        'firebase_uid'    => 'uid-vo-1042',
                        'name'            => 'Kasun Perera',
                        'email'           => 'kasun@test.local',
                        'role'            => 'Vehicle Owner',
                        'status'          => 'active',
                        'approval_status' => 'active',
                        'email_verified'  => true,
                    ],
                    'unverified-vo-token' => [
                        'id'              => '1043',
                        'firebase_uid'    => 'uid-vo-1043',
                        'name'            => 'Unverified Owner',
                        'email'           => 'unverified@test.local',
                        'role'            => 'Vehicle Owner',
                        'status'          => 'active',
                        'approval_status' => 'active',
                        'email_verified'  => false,
                    ],
                    'garage-token' => [
                        'id'              => 'garage-1',
                        'firebase_uid'    => 'uid-garage-1',
                        'name'            => 'Garage Owner',
                        'email'           => 'garage@test.local',
                        'role'            => 'Service Centre Owner',
                        'status'          => 'approved',
                        'approval_status' => 'approved',
                        'email_verified'  => true,
                    ],
                    default => null,
                };
            });

        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
    }

    public function test_provider_endpoints_enforce_auth_role_and_email_verification(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/service-categories')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/providers/filters')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/providers')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/providers/g-1')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/providers/g-1/services')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/providers/g-1/supported-vehicles')->assertStatus(401);
        $this->getJson('/api/vehicle-owner/providers/g-1/reviews')->assertStatus(401);

        $this->withHeaders(['Authorization' => 'Bearer unverified-vo-token'])
            ->getJson('/api/vehicle-owner/providers')
            ->assertStatus(403);

        $this->withHeaders(['Authorization' => 'Bearer garage-token'])
            ->getJson('/api/vehicle-owner/providers')
            ->assertStatus(403);
    }

    public function test_provider_eligibility_enforces_status_approval_email_verification_and_type(): void
    {
        $this->assertTrue(ProviderEligibility::isEligible([
            'status'          => 'approved',
            'approval_status' => 'approved',
            'email_verified'  => true,
            'type'            => 'garage',
        ]));

        $this->assertTrue(ProviderEligibility::isEligible([
            'status'          => 'active',
            'approval_status' => 'approved',
            'email_verified'  => true,
            'type'            => 'mechanic',
        ]));

        $this->assertFalse(ProviderEligibility::isEligible([
            'status'          => 'pending',
            'approval_status' => 'pending',
            'email_verified'  => true,
            'type'            => 'garage',
        ]));

        $this->assertFalse(ProviderEligibility::isEligible([
            'status'          => 'rejected',
            'approval_status' => 'rejected',
            'email_verified'  => true,
            'type'            => 'garage',
        ]));

        $this->assertFalse(ProviderEligibility::isEligible([
            'status'          => 'suspended',
            'approval_status' => 'approved',
            'email_verified'  => true,
            'type'            => 'mechanic',
        ]));

        $this->assertFalse(ProviderEligibility::isEligible([
            'status'          => 'approved',
            'approval_status' => 'approved',
            'email_verified'  => false,
            'type'            => 'shop',
        ]));

        $this->assertFalse(ProviderEligibility::isEligible([
            'status'          => 'approved',
            'approval_status' => 'approved',
            'email_verified'  => true,
            'type'            => 'unknown_role',
        ]));

        $this->assertSame('garage', ProviderEligibility::normalizeType('service_centre'));
        $this->assertSame('shop', ProviderEligibility::normalizeType('spare_part_shop'));
        $this->assertSame('mechanic', ProviderEligibility::normalizeType('Mechanic'));
        $this->assertSame('https://example.com/logo.png', ProviderEligibility::sanitizePublicUrl('https://example.com/logo.png'));
        $this->assertNull(ProviderEligibility::sanitizePublicUrl('javascript:alert(1)'));
        $this->assertNull(ProviderEligibility::sanitizePublicUrl('/local/private/path.png'));
    }

    public function test_provider_list_and_filter_validation(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerProviderServiceInterface::class);
        $mockService->expects($this->never())->method('listProviders');
        $this->app->instance(VehicleOwnerProviderServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers?type=invalid_type')
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers?min_rating=6')
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers?limit=100')
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers?sort=bad_sort')
            ->assertStatus(422);
    }

    public function test_provider_discovery_routes_return_expected_payloads_and_empty_mechanics_honestly(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerProviderServiceInterface::class);
        $mockService->method('getServiceCategories')->willReturn([
            ['id' => 'cat-1', 'name' => 'Engine & Tune-Up', 'description' => 'Engine diagnostics and servicing'],
        ]);
        $mockService->method('getFilterOptions')->willReturn([
            'provider_types'       => ['all', 'garage', 'mechanic', 'shop'],
            'service_categories'   => [['id' => 'cat-1', 'name' => 'Engine & Tune-Up', 'description' => 'Engine diagnostics and servicing']],
            'availability_options' => ['all', 'available', 'booking_only', 'busy'],
            'sort_options'         => ['name_asc', 'rating_desc', 'review_count_desc', 'experience_desc', 'updated_desc'],
        ]);
        $mockService->method('listProviders')
            ->willReturnCallback(function (array $owner, array $filters): array {
                if (($filters['type'] ?? 'all') === 'mechanic') {
                    return [
                        'items'                => [],
                        'next_cursor'          => null,
                        'total_matching'       => 0,
                        'search_coverage_note' => 'No approved and verified mechanics matched.',
                    ];
                }

                return [
                    'items' => [[
                        'id'                      => 'garage-10',
                        'provider_type'           => 'garage',
                        'business_name'           => 'Lanka Auto Care',
                        'city'                    => 'Colombo',
                        'district'                => 'Colombo',
                        'supported_vehicle_types' => ['Car', 'SUV'],
                        'average_rating'          => null,
                        'review_count'            => 0,
                        'verified_provider'       => true,
                    ]],
                    'next_cursor'          => null,
                    'total_matching'       => 1,
                    'search_coverage_note' => null,
                ];
            });
        $mockService->method('getProvider')->with($this->anything(), 'garage-10', $this->anything())->willReturn([
            'id'                      => 'garage-10',
            'provider_type'           => 'garage',
            'business_name'           => 'Lanka Auto Care',
            'supported_vehicle_types' => ['Car', 'SUV'],
            'services'                => [
                ['id' => 'srv-1', 'name' => 'Full Service', 'category' => 'Engine & Tune-Up', 'estimated_price' => 12500],
            ],
            'reviews'                 => [
                ['id' => 'rev-1', 'user' => 'Nimal', 'rating' => 5, 'comment' => 'Great service', 'provider_reply' => 'Thank you'],
            ],
            'average_rating'          => 5.0,
            'review_count'            => 1,
        ]);
        $mockService->method('getProviderServices')->with('garage-10')->willReturn([
            ['id' => 'srv-1', 'name' => 'Full Service', 'category' => 'Engine & Tune-Up', 'estimated_price' => 12500],
        ]);
        $mockService->method('getProviderSupportedVehicles')->with('garage-10')->willReturn(['Car', 'SUV']);
        $mockService->method('getProviderReviews')->with('garage-10')->willReturn([
            'reviews'        => [['id' => 'rev-1', 'user' => 'Nimal', 'rating' => 5, 'comment' => 'Great service']],
            'average_rating' => 5.0,
            'review_count'   => 1,
        ]);

        $this->app->instance(VehicleOwnerProviderServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/service-categories')
            ->assertStatus(200)
            ->assertJsonPath('categories.0.name', 'Engine & Tune-Up');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers/filters')
            ->assertStatus(200)
            ->assertJsonPath('filters.provider_types.1', 'garage');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers?type=garage&limit=20')
            ->assertStatus(200)
            ->assertJsonPath('items.0.business_name', 'Lanka Auto Care')
            ->assertJsonPath('items.0.average_rating', null)
            ->assertJsonPath('items.0.review_count', 0);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers?type=mechanic')
            ->assertStatus(200)
            ->assertJsonCount(0, 'items');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers/garage-10')
            ->assertStatus(200)
            ->assertJsonPath('provider.services.0.name', 'Full Service')
            ->assertJsonPath('provider.reviews.0.rating', 5);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers/garage-10/services')
            ->assertStatus(200)
            ->assertJsonPath('services.0.id', 'srv-1');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers/garage-10/supported-vehicles')
            ->assertStatus(200)
            ->assertJsonPath('supported_vehicle_types.0', 'Car');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers/garage-10/reviews')
            ->assertStatus(200)
            ->assertJsonPath('review_count', 1);
    }

    public function test_ineligible_or_missing_provider_returns_404(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerProviderServiceInterface::class);
        $mockService->method('getProvider')
            ->willThrowException(new HttpException(404, 'Provider not found or currently unavailable.'));
        $this->app->instance(VehicleOwnerProviderServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/providers/unapproved-provider')
            ->assertStatus(404);
    }
}
