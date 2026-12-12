<?php

namespace Tests\Unit;

use App\Support\MechanicAuth;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class MechanicAuthTest extends TestCase
{
    private function makeTrustedContext(array $overrides = []): array
    {
        $request = Request::create('/api/mechanic/profile', 'GET');
        $request->attributes->set('auth_user', array_merge([
            'id'              => 'uid-mech-101',
            'provider_id'     => 'legacy-prov-901',
            'firebase_uid'    => 'uid-mech-101',
            'email'           => 'mechanic@example.com',
            'name'            => 'Roshan Perera',
            'role'            => 'Mechanic',
            'provider_type'   => 'mechanic',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ], $overrides));

        return MechanicAuth::resolve($request);
    }

    private function assertHttpException(int $expectedStatus, callable $fn): void
    {
        try {
            $fn();
            $this->fail("Expected HttpException with status {$expectedStatus}.");
        } catch (HttpException $e) {
            $this->assertSame($expectedStatus, $e->getStatusCode());
        }
    }

    public function test_resolve_rejects_missing_and_malformed_authenticated_identity(): void
    {
        $unauth = Request::create('/api/mechanic/profile', 'GET');
        $this->assertHttpException(401, fn () => MechanicAuth::resolve($unauth));

        $missingUid = Request::create('/api/mechanic/profile', 'GET');
        $missingUid->attributes->set('auth_user', [
            'id'              => '101',
            'provider_id'     => '101',
            'firebase_uid'    => '',
            'role'            => 'Mechanic',
            'provider_type'   => 'mechanic',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ]);
        $this->assertHttpException(401, fn () => MechanicAuth::resolve($missingUid));

        $missingProv = Request::create('/api/mechanic/profile', 'GET');
        $missingProv->attributes->set('auth_user', [
            'firebase_uid'    => 'uid-1',
            'role'            => 'Mechanic',
            'provider_type'   => 'mechanic',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ]);
        $this->assertHttpException(401, fn () => MechanicAuth::resolve($missingProv));
    }

    public function test_resolve_enforces_mechanic_role_provider_type_verification_and_eligibility(): void
    {
        $ctx = $this->makeTrustedContext();
        $this->assertSame('uid-mech-101', $ctx['firebase_uid']);
        $this->assertSame('legacy-prov-901', $ctx['provider_id']);
        $this->assertSame('Mechanic', $ctx['role']);
        $this->assertSame('mechanic', $ctx['provider_type']);

        foreach (['Vehicle Owner', 'Shop Owner', 'Service Centre Owner', 'Administrator'] as $role) {
            $this->assertHttpException(403, fn () => $this->makeTrustedContext(['role' => $role]));
        }

        foreach (['shop', 'garage', 'unknown'] as $badType) {
            $this->assertHttpException(
                403,
                fn () => $this->makeTrustedContext(['provider_type' => $badType])
            );
        }

        // Unverified email denied
        $this->assertHttpException(403, fn () => $this->makeTrustedContext(['email_verified' => false]));

        // Restricted statuses and MC-27 conflicting approved/pending denied
        foreach (['pending', 'rejected', 'suspended', 'inactive', 'blocked'] as $badStatus) {
            $this->assertHttpException(
                403,
                fn () => $this->makeTrustedContext(['status' => $badStatus, 'approval_status' => 'approved'])
            );
            $this->assertHttpException(
                403,
                fn () => $this->makeTrustedContext(['status' => 'approved', 'approval_status' => $badStatus])
            );
        }

        // Missing approval_status denied
        $this->assertHttpException(
            403,
            fn () => $this->makeTrustedContext(['status' => 'approved', 'approval_status' => ''])
        );
    }

    public function test_resolve_ignores_client_supplied_identity_spoofing(): void
    {
        $request = Request::create('/api/mechanic/profile?provider_id=other-999&role=Administrator', 'POST', [
            'firebase_uid'    => 'spoofed-uid',
            'provider_id'     => 'spoofed-provider',
            'role'            => 'Administrator',
            'approval_status' => 'pending',
        ]);
        $request->attributes->set('auth_user', [
            'id'              => 'uid-mech-101',
            'provider_id'     => 'prov-101',
            'firebase_uid'    => 'uid-mech-101',
            'email'           => 'mechanic@example.com',
            'name'            => 'Roshan Perera',
            'role'            => 'Mechanic',
            'provider_type'   => 'mechanic',
            'email_verified'  => true,
            'status'          => 'approved',
            'approval_status' => 'approved',
        ]);

        $ctx = MechanicAuth::resolve($request);
        $this->assertSame('uid-mech-101', $ctx['firebase_uid']);
        $this->assertSame('prov-101', $ctx['provider_id']);
        $this->assertSame('Mechanic', $ctx['role']);
    }

    public function test_owned_resource_authorisation_and_email_fallback_rejection(): void
    {
        $ctx = $this->makeTrustedContext();

        // Valid Mechanic-owned profile & support ticket
        MechanicAuth::assertOwnedResource([
            'firebase_uid' => 'uid-mech-101',
            'provider_id'  => 'legacy-prov-901',
        ], $ctx);

        MechanicAuth::assertOwnedResource([
            'owner_uid'  => 'uid-mech-101',
            'owner_role' => 'Mechanic',
        ], $ctx);

        // Email-only match without UID/provider_id rejected
        $this->assertHttpException(403, fn () => MechanicAuth::assertOwnedResource([
            'email' => 'mechanic@example.com',
        ], $ctx));

        // Cross-mechanic UID or provider_id rejected
        $this->assertHttpException(403, fn () => MechanicAuth::assertOwnedResource([
            'firebase_uid' => 'uid-other',
            'provider_id'  => 'legacy-prov-901',
        ], $ctx));
        $this->assertHttpException(403, fn () => MechanicAuth::assertOwnedResource([
            'firebase_uid' => 'uid-mech-101',
            'provider_id'  => 'other-prov',
        ], $ctx));

        // Wrong owner_role on support ticket rejected
        $this->assertHttpException(403, fn () => MechanicAuth::assertOwnedResource([
            'owner_uid'  => 'uid-mech-101',
            'owner_role' => 'Vehicle Owner',
        ], $ctx));
    }

    public function test_assigned_request_review_and_canonical_identifier_collision_rules(): void
    {
        $ctx = $this->makeTrustedContext();

        // Valid assigned active/terminal request
        MechanicAuth::assertAssignedRequest([
            'status'                => 'in_progress',
            'assigned_mechanic_uid' => 'uid-mech-101',
            'assigned_mechanic_id'  => 'legacy-prov-901',
        ], $ctx);

        // Pending (unassigned) or rejected request denied
        $this->assertHttpException(403, fn () => MechanicAuth::assertAssignedRequest([
            'status'                => 'pending',
            'assigned_mechanic_uid' => 'uid-mech-101',
        ], $ctx));
        $this->assertHttpException(403, fn () => MechanicAuth::assertAssignedRequest([
            'status'                => 'rejected',
            'assigned_mechanic_uid' => 'uid-mech-101',
        ], $ctx));

        // Conflicting assignment aliases denied
        $this->assertHttpException(403, fn () => MechanicAuth::assertAssignedRequest([
            'status'                => 'accepted',
            'assigned_mechanic_uid' => 'uid-mech-101',
            'mechanic_uid'          => 'uid-other',
        ], $ctx));

        // Provider review ownership
        MechanicAuth::assertProviderReviewTarget([
            'provider_id' => 'legacy-prov-901',
        ], $ctx);
        $this->assertHttpException(403, fn () => MechanicAuth::assertProviderReviewTarget([
            'provider_id' => 'other-prov',
        ], $ctx));

        // Canonical unique request resolution rejects cross-field collisions with 409
        $resolved = MechanicAuth::resolveUniqueRequestRecord([
            ['doc_id' => 'req-1', 'request_id' => 'req-1'],
        ], 'req-1');
        $this->assertSame('req-1', $resolved['doc_id']);

        $this->assertHttpException(409, fn () => MechanicAuth::resolveUniqueRequestRecord([
            ['doc_id' => 'doc-a', 'request_id' => 'X'],
            ['doc_id' => 'doc-b', 'id' => 'X'],
        ], 'X'));
    }
}
