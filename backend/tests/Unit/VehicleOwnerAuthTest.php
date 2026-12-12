<?php

namespace Tests\Unit;

use App\Support\VehicleOwnerAuth;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerAuthTest extends TestCase
{
    private function makeTrustedContext(): array
    {
        $request = Request::create('/api/vehicle-owner/vehicles', 'GET');
        $request->attributes->set('auth_user', [
            'id'             => '1042',
            'firebase_uid'   => 'firebase-uid-1042',
            'email'          => 'owner@example.com',
            'name'           => 'Kasun Perera',
            'role'           => 'Vehicle Owner',
            'email_verified' => true,
            'status'         => 'active',
        ]);

        return VehicleOwnerAuth::resolve($request);
    }

    private function assertForbiddenOwnership(array $record, array $ctx): void
    {
        try {
            VehicleOwnerAuth::assertOwnership($record, $ctx);
            $this->fail('Expected 403 HttpException for invalid/conflicting ownership.');
        } catch (HttpException $e) {
            $this->assertSame(403, $e->getStatusCode());
        }
    }

    public function test_resolve_rejects_missing_and_invalid_authenticated_identity(): void
    {
        $unauth = Request::create('/api/vehicle-owner/vehicles', 'GET');
        try {
            VehicleOwnerAuth::resolve($unauth);
            $this->fail('Expected 401 for missing auth_user.');
        } catch (HttpException $e) {
            $this->assertSame(401, $e->getStatusCode());
        }

        $invalidId = Request::create('/api/vehicle-owner/vehicles', 'GET');
        $invalidId->attributes->set('auth_user', [
            'id'             => '',
            'firebase_uid'   => 'uid-1',
            'role'           => 'Vehicle Owner',
            'email_verified' => true,
            'status'         => 'active',
        ]);
        try {
            VehicleOwnerAuth::resolve($invalidId);
            $this->fail('Expected 401 for empty user_doc_id.');
        } catch (HttpException $e) {
            $this->assertSame(401, $e->getStatusCode());
        }
    }

    public function test_resolve_rejects_incorrect_role_unverified_email_and_restricted_statuses(): void
    {
        $wrongRole = Request::create('/api/vehicle-owner/vehicles', 'GET');
        $wrongRole->attributes->set('auth_user', [
            'id'             => 'shop-1',
            'firebase_uid'   => 'uid-shop-1',
            'role'           => 'Shop Owner',
            'email_verified' => true,
            'status'         => 'approved',
        ]);
        try {
            VehicleOwnerAuth::resolve($wrongRole);
            $this->fail('Expected 403 for non-Vehicle Owner role.');
        } catch (HttpException $e) {
            $this->assertSame(403, $e->getStatusCode());
        }

        $unverified = Request::create('/api/vehicle-owner/vehicles', 'GET');
        $unverified->attributes->set('auth_user', [
            'id'             => 'vo-1',
            'firebase_uid'   => 'uid-vo-1',
            'role'           => 'Vehicle Owner',
            'email_verified' => false,
            'status'         => 'active',
        ]);
        try {
            VehicleOwnerAuth::resolve($unverified);
            $this->fail('Expected 403 for unverified email.');
        } catch (HttpException $e) {
            $this->assertSame(403, $e->getStatusCode());
        }

        foreach (['suspended', 'blocked', 'inactive', 'deactivated'] as $restrictedStatus) {
            $restricted = Request::create('/api/vehicle-owner/vehicles', 'GET');
            $restricted->attributes->set('auth_user', [
                'id'             => 'vo-1',
                'firebase_uid'   => 'uid-vo-1',
                'role'           => 'Vehicle Owner',
                'email_verified' => true,
                'status'         => $restrictedStatus,
            ]);
            try {
                VehicleOwnerAuth::resolve($restricted);
                $this->fail("Expected 403 for restricted status {$restrictedStatus}.");
            } catch (HttpException $e) {
                $this->assertSame(403, $e->getStatusCode());
            }
        }
    }

    public function test_resolve_ignores_client_supplied_identity_overrides_in_request_body(): void
    {
        $request = Request::create('/api/vehicle-owner/vehicles', 'POST', [
            'owner_uid'    => 'spoofed-uid-999',
            'owner_id'     => '999',
            'firebase_uid' => 'spoofed-uid-999',
            'role'         => 'Administrator',
            'email'        => 'spoof@example.com',
        ]);
        $request->attributes->set('auth_user', [
            'id'             => '1042',
            'firebase_uid'   => 'firebase-uid-1042',
            'email'          => 'owner@example.com',
            'name'           => 'Kasun Perera',
            'role'           => 'Vehicle Owner',
            'email_verified' => true,
            'status'         => 'active',
        ]);

        $ctx = VehicleOwnerAuth::resolve($request);
        $this->assertSame('1042', $ctx['user_doc_id']);
        $this->assertSame('firebase-uid-1042', $ctx['firebase_uid']);
        $this->assertSame('Vehicle Owner', $ctx['role']);
        $this->assertSame('owner@example.com', $ctx['email']);
    }

    public function test_ownership_accepts_valid_uid_combined_ids_and_legacy_owner_id_without_uid(): void
    {
        $ctx = $this->makeTrustedContext();

        // 1. Correct owner_uid
        VehicleOwnerAuth::assertOwnership(['owner_uid' => 'firebase-uid-1042'], $ctx);
        // 2. Correct owner_uid and owner_id
        VehicleOwnerAuth::assertOwnership(['owner_uid' => 'firebase-uid-1042', 'owner_id' => '1042'], $ctx);
        // 5. Valid legacy owner_id (including numeric int) with no owner_uid
        VehicleOwnerAuth::assertOwnership(['owner_id' => '1042'], $ctx);
        VehicleOwnerAuth::assertOwnership(['owner_id' => 1042], $ctx);

        $this->assertTrue(true);
    }

    public function test_ownership_rejects_incorrect_conflicting_missing_and_malformed_identifiers(): void
    {
        $ctx = $this->makeTrustedContext();

        // 3. Incorrect owner_uid
        $this->assertForbiddenOwnership(['owner_uid' => 'other-uid'], $ctx);
        // 4. Incorrect owner_id
        $this->assertForbiddenOwnership(['owner_id' => '9999'], $ctx);
        // 6. Incorrect owner_uid with matching owner_id
        $this->assertForbiddenOwnership(['owner_uid' => 'other-uid', 'owner_id' => '1042'], $ctx);
        // 7. Matching owner_uid with conflicting owner_id
        $this->assertForbiddenOwnership(['owner_uid' => 'firebase-uid-1042', 'owner_id' => '9999'], $ctx);
        // 8. Missing ownership identifiers
        $this->assertForbiddenOwnership([], $ctx);
        $this->assertForbiddenOwnership(['email' => 'owner@example.com'], $ctx);
        // 9. Null, empty, or malformed ownership identifiers (must not fall back to owner_id)
        $this->assertForbiddenOwnership(['owner_uid' => null, 'owner_id' => '1042'], $ctx);
        $this->assertForbiddenOwnership(['owner_uid' => '', 'owner_id' => '1042'], $ctx);
        $this->assertForbiddenOwnership(['owner_uid' => ['nested'], 'owner_id' => '1042'], $ctx);
        $this->assertForbiddenOwnership(['owner_uid' => true, 'owner_id' => '1042'], $ctx);
        $this->assertForbiddenOwnership(['owner_id' => null], $ctx);
        $this->assertForbiddenOwnership(['owner_id' => '   '], $ctx);
    }
}
