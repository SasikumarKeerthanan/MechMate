<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\CategoryServiceInterface;
use App\Services\Contracts\MonitoringServiceInterface;
use App\Services\Contracts\ProviderServiceInterface;
use App\Services\Contracts\ReviewServiceInterface;
use App\Services\Contracts\ServiceCentreServiceInterface;
use App\Services\Contracts\ShopOwnerServiceInterface;
use App\Services\Contracts\UserServiceInterface;
use Tests\TestCase;

/**
 * Isolated System Audit Regression Suite (MB-73).
 *
 * Updated from Phase 01 to enforce Phase 03/04 authentication, role/ownership
 * middleware, and secure 501 legacy password-recovery guards while using isolated
 * service mocks so zero live Firestore or Firebase Auth operations occur.
 */
class SystemAuditTest extends TestCase
{
    private function bindSession(array $sessionUser): void
    {
        $authMock = $this->createMock(AdminAuthServiceInterface::class);
        $authMock->method('resolveSessionFromToken')->willReturn($sessionUser);
        $this->app->instance(AdminAuthServiceInterface::class, $authMock);
    }

    private function adminSession(): array
    {
        return [
            'id'              => 'uid-admin-audit',
            'firebase_uid'    => 'uid-admin-audit',
            'email'           => 'admin@mechmate.lk',
            'name'            => 'System Administrator',
            'role'            => 'Administrator',
            'email_verified'  => true,
            'status'          => 'active',
            'approval_status' => 'approved',
        ];
    }

    private function shopOwnerSession(string $shopId = '201'): array
    {
        return [
            'id'              => 'uid-shop-audit',
            'firebase_uid'    => 'uid-shop-audit',
            'provider_id'     => $shopId,
            'shop_id'         => $shopId,
            'email'           => 'shop@mechmate.lk',
            'name'            => 'Audit Shop Owner',
            'role'            => 'Shop Owner',
            'provider_type'   => 'shop',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ];
    }

    private function garageOwnerSession(string $garageId = '301'): array
    {
        return [
            'id'              => 'uid-garage-audit',
            'firebase_uid'    => 'uid-garage-audit',
            'provider_id'     => $garageId,
            'garage_id'       => $garageId,
            'email'           => 'garage@mechmate.lk',
            'name'            => 'Audit Garage Owner',
            'role'            => 'Service Centre Owner',
            'provider_type'   => 'garage',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ];
    }

