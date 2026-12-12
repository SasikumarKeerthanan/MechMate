<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerSparePartServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerSparePartService;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerSparePartTest extends TestCase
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

    public function test_spare_part_endpoints_enforce_auth_role_and_email_verification(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/spare-parts')->assertStatus(401);
        $this->withToken('shop-token')->getJson('/api/vehicle-owner/spare-parts')->assertStatus(403);
        $this->withToken('unverified-vo-token')->getJson('/api/vehicle-owner/spare-parts')->assertStatus(403);
    }

    public function test_search_validation_pagination_details_and_public_shop_allowlist(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerSparePartServiceInterface::class);
        $mockService->method('getCategories')->willReturn([
            ['id' => 'cat-1', 'name' => 'Brakes & Hydraulics', 'description' => 'Brake parts'],
        ]);
        $mockService->method('getFilterOptions')->willReturn([
            'categories' => [['id' => 'cat-1', 'name' => 'Brakes & Hydraulics']],
            'stock_statuses' => ['in_stock', 'low_stock', 'out_of_stock'],
        ]);
        $mockService->method('searchSpareParts')->willReturn([
            'items' => [
                [
                    'id' => 'part-1',
                    'shop_id' => 'shop-1',
                    'shop_name' => 'SpeedServe Auto Parts',
                    'name' => 'Front Brake Pad Set',
                    'part_number' => 'DEN-BP-104',
                    'price' => 12500.0,
                    'availability' => 'in_stock',
                ],
            ],
            'has_more' => false,
            'next_cursor' => null,
            'search_coverage_note' => 'Bounded Firestore retrieval.',
        ]);
        $mockService->method('getSparePart')->willReturnCallback(function ($owner, $id) {
            if ($id === 'ineligible-part') {
                throw new HttpException(404, 'Spare part is currently unavailable.');
            }
            return [
                'id' => $id,
                'name' => 'Front Brake Pad Set',
                'shop_id' => 'shop-1',
            ];
        });
        $mockService->method('getPublicShop')->willReturn([
            'id' => 'shop-1',
            'business_name' => 'SpeedServe Auto Parts',
            'city' => 'Colombo',
            'verified_provider' => true,
        ]);

        $this->app->instance(VehicleOwnerSparePartServiceInterface::class, $mockService);

        $this->withToken('valid-vo-token')->getJson('/api/vehicle-owner/part-categories')->assertStatus(200);
        $this->withToken('valid-vo-token')->getJson('/api/vehicle-owner/spare-parts/filters')->assertStatus(200);

        // Invalid price range and invalid manual vehicle combination
        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/spare-parts?min_price=5000&max_price=1000')
            ->assertStatus(422);

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/spare-parts?vehicle_type=Motorbike&vehicle_brand=Toyota&vehicle_model=Corolla%20Axio')
            ->assertStatus(422);

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/spare-parts?q=brake')
            ->assertStatus(200)
            ->assertJsonPath('items.0.id', 'part-1');

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/spare-parts/ineligible-part')
            ->assertStatus(404);

        $this->withToken('valid-vo-token')
            ->getJson('/api/vehicle-owner/spare-part-shops/shop-1')
            ->assertStatus(200)
            ->assertJsonPath('shop.verified_provider', true)
            ->assertJsonMissingPath('shop.license_number')
            ->assertJsonMissingPath('shop.tax_id');
    }

    public function test_compare_validation_equivalence_and_compatibility_evaluator(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerSparePartServiceInterface::class);
        $mockService->method('compareSpareParts')->willReturn([
            'items' => [
                ['id' => 'p1', 'price' => 12000],
                ['id' => 'p2', 'price' => 11500],
            ],
            'comparison' => [
                'equivalent' => true,
                'lowest_price' => 11500,
                'lowest_price_part_ids' => ['p2'],
                'reason' => 'Equivalent part number and manufacturer.',
            ],
        ]);
        $this->app->instance(VehicleOwnerSparePartServiceInterface::class, $mockService);

        // Reject duplicates and fewer than 2 items
        $this->withToken('valid-vo-token')
            ->postJson('/api/vehicle-owner/spare-parts/compare', ['part_ids' => ['p1']])
            ->assertStatus(422);

        $this->withToken('valid-vo-token')
            ->postJson('/api/vehicle-owner/spare-parts/compare', ['part_ids' => ['p1', 'p1']])
            ->assertStatus(422);

        $this->withToken('valid-vo-token')
            ->postJson('/api/vehicle-owner/spare-parts/compare', ['part_ids' => ['p1', 'p2']])
            ->assertStatus(200)
            ->assertJsonPath('comparison.lowest_price_part_ids.0', 'p2');

        // Direct pure-logic compatibility & equivalence checks
        $vehicle = ['vehicle_type' => 'Car', 'brand' => 'Toyota', 'model' => 'Corolla Axio'];
        $this->assertSame('universal', FirebaseVehicleOwnerSparePartService::evaluateCompatibility(['universal_fit' => true], $vehicle)['status']);
        $this->assertSame('compatible', FirebaseVehicleOwnerSparePartService::evaluateCompatibility([
            'compatible_vehicle_types' => ['Car'],
            'compatible_makes' => ['Toyota'],
            'compatible_models' => ['Corolla Axio'],
        ], $vehicle)['status']);
        $this->assertSame('incompatible', FirebaseVehicleOwnerSparePartService::evaluateCompatibility([
            'compatible_makes' => ['Honda'],
        ], $vehicle)['status']);
        $this->assertSame('unconfirmed', FirebaseVehicleOwnerSparePartService::evaluateCompatibility([], $vehicle)['status']);

        $outOfStockLowest = FirebaseVehicleOwnerSparePartService::evaluateComparisonEquivalence([
            ['id' => 'a', 'category' => 'Brakes', 'condition' => 'New', 'unit_of_sale' => 'Each', 'currency' => 'LKR', 'part_number' => 'DEN-1', 'brand' => 'Denso', 'price' => 9000, 'availability' => 'out_of_stock'],
            ['id' => 'b', 'category' => 'Brakes', 'condition' => 'New', 'unit_of_sale' => 'Each', 'currency' => 'LKR', 'part_number' => 'DEN-1', 'brand' => 'Denso', 'price' => 11000, 'availability' => 'in_stock'],
        ]);
        $this->assertTrue($outOfStockLowest['equivalent']);
        $this->assertSame(['b'], $outOfStockLowest['lowest_price_part_ids']);

        $conflictingBrand = FirebaseVehicleOwnerSparePartService::evaluateComparisonEquivalence([
            ['id' => 'a', 'category' => 'Brakes', 'condition' => 'New', 'unit_of_sale' => 'Each', 'currency' => 'LKR', 'part_number' => 'BP-1', 'brand' => 'Denso', 'price' => 9000, 'availability' => 'in_stock'],
            ['id' => 'b', 'category' => 'Brakes', 'condition' => 'New', 'unit_of_sale' => 'Each', 'currency' => 'LKR', 'part_number' => 'BP-1', 'brand' => 'Bosch', 'price' => 11000, 'availability' => 'in_stock'],
        ]);
        $this->assertFalse($conflictingBrand['equivalent']);
        $this->assertNull($conflictingBrand['lowest_price']);
    }
}
