<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\ServiceCentreServiceInterface;
use App\Services\Contracts\ShopOwnerServiceInterface;
use App\Services\Firebase\FirebaseAuthService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Google\Cloud\Firestore\Transaction;
use Kreait\Firebase\Contract\Auth as FirebaseAuthContract;
use Kreait\Firebase\Contract\Firestore;
use Lcobucci\JWT\UnencryptedToken;
use Lcobucci\JWT\Token\DataSet;
use Tests\TestCase;

class AuthMiddlewareTest extends TestCase
{
    private function setDefaultRouteMocks(): void
    {
        $mockAuth = $this->createMock(AdminAuthServiceInterface::class);
        $mockAuth->method('resolveSessionFromToken')
            ->willReturnCallback(function (string $token): ?array {
                return match ($token) {
                    'valid-admin-token' => [
                        'id' => 'admin-1',
                        'name' => 'Test Admin',
                        'email' => 'admin@test.local',
                        'role' => 'Administrator',
                        'status' => 'active',
                        'approval_status' => 'active',
                        'email_verified' => true,
                    ],
                    'valid-owner-token' => [
                        'id' => 'owner-1',
                        'name' => 'Test Owner',
                        'email' => 'owner@test.local',
                        'role' => 'Vehicle Owner',
                        'status' => 'active',
                        'approval_status' => 'active',
                        'email_verified' => true,
                    ],
                    'valid-shop-token' => [
                        'id' => 'shop-201',
                        'provider_id' => '201',
                        'name' => 'Test Shop',
                        'email' => 'shop@test.local',
                        'role' => 'Shop Owner',
                        'status' => 'approved',
                        'approval_status' => 'approved',
                        'email_verified' => true,
                    ],
                    'pending-shop-token' => [
                        'id' => 'shop-pending',
                        'provider_id' => 'shop-pending',
                        'name' => 'Pending Shop',
                        'email' => 'pending@test.local',
                        'role' => 'Shop Owner',
                        'status' => 'pending',
                        'approval_status' => 'pending',
                        'email_verified' => true,
                    ],
                    'rejected-shop-token' => [
                        'id' => 'shop-rejected',
                        'provider_id' => 'shop-rejected',
                        'name' => 'Rejected Shop',
                        'email' => 'rejected@test.local',
                        'role' => 'Shop Owner',
                        'status' => 'rejected',
                        'approval_status' => 'rejected',
                        'email_verified' => true,
                    ],
                    'suspended-shop-token' => [
                        'id' => 'shop-suspended',
                        'provider_id' => 'shop-suspended',
                        'name' => 'Suspended Shop',
                        'email' => 'suspended@test.local',
                        'role' => 'Shop Owner',
                        'status' => 'suspended',
                        'approval_status' => 'approved',
                        'email_verified' => true,
                    ],
                    'valid-garage-token' => [
                        'id' => 'garage-301',
                        'provider_id' => '301',
                        'name' => 'Test Garage',
                        'email' => 'garage@test.local',
                        'role' => 'Service Centre Owner',
                        'status' => 'approved',
                        'approval_status' => 'approved',
                        'email_verified' => true,
                    ],
                    default => null,
                };
            });

        $mockShop = $this->createMock(ShopOwnerServiceInterface::class);
        $mockShop->method('getSpareParts')->willReturn([
            ['id' => 'part-1', 'name' => 'Brake Pad', 'shop_id' => '201'],
        ]);
        $mockShop->method('getInquiries')->willReturn([
            ['id' => 'inq-1', 'shop_id' => '201'],
        ]);

        $mockGarage = $this->createMock(ServiceCentreServiceInterface::class);
        $mockGarage->method('getServices')->willReturn([
            ['id' => 'srv-1', 'name' => 'Full Service', 'garage_id' => '301'],
        ]);
        $mockGarage->method('getInquiries')->willReturn([
            ['id' => 'ginq-1', 'garage_id' => '301'],
        ]);

        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
        $this->app->instance(ShopOwnerServiceInterface::class, $mockShop);
        $this->app->instance(ServiceCentreServiceInterface::class, $mockGarage);
    }

