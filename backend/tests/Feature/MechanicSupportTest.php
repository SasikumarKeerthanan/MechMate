<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\MechanicSupportServiceInterface;
use App\Services\Firebase\FirebaseMechanicSupportService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Google\Cloud\Firestore\Transaction;
use Kreait\Firebase\Contract\Firestore;
use Tests\TestCase;

class MechanicSupportTest extends TestCase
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

    private function makeDocSnap(string $id, array $data = [], bool $exists = true): DocumentSnapshot
    {
        $snap = $this->createMock(DocumentSnapshot::class);
        $snap->method('exists')->willReturn($exists);
        $snap->method('id')->willReturn($id);
        $snap->method('data')->willReturn($data);

        return $snap;
    }

    public function test_support_endpoints_enforce_auth_role_and_approval(): void
    {
        $this->getJson('/api/mechanic/support-tickets')->assertStatus(401);
        $this->getJson('/api/mechanic/support-tickets/summary')->assertStatus(401);
        $this->getJson('/api/mechanic/support-tickets/tkt-1')->assertStatus(401);
        $this->postJson('/api/mechanic/support-tickets', [])->assertStatus(401);
        $this->postJson('/api/mechanic/support-tickets/tkt-1/reply', ['message' => 'Hello support'])->assertStatus(401);
        $this->patchJson('/api/mechanic/support-tickets/tkt-1/close')->assertStatus(401);

        $this->bindSession($this->mechanicUser(['role' => 'Vehicle Owner']));
        $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['email_verified' => false]));
        $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets/summary')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['status' => 'suspended']));
        $this->withToken('valid-token')->postJson('/api/mechanic/support-tickets', [])->assertStatus(403);
    }

    public function test_support_listing_summary_details_and_cross_role_isolation(): void
    {
        $this->bindSession($this->mechanicUser());

        $tktOpen = $this->makeDocSnap('tkt-open-1', [
            'id'                   => 'tkt-open-1',
            'owner_uid'            => 'uid-mech-1',
            'owner_role'           => 'Mechanic',
            'provider_id'          => 'prov-mech-1',
            'reference_no'         => 'MC-TKT-101',
            'subject'              => 'Payout verification question',
            'category'             => 'Account & Verification',
            'priority'             => 'Medium',
            'description'          => 'Need clarification on payout schedule.',
            'status'               => 'open',
            'created_at'           => '2026-12-10T10:00:00Z',
            'updated_at'           => '2026-12-10T11:00:00Z',
            'internal_admin_notes' => 'Staff only note',
        ]);

        $tktAwaiting = $this->makeDocSnap('tkt-await-1', [
            'id'          => 'tkt-await-1',
            'owner_uid'   => 'uid-mech-1',
            'owner_role'  => 'Mechanic',
            'provider_id' => 'prov-mech-1',
            'subject'     => 'Availability toggle issue',
            'category'    => 'Technical Issue',
            'priority'    => 'High',
            'description' => 'Toggle stays busy after shift.',
            'status'      => 'awaiting_response',
            'created_at'  => '2026-12-11T08:00:00Z',
            'updated_at'  => '2026-12-11T09:00:00Z',
        ]);

        $tktClosed = $this->makeDocSnap('tkt-closed-1', [
            'id'          => 'tkt-closed-1',
            'owner_uid'   => 'uid-mech-1',
            'owner_role'  => 'Mechanic',
            'provider_id' => 'prov-mech-1',
            'subject'     => 'Old resolved ticket',
            'category'    => 'Other',
            'priority'    => 'Low',
            'description' => 'Resolved and closed.',
            'status'      => 'closed',
            'closed_at'   => '2026-12-09T15:00:00Z',
            'created_at'  => '2026-12-08T10:00:00Z',
            'updated_at'  => '2026-12-09T15:00:00Z',
        ]);

        // Must be excluded even if UID matches because owner_role is Vehicle Owner
        $tktVehicleOwner = $this->makeDocSnap('tkt-vo-1', [
            'id'         => 'tkt-vo-1',
            'owner_uid'  => 'uid-mech-1',
            'owner_role' => 'Vehicle Owner',
            'subject'    => 'Customer ticket',
            'status'     => 'open',
        ]);

        $msg1 = $this->makeDocSnap('msg-1', [
            'id'          => 'msg-1',
            'sender_role' => 'admin',
            'sender_name' => 'Support Team',
            'text'        => 'We are checking your verification status.',
            'created_at'  => '2026-12-10T10:30:00Z',
        ]);

        $msgQuery = $this->createMock(Query::class);
        $msgQuery->method('limit')->willReturnSelf();
        $msgQuery->method('documents')->willReturn([$msg1]);

        $messagesCol = $this->createMock(CollectionReference::class);
        $messagesCol->method('limit')->willReturn($msgQuery);

        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn([$tktOpen, $tktAwaiting, $tktClosed, $tktVehicleOwner]);

        $ticketsCol = $this->createMock(CollectionReference::class);
        $ticketsCol->method('where')->willReturn($query);
        $ticketsCol->method('document')->willReturnCallback(function ($id) use ($tktOpen, $tktVehicleOwner, $messagesCol) {
            $ref = $this->createMock(DocumentReference::class);
            $ref->expects($this->never())->method('set');
            $ref->expects($this->never())->method('update');
            $ref->expects($this->never())->method('delete');
            $ref->method('collection')->with('messages')->willReturn($messagesCol);
            if ($id === 'tkt-open-1') $ref->method('snapshot')->willReturn($tktOpen);
            elseif ($id === 'tkt-vo-1') $ref->method('snapshot')->willReturn($tktVehicleOwner);
            else $ref->method('snapshot')->willReturn($this->makeDocSnap($id, [], false));
            return $ref;
        });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->with('support_tickets')->willReturn($ticketsCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicSupportServiceInterface::class,
            new FirebaseMechanicSupportService($firestore)
        );

        // Summary groups in_progress + awaiting_response and excludes Vehicle Owner ticket
        $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets/summary')
            ->assertStatus(200)
            ->assertJsonPath('summary.total_tickets', 3)
            ->assertJsonPath('summary.open_tickets', 1)
            ->assertJsonPath('summary.in_progress_grouped', 1)
            ->assertJsonPath('summary.closed_tickets', 1)
            ->assertJsonPath('summary.resolved_tickets', 0)
            ->assertJsonPath('summary.total_available', true);

        // List & pagination
        $listRes = $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets?limit=1');
        $listRes->assertStatus(200)
            ->assertJsonPath('total', 3)
            ->assertJsonPath('has_more', true)
            ->assertJsonCount(1, 'tickets')
            ->assertJsonPath('tickets.0.id', 'tkt-await-1')
            ->assertJsonMissingPath('tickets.0.internal_admin_notes');

        // Detail returns messages & hides internal_admin_notes
        $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets/tkt-open-1')
            ->assertStatus(200)
            ->assertJsonPath('ticket.id', 'tkt-open-1')
            ->assertJsonPath('ticket.messages.0.sender_role', 'Support Staff')
            ->assertJsonMissingPath('ticket.internal_admin_notes');

        // Cross-role Vehicle Owner ticket & missing ticket return 404
        $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets/tkt-vo-1')->assertStatus(404);
        $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets/missing')->assertStatus(404);

        // Invalid cursor returns 422
        $this->withToken('valid-token')->getJson('/api/mechanic/support-tickets?cursor=bad')->assertStatus(422);
    }

    public function test_support_ticket_creation_reply_and_closure_transactions(): void
    {
        $this->bindSession($this->mechanicUser());

        $writtenCreate = null;
        $createRef = $this->createMock(DocumentReference::class);
        $createRef->expects($this->once())
            ->method('set')
            ->willReturnCallback(function ($data) use (&$writtenCreate) {
                $writtenCreate = $data;
                return [];
            });

        $tktOpen = $this->makeDocSnap('tkt-open-1', [
            'id'          => 'tkt-open-1',
            'owner_uid'   => 'uid-mech-1',
            'owner_role'  => 'Mechanic',
            'provider_id' => 'prov-mech-1',
            'subject'     => 'Need help',
            'category'    => 'Technical Issue',
            'priority'    => 'Medium',
            'description' => 'Detailed technical description here.',
            'status'      => 'open',
            'created_at'  => '2026-12-10T10:00:00Z',
        ]);

        $tktClosed = $this->makeDocSnap('tkt-closed-1', [
            'id'          => 'tkt-closed-1',
            'owner_uid'   => 'uid-mech-1',
            'owner_role'  => 'Mechanic',
            'provider_id' => 'prov-mech-1',
            'status'      => 'closed',
        ]);

        $openRef = $this->createMock(DocumentReference::class);
        $closedRef = $this->createMock(DocumentReference::class);
        $msgSubRef = $this->createMock(DocumentReference::class);

        $msgSnap = $this->makeDocSnap('msg-new', [
            'id'          => 'msg-new',
            'sender_role' => 'mechanic',
            'sender_name' => 'Roshan Perera',
            'text'        => 'Following up with screenshot details.',
            'created_at'  => '2026-12-10T12:00:00Z',
        ]);
        $msgQuery = $this->createMock(Query::class);
        $msgQuery->method('limit')->willReturnSelf();
        $msgQuery->method('documents')->willReturn([$msgSnap]);

        $messagesCol = $this->createMock(CollectionReference::class);
        $messagesCol->method('document')->willReturn($msgSubRef);
        $messagesCol->method('limit')->willReturn($msgQuery);
        $openRef->method('collection')->with('messages')->willReturn($messagesCol);
        $closedRef->method('collection')->with('messages')->willReturn($messagesCol);

        $ticketsCol = $this->createMock(CollectionReference::class);
        $ticketsCol->method('document')->willReturnCallback(function ($id) use ($openRef, $closedRef, $createRef) {
            if ($id === 'tkt-open-1') return $openRef;
            if ($id === 'tkt-closed-1') return $closedRef;
            return $createRef;
        });

        $transaction = $this->createMock(Transaction::class);
        $transaction->method('snapshot')->willReturnCallback(function ($ref) use ($openRef, $closedRef, $tktOpen, $tktClosed) {
            if ($ref === $openRef) return $tktOpen;
            if ($ref === $closedRef) return $tktClosed;
            return $this->makeDocSnap('missing', [], false);
        });
        $transaction->expects($this->once())->method('set');
        $transaction->expects($this->exactly(2))->method('update');

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->with('support_tickets')->willReturn($ticketsCol);
        $db->method('runTransaction')->willReturnCallback(fn ($cb) => $cb($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicSupportServiceInterface::class,
            new FirebaseMechanicSupportService($firestore)
        );

        // Validation rejects unexpected fields, invalid category, short subject/description
        $this->withToken('valid-token')->postJson('/api/mechanic/support-tickets', [
            'subject'     => 'Valid Subject',
            'category'    => 'Technical Issue',
            'priority'    => 'Medium',
            'description' => 'Valid description text.',
            'owner_role'  => 'Administrator',
        ])->assertStatus(422);

        $this->withToken('valid-token')->postJson('/api/mechanic/support-tickets', [
            'subject'     => 'Hi',
            'category'    => 'BadCat',
            'priority'    => 'Medium',
            'description' => 'Valid description text.',
        ])->assertStatus(422);

        // Valid creation sets trusted Mechanic owner_role and status open
        $this->withToken('valid-token')->postJson('/api/mechanic/support-tickets', [
            'subject'     => 'Cannot update service radius',
            'category'    => 'Profile & Availability',
            'priority'    => 'High',
            'description' => 'Saving service radius in Colombo fails.',
        ])->assertStatus(201)->assertJsonPath('ticket.status', 'open');

        $this->assertSame('Mechanic', $writtenCreate['owner_role']);
        $this->assertSame('uid-mech-1', $writtenCreate['owner_uid']);
        $this->assertSame('prov-mech-1', $writtenCreate['provider_id']);

        // Reply to closed ticket returns 409; repeated closure returns 409
        $this->withToken('valid-token')->postJson('/api/mechanic/support-tickets/tkt-closed-1/reply', [
            'message' => 'Trying to reply to closed ticket.',
        ])->assertStatus(409);
        $this->withToken('valid-token')->patchJson('/api/mechanic/support-tickets/tkt-closed-1/close')->assertStatus(409);

        // Valid reply & valid closure succeed transactionally
        $this->withToken('valid-token')->postJson('/api/mechanic/support-tickets/tkt-open-1/reply', [
            'message' => 'Following up with screenshot details.',
        ])->assertStatus(200)->assertJsonPath('ticket.messages.0.sender_role', 'Mechanic');

        $this->withToken('valid-token')->patchJson('/api/mechanic/support-tickets/tkt-open-1/close')
            ->assertStatus(200)
            ->assertJsonPath('ticket.status', 'closed')
            ->assertJsonPath('ticket.closed_by_role', 'Mechanic');
    }
}