    public function test_category_endpoints(): void
    {
        $this->getJson('/api/admin/categories/parts')->assertStatus(401);
        $this->bindSession($this->adminSession());

        $catMock = $this->createMock(CategoryServiceInterface::class);
        $catMock->method('getPartCategories')->willReturn([['id' => 'part-1', 'name' => 'Braking System']]);
        $catMock->method('createPartCategory')->willReturn(['id' => 'part-temp', 'name' => 'Temporary QA Part Category']);
        $catMock->method('deletePartCategory')->with('part-temp')->willReturn(true);
        $catMock->method('getServiceCategories')->willReturn([['id' => 'svc-1', 'name' => 'General Service']]);
        $catMock->method('createServiceCategory')->willReturn(['id' => 'svc-temp', 'name' => 'Temporary QA Service Category']);
        $catMock->method('deleteServiceCategory')->with('svc-temp')->willReturn(true);
        $this->app->instance(CategoryServiceInterface::class, $catMock);

        $this->withToken('valid-token')->getJson('/api/admin/categories/parts')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'categories']);

        $createPart = $this->withToken('valid-token')->postJson('/api/admin/categories/parts', [
            'name'        => 'Temporary QA Part Category',
            'icon'        => '🧪',
            'description' => 'Temporary category for delete synchronization audit',
            'item_count'  => 0,
            'active'      => true,
        ]);
        $createPart->assertStatus(201);
        $tempPartId = $createPart->json('category.id');

        $this->withToken('valid-token')->deleteJson("/api/admin/categories/parts/{$tempPartId}")
            ->assertStatus(200)
            ->assertJson(['success' => true, 'deleted_id' => $tempPartId]);

        $this->withToken('valid-token')->getJson('/api/admin/categories/services')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'categories']);

        $createService = $this->withToken('valid-token')->postJson('/api/admin/categories/services', [
            'name'           => 'Temporary QA Service Category',
            'icon'           => '🧪',
            'description'    => 'Temporary service category for delete audit',
            'estimated_time' => '30 mins',
            'popular'        => false,
            'active'         => true,
        ]);
        $createService->assertStatus(201);
        $tempServiceId = $createService->json('category.id');

        $this->withToken('valid-token')->deleteJson("/api/admin/categories/services/{$tempServiceId}")
            ->assertStatus(200)
            ->assertJson(['success' => true, 'deleted_id' => $tempServiceId]);
    }

    public function test_provider_endpoints(): void
    {
        $this->getJson('/api/admin/providers')->assertStatus(401);
        $this->bindSession($this->adminSession());

        $providerMock = $this->createMock(ProviderServiceInterface::class);
        $providerMock->method('getAllProviders')->willReturn([]);
        $providerMock->method('getPendingProviders')->willReturn([]);
        $providerMock->method('getEmailVerificationStats')->willReturn(['verified' => 0, 'unverified' => 0]);
        $this->app->instance(ProviderServiceInterface::class, $providerMock);

        $this->withToken('valid-token')->getJson('/api/admin/providers')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'providers']);

        $this->withToken('valid-token')->getJson('/api/admin/providers/pending')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'providers']);

        $this->withToken('valid-token')->getJson('/api/admin/providers/email-verification-status')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'stats']);
    }

    public function test_user_endpoints(): void
    {
        $this->getJson('/api/admin/users')->assertStatus(401);
        $this->bindSession($this->adminSession());

        $userMock = $this->createMock(UserServiceInterface::class);
        $userMock->method('getAllUsers')->willReturn([]);
        $this->app->instance(UserServiceInterface::class, $userMock);

        $this->withToken('valid-token')->getJson('/api/admin/users')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'users']);
    }

    public function test_review_endpoints(): void
    {
        $this->getJson('/api/admin/reviews')->assertStatus(401);
        $this->bindSession($this->adminSession());

        $reviewMock = $this->createMock(ReviewServiceInterface::class);
        $reviewMock->method('getAllReviews')->willReturn([]);
        $reviewMock->method('getFlaggedReviews')->willReturn([]);
        $this->app->instance(ReviewServiceInterface::class, $reviewMock);

        $this->withToken('valid-token')->getJson('/api/admin/reviews')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'reviews']);

        $this->withToken('valid-token')->getJson('/api/admin/reviews/flagged')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'flagged']);
    }

    public function test_monitoring_endpoints(): void
    {
        $this->getJson('/api/admin/monitoring')->assertStatus(401);
        $this->bindSession($this->adminSession());

        $monMock = $this->createMock(MonitoringServiceInterface::class);
        $monMock->method('getLiveStats')->willReturn([
            'activeUsers'     => 1,
            'onlineProviders' => 1,
            'apis'            => [],
        ]);
        $monMock->method('getAlerts')->willReturn([]);
        $this->app->instance(MonitoringServiceInterface::class, $monMock);

        $this->withToken('valid-token')->getJson('/api/admin/monitoring')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'activeUsers', 'onlineProviders', 'apis']);

        $this->withToken('valid-token')->getJson('/api/admin/monitoring/alerts')
            ->assertStatus(200)
            ->assertJsonStructure(['success', 'alerts']);
    }

    public function test_inventory_stock_calculation_and_history(): void
    {
        $this->postJson('/api/shop/parts?shop_id=201', ['name' => 'QA Brake Pad Set'])->assertStatus(401);
        $this->bindSession($this->shopOwnerSession('201'));

        $shopMock = $this->createMock(ShopOwnerServiceInterface::class);
        $shopMock->method('getSpareParts')->willReturn([['id' => 'part-qa-1', 'shop_id' => '201']]);
        $shopMock->method('addSparePart')->willReturn([
            'id'             => 'part-qa-1',
            'name'           => 'QA Brake Pad Set',
            'stock_quantity' => 12,
            'availability'   => 'in_stock',
        ]);
        $shopMock->method('updateSparePart')->willReturnOnConsecutiveCalls(
            ['id' => 'part-qa-1', 'stock_quantity' => 3, 'availability' => 'low_stock'],
            ['id' => 'part-qa-1', 'stock_quantity' => 0, 'availability' => 'out_of_stock'],
            ['id' => 'part-qa-1', 'price' => 14000, 'availability' => 'out_of_stock']
        );
        $shopMock->method('getStockHistory')->willReturn([['quantity' => 12], ['quantity' => 3], ['quantity' => 0]]);
        $shopMock->method('getPriceHistory')->willReturn([['price' => 14000]]);
        $shopMock->method('deleteSparePart')->willReturn(true);
        $this->app->instance(ShopOwnerServiceInterface::class, $shopMock);

        $createRes = $this->withToken('valid-token')->postJson('/api/shop/parts?shop_id=201', [
            'name'           => 'QA Brake Pad Set',
            'category'       => 'Braking System',
            'brand'          => 'Brembo',
            'model'          => 'Universal',
            'price'          => 12500,
            'stock_quantity' => 12,
        ]);
        $createRes->assertStatus(201);
        $partId = $createRes->json('part.id');
        $this->assertEquals('in_stock', $createRes->json('part.availability'));

        $lowStockRes = $this->withToken('valid-token')->putJson("/api/shop/parts/{$partId}?shop_id=201", [
            'stock_quantity' => 3,
            'stock_notes'    => 'Auditing low stock transition',
        ]);
        $lowStockRes->assertStatus(200);
        $this->assertEquals('low_stock', $lowStockRes->json('part.availability'));

        $outOfStockRes = $this->withToken('valid-token')->putJson("/api/shop/parts/{$partId}?shop_id=201", [
            'stock_quantity' => 0,
            'stock_notes'    => 'Auditing out of stock transition',
        ]);
        $outOfStockRes->assertStatus(200);
        $this->assertEquals('out_of_stock', $outOfStockRes->json('part.availability'));

        $this->withToken('valid-token')->putJson("/api/shop/parts/{$partId}?shop_id=201", [
            'price'               => 14000,
            'price_change_reason' => 'QA price revision test',
        ])->assertStatus(200);

        $historyRes = $this->withToken('valid-token')->getJson("/api/shop/parts/{$partId}/history?shop_id=201");
        $historyRes->assertStatus(200)
            ->assertJsonStructure(['success', 'part_id', 'stock_history', 'price_history']);
        $this->assertNotEmpty($historyRes->json('stock_history'));
        $this->assertNotEmpty($historyRes->json('price_history'));

        $this->withToken('valid-token')->deleteJson("/api/shop/parts/{$partId}?shop_id=201")->assertStatus(200);
    }

    public function test_shop_owner_endpoints(): void
    {
        $this->getJson('/api/shop/profile?shop_id=201')->assertStatus(401);
        $this->bindSession($this->shopOwnerSession('201'));

        $shopMock = $this->createMock(ShopOwnerServiceInterface::class);
        $shopMock->method('getProfile')->willReturn(['id' => '201', 'shop_name' => 'Audit Auto Parts']);
        $shopMock->method('getSpareParts')->willReturn([]);
        $shopMock->method('getInquiries')->willReturn([]);
        $shopMock->method('getReviews')->willReturn([]);
        $shopMock->method('getStatistics')->willReturn(['total_parts' => 0]);
        $this->app->instance(ShopOwnerServiceInterface::class, $shopMock);

        $this->withToken('valid-token')->getJson('/api/shop/profile?shop_id=201')
            ->assertStatus(200)->assertJsonStructure(['success', 'profile']);
        $this->withToken('valid-token')->getJson('/api/shop/parts?shop_id=201')
            ->assertStatus(200)->assertJsonStructure(['success', 'parts']);
        $this->withToken('valid-token')->getJson('/api/shop/inquiries?shop_id=201')
            ->assertStatus(200)->assertJsonStructure(['success', 'inquiries']);
        $this->withToken('valid-token')->getJson('/api/shop/reviews?shop_id=201')
            ->assertStatus(200)->assertJsonStructure(['success', 'reviews']);
        $this->withToken('valid-token')->getJson('/api/shop/analytics?shop_id=201')
            ->assertStatus(200)->assertJsonStructure(['success', 'stats']);
    }

    public function test_service_centre_endpoints(): void
    {
        $this->getJson('/api/garage/profile?garage_id=301')->assertStatus(401);
        $this->bindSession($this->garageOwnerSession('301'));

        $garageMock = $this->createMock(ServiceCentreServiceInterface::class);
        $garageMock->method('getProfile')->willReturn(['id' => '301', 'garage_name' => 'Audit Service Centre']);
        $garageMock->method('getSupportedVehicles')->willReturn([]);
        $garageMock->method('getServices')->willReturn([]);
        $garageMock->method('getInquiries')->willReturn([]);
        $garageMock->method('getReviews')->willReturn([]);
        $garageMock->method('getStatistics')->willReturn(['total_services' => 0]);
        $this->app->instance(ServiceCentreServiceInterface::class, $garageMock);

        $this->withToken('valid-token')->getJson('/api/garage/profile?garage_id=301')
            ->assertStatus(200)->assertJsonStructure(['success', 'profile']);
        $this->withToken('valid-token')->getJson('/api/garage/vehicles?garage_id=301')
            ->assertStatus(200)->assertJsonStructure(['success', 'vehicles']);
        $this->withToken('valid-token')->getJson('/api/garage/services?garage_id=301')
            ->assertStatus(200)->assertJsonStructure(['success', 'services']);
        $this->withToken('valid-token')->getJson('/api/garage/inquiries?garage_id=301')
            ->assertStatus(200)->assertJsonStructure(['success', 'inquiries']);
        $this->withToken('valid-token')->getJson('/api/garage/reviews?garage_id=301')
            ->assertStatus(200)->assertJsonStructure(['success', 'reviews']);
        $this->withToken('valid-token')->getJson('/api/garage/analytics?garage_id=301')
            ->assertStatus(200)->assertJsonStructure(['success', 'stats']);
    }

    public function test_auth_forgot_password_flow(): void
    {
        // Phase 04 replaced debug-code password recovery with Firebase client SDK password resets.
        $fp = $this->postJson('/api/auth/forgot-password', [
            'email' => 'admin@mechmate.lk',
        ]);
        $fp->assertStatus(501)
            ->assertJsonMissingPath('debug_code');

        $verify = $this->postJson('/api/auth/verify-code', [
            'email' => 'admin@mechmate.lk',
            'code'  => '000000',
        ]);
        $verify->assertStatus(501);

        $reset = $this->postJson('/api/auth/reset-password', [
            'email'                 => 'admin@mechmate.lk',
            'code'                  => '000000',
            'password'              => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ]);
        $reset->assertStatus(501);
    }
}