    /**
     * Build an isolated FirebaseAuthService backed by in-memory Firestore collection data.
     */
    private function makeIsolatedFirebaseService(array $collections, array $claims, array &$writtenDocs = []): FirebaseAuthService
    {
        $tokenMock = $this->createMock(UnencryptedToken::class);
        $tokenMock->method('claims')->willReturn(new DataSet($claims, ''));

        $firebaseAuth = $this->createMock(FirebaseAuthContract::class);
        $firebaseAuth->method('verifyIdToken')->willReturn($tokenMock);

        $makeSnapshot = function (?array $data, string $id): DocumentSnapshot {
            $snap = $this->createMock(DocumentSnapshot::class);
            $snap->method('exists')->willReturn($data !== null);
            $snap->method('data')->willReturn($data);
            $snap->method('id')->willReturn($id);
            return $snap;
        };

        $makeCollection = function (string $colName) use (&$collections, &$writtenDocs, $makeSnapshot): CollectionReference {
            $col = $this->createMock(CollectionReference::class);

            $col->method('where')->willReturnCallback(function (string $field, string $op, mixed $value) use ($colName, &$collections, $makeSnapshot) {
                $docs = [];
                foreach (($collections[$colName] ?? []) as $docId => $docData) {
                    if (($docData[$field] ?? null) === $value) {
                        $docs[] = $makeSnapshot($docData, (string) $docId);
                    }
                }
                $query = $this->createMock(Query::class);
                $query->method('limit')->willReturnSelf();
                $query->method('documents')->willReturn(new \ArrayIterator($docs));
                return $query;
            });

            $col->method('document')->willReturnCallback(function (string $docId) use ($colName, &$writtenDocs) {
                $ref = $this->createMock(DocumentReference::class);
                $ref->method('id')->willReturn($docId);
                $ref->method('path')->willReturn("{$colName}/{$docId}");
                $ref->method('set')->willReturnCallback(function (array $data) use ($colName, $docId, &$writtenDocs) {
                    $writtenDocs["{$colName}/{$docId}"] = $data;
                    return [];
                });
                return $ref;
            });

            return $col;
        };

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('set')->willReturnCallback(function (DocumentReference $ref, array $data) use (&$writtenDocs, $transaction) {
            $writtenDocs[$ref->path()] = $data;
            return $transaction;
        });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->willReturnCallback($makeCollection);
        $db->method('runTransaction')->willReturnCallback(function (callable $fn) use ($transaction) {
            return $fn($transaction);
        });

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        return new FirebaseAuthService($firebaseAuth, $firestore);
    }

    public function test_unauthenticated_requests_are_rejected_with_401(): void
    {
        $this->setDefaultRouteMocks();
        $this->getJson('/api/auth/me')->assertStatus(401);
        $this->getJson('/api/admin/dashboard-stats')->assertStatus(401);
        $this->getJson('/api/shop/profile')->assertStatus(401);
        $this->getJson('/api/garage/profile')->assertStatus(401);
    }

    public function test_mock_or_invalid_tokens_are_rejected_with_401(): void
    {
        $this->setDefaultRouteMocks();
        $this->withHeader('Authorization', 'Bearer mock_token_12345')
            ->getJson('/api/admin/dashboard-stats')
            ->assertStatus(401);

        $this->withHeader('Authorization', 'Bearer invalid-token')
            ->getJson('/api/auth/me')
            ->assertStatus(401);
    }

    public function test_role_based_access_control_enforces_403(): void
    {
        $this->setDefaultRouteMocks();
        $this->withHeader('Authorization', 'Bearer valid-owner-token')
            ->getJson('/api/admin/dashboard-stats')
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer valid-owner-token')
            ->getJson('/api/shop/profile')
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer valid-shop-token')
            ->getJson('/api/garage/profile')
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer valid-garage-token')
            ->getJson('/api/shop/profile')
            ->assertStatus(403);
    }

    public function test_pending_rejected_and_suspended_providers_cannot_access_operational_apis(): void
    {
        $this->setDefaultRouteMocks();
        foreach (['pending-shop-token', 'rejected-shop-token', 'suspended-shop-token'] as $token) {
            $this->withHeader('Authorization', "Bearer {$token}")
                ->getJson('/api/shop/profile')
                ->assertStatus(403);
        }

        // Pending provider can still inspect their own status via /api/auth/me
        $this->withHeader('Authorization', 'Bearer pending-shop-token')
            ->getJson('/api/auth/me')
            ->assertStatus(200)
            ->assertJsonPath('user.approval_status', 'pending');
    }

    public function test_provider_ownership_blocks_cross_tenant_access_with_403(): void
    {
        $this->setDefaultRouteMocks();
        $this->withHeader('Authorization', 'Bearer valid-shop-token')
            ->getJson('/api/shop/profile?shop_id=999')
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer valid-shop-token')
            ->putJson('/api/shop/parts/part-999', ['name' => 'Tampered'])
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer valid-shop-token')
            ->deleteJson('/api/shop/parts/part-999')
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer valid-garage-token')
            ->getJson('/api/garage/profile?garage_id=999')
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer valid-garage-token')
            ->putJson('/api/garage/services/srv-999', ['name' => 'Tampered'])
            ->assertStatus(403);
    }

    public function test_admin_and_provider_privilege_inheritance_via_matching_email_is_blocked(): void
    {
        // Existing unlinked Admin & Provider records in Firestore (no firebase_uid)
        $service = $this->makeIsolatedFirebaseService(
            [
                'users' => [
                    '1' => ['id' => '1', 'email' => 'admin@mechmate.lk', 'role' => 'Administrator', 'status' => 'active'],
                ],
                'providers' => [
                    '201' => ['id' => '201', 'email' => 'shop@mechmate.lk', 'type' => 'shop', 'status' => 'approved'],
                ],
            ],
            [
                'sub' => 'attacker-uid-123',
                'email' => 'admin@mechmate.lk',
                'email_verified' => true,
            ]
        );
        $this->app->instance(AdminAuthServiceInterface::class, $service);

        $this->postJson('/api/auth/admin/login', ['idToken' => 'fake-jwt'])
            ->assertStatus(403);

        $this->postJson('/api/auth/register/vehicle-owner', [
            'idToken' => 'fake-jwt',
            'name' => 'Attacker',
            'phone' => '0771234567',
            'city' => 'Colombo',
            'accepted_terms' => true,
        ])->assertStatus(409);

        // Now test matching unlinked provider email
        $providerService = $this->makeIsolatedFirebaseService(
            [
                'providers' => [
                    '201' => ['id' => '201', 'email' => 'shop@mechmate.lk', 'type' => 'shop', 'status' => 'approved'],
                ],
            ],
            [
                'sub' => 'attacker-uid-456',
                'email' => 'shop@mechmate.lk',
                'email_verified' => true,
            ]
        );
        $this->app->instance(AdminAuthServiceInterface::class, $providerService);

        $this->postJson('/api/auth/login', ['idToken' => 'fake-jwt', 'portal' => 'provider'])
            ->assertStatus(403);
    }

    public function test_existing_firebase_uid_mismatch_is_rejected_with_403(): void
    {
        $service = $this->makeIsolatedFirebaseService(
            [
                'providers' => [
                    '201' => [
                        'id' => '201',
                        'firebase_uid' => 'legit-uid-999',
                        'email' => 'shop@mechmate.lk',
                        'type' => 'shop',
                        'status' => 'approved',
                    ],
                ],
            ],
            [
                'sub' => 'different-uid-111',
                'email' => 'shop@mechmate.lk',
                'email_verified' => true,
            ]
        );
        $this->app->instance(AdminAuthServiceInterface::class, $service);

        $this->postJson('/api/auth/login', ['idToken' => 'fake-jwt', 'portal' => 'provider'])
            ->assertStatus(403);
    }

    public function test_invalid_provider_role_registration_is_rejected_with_422(): void
    {
        $this->setDefaultRouteMocks();
        $this->postJson('/api/auth/register/provider', [
            'idToken' => 'fake-jwt',
            'provider_type' => 'Administrator',
            'owner_name' => 'Test',
            'business_name' => 'Test Co',
            'phone' => '0771234567',
            'city' => 'Colombo',
            'address' => '123 Main St',
            'accepted_terms' => true,
        ])->assertStatus(422);
    }

    public function test_provider_registration_creates_associated_shop_and_garage_profiles_and_supports_idempotent_retry(): void
    {
        $writtenShopDocs = [];
        $shopService = $this->makeIsolatedFirebaseService(
            [],
            ['sub' => 'shop-uid-1', 'email' => 'newshop@test.lk', 'email_verified' => true],
            $writtenShopDocs
        );
        $this->app->instance(AdminAuthServiceInterface::class, $shopService);

        $this->postJson('/api/auth/register/provider', [
            'idToken' => 'fake-jwt',
            'provider_type' => 'shop',
            'owner_name' => 'Nimal',
            'business_name' => 'Nimal Auto Parts',
            'phone' => '0771234567',
            'city' => 'Kandy',
            'address' => '45 Peradeniya Rd',
            'accepted_terms' => true,
        ])->assertStatus(201)->assertJsonPath('approval_status', 'pending');

        $this->assertArrayHasKey('providers/shop-uid-1', $writtenShopDocs);
        $this->assertArrayHasKey('shops/shop-uid-1', $writtenShopDocs);
        $this->assertSame('shop-uid-1', $writtenShopDocs['shops/shop-uid-1']['provider_id']);

        // Retry with same firebase_uid returns idempotent success without duplicate creation
        $retryService = $this->makeIsolatedFirebaseService(
            [
                'providers' => [
                    'shop-uid-1' => $writtenShopDocs['providers/shop-uid-1'],
                ],
            ],
            ['sub' => 'shop-uid-1', 'email' => 'newshop@test.lk', 'email_verified' => true]
        );
        $this->app->instance(AdminAuthServiceInterface::class, $retryService);

        $this->postJson('/api/auth/register/provider', [
            'idToken' => 'fake-jwt',
            'provider_type' => 'shop',
            'owner_name' => 'Nimal',
            'business_name' => 'Nimal Auto Parts',
            'phone' => '0771234567',
            'city' => 'Kandy',
            'address' => '45 Peradeniya Rd',
            'accepted_terms' => true,
        ])->assertStatus(201)->assertJsonPath('approval_status', 'pending');
    }

    public function test_garage_registration_creates_associated_service_centre_profile(): void
    {
        $writtenGarageDocs = [];
        $garageService = $this->makeIsolatedFirebaseService(
            [],
            ['sub' => 'garage-uid-1', 'email' => 'newgarage@test.lk', 'email_verified' => true],
            $writtenGarageDocs
        );
        $this->app->instance(AdminAuthServiceInterface::class, $garageService);

        $this->postJson('/api/auth/register/provider', [
            'idToken' => 'fake-jwt',
            'provider_type' => 'garage',
            'owner_name' => 'Kamal',
            'business_name' => 'Kamal Motors',
            'phone' => '+94771234567',
            'city' => 'Colombo',
            'address' => '10 Galle Rd',
            'accepted_terms' => true,
        ])->assertStatus(201)->assertJsonPath('approval_status', 'pending');

        $this->assertArrayHasKey('providers/garage-uid-1', $writtenGarageDocs);
        $this->assertArrayHasKey('service_centres/garage-uid-1', $writtenGarageDocs);
        $this->assertSame('garage-uid-1', $writtenGarageDocs['service_centres/garage-uid-1']['provider_id']);
    }

    public function test_password_recovery_endpoints_return_501_unavailable_without_debug_codes(): void
    {
        $this->setDefaultRouteMocks();
        $this->postJson('/api/auth/forgot-password', ['email' => 'admin@mechmate.lk'])
            ->assertStatus(501)
            ->assertJsonMissing(['debug_code']);

        $this->postJson('/api/auth/verify-code', ['email' => 'admin@mechmate.lk', 'code' => '123456'])
            ->assertStatus(501);

        $this->postJson('/api/auth/reset-password', [
            'email' => 'admin@mechmate.lk',
            'code' => '123456',
            'password' => 'NewPass123',
            'password_confirmation' => 'NewPass123',
        ])->assertStatus(501);
    }
}
