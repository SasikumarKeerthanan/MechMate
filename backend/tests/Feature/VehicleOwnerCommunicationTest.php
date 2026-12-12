<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerCommunicationServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerCommunicationService;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerCommunicationTest extends TestCase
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
                    default => null,
                };
            });

        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
    }

    public function test_communication_endpoints_enforce_auth_and_verification(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/inquiries')->assertStatus(401);
        $this->postJson('/api/vehicle-owner/inquiries', [])->assertStatus(401);
        $this->getJson('/api/vehicle-owner/support-tickets')->assertStatus(401);
        $this->postJson('/api/vehicle-owner/support-tickets', [])->assertStatus(401);

        $this->withHeaders(['Authorization' => 'Bearer unverified-vo-token'])
            ->getJson('/api/vehicle-owner/inquiries')
            ->assertStatus(403);

        $this->withHeaders(['Authorization' => 'Bearer unverified-vo-token'])
            ->getJson('/api/vehicle-owner/support-tickets')
            ->assertStatus(403);
    }

    public function test_inquiry_status_mapping_preserves_provider_statuses_and_owner_closed(): void
    {
        $this->assertSame('Pending', FirebaseVehicleOwnerCommunicationService::mapInquiryStatus(['status' => 'pending']));
        $this->assertSame('Replied', FirebaseVehicleOwnerCommunicationService::mapInquiryStatus(['status' => 'responded']));
        $this->assertSame('Replied', FirebaseVehicleOwnerCommunicationService::mapInquiryStatus(['status' => 'answered']));
        $this->assertSame('Closed', FirebaseVehicleOwnerCommunicationService::mapInquiryStatus(['status' => 'responded', 'owner_closed' => true]));
        $this->assertSame('Closed', FirebaseVehicleOwnerCommunicationService::mapInquiryStatus(['status' => 'closed']));
    }

    public function test_inquiry_and_support_ticket_validation(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerCommunicationServiceInterface::class);
        $mockService->expects($this->never())->method('createInquiry');
        $mockService->expects($this->never())->method('createSupportTicket');
        $this->app->instance(VehicleOwnerCommunicationServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/inquiries', [
                'provider_type' => 'invalid_type',
                'provider_id'   => 'shop-1',
                'subject'       => 'Hi',
                'message'       => 'No',
            ])
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/support-tickets', [
                'category'    => 'Unknown Category',
                'priority'    => 'Critical',
                'subject'     => 'No',
                'description' => 'Too short',
            ])
            ->assertStatus(422);
    }

    public function test_inquiry_and_ticket_crud_reply_and_closed_conflict_flows(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerCommunicationServiceInterface::class);
        $mockService->method('listInquiries')->willReturn([
            'items' => [[
                'id'            => 'shop:inq_1',
                'raw_id'        => 'inq_1',
                'provider_type' => 'shop',
                'provider_name' => 'Colombo Auto Parts',
                'subject'       => 'Brake pad availability',
                'status'        => 'Pending',
            ]],
            'search_coverage_note' => 'Bounded owner-scoped retrieval.',
        ]);
        $mockService->method('createInquiry')->willReturn([
            'id'            => 'shop:inq_new',
            'raw_id'        => 'inq_new',
            'provider_type' => 'shop',
            'status'        => 'Pending',
        ]);
        $mockService->method('replyToInquiry')->willReturnCallback(function ($owner, $id, $msg) {
            if ($id === 'shop:closed') {
                throw new HttpException(409, 'Cannot reply to a closed inquiry.');
            }
            return ['id' => $id, 'status' => 'Pending'];
        });
        $mockService->method('closeInquiry')->willReturn(['id' => 'shop:inq_1', 'status' => 'Closed', 'is_closed' => true]);

        $mockService->method('listSupportTickets')->willReturn([
            'items' => [[
                'id'               => 'tkt_1',
                'ticket_reference' => 'TKT-ABC123',
                'category'         => 'Technical Bug',
                'priority'         => 'Medium',
                'subject'          => 'Profile save feedback',
                'status'           => 'Open',
            ]],
            'search_coverage_note' => 'Bounded owner-scoped retrieval.',
        ]);
        $mockService->method('createSupportTicket')->willReturn([
            'id'               => 'tkt_new',
            'ticket_reference' => 'TKT-NEW123',
            'status'           => 'Open',
        ]);
        $mockService->method('replyToSupportTicket')->willReturnCallback(function ($owner, $id, $msg) {
            if ($id === 'tkt_closed') {
                throw new HttpException(409, 'Cannot reply to a closed support ticket.');
            }
            return ['id' => $id, 'status' => 'Open'];
        });
        $mockService->method('closeSupportTicket')->willReturn(['id' => 'tkt_1', 'status' => 'Closed', 'is_closed' => true]);

        $this->app->instance(VehicleOwnerCommunicationServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/inquiries')
            ->assertStatus(200)
            ->assertJsonPath('items.0.id', 'shop:inq_1');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/inquiries', [
                'provider_type' => 'shop',
                'provider_id'   => 'shop-1',
                'subject'       => 'Brake pad availability',
                'message'       => 'Do you have Toyota Axio front brake pads in stock?',
            ])
            ->assertStatus(201)
            ->assertJsonPath('inquiry.id', 'shop:inq_new');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/inquiries/shop:closed/replies', ['message' => 'Follow up'])
            ->assertStatus(409);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->patchJson('/api/vehicle-owner/inquiries/shop:inq_1/close')
            ->assertStatus(200)
            ->assertJsonPath('inquiry.is_closed', true);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/support-tickets')
            ->assertStatus(200)
            ->assertJsonPath('items.0.ticket_reference', 'TKT-ABC123');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/support-tickets', [
                'category'    => 'Technical Bug',
                'priority'    => 'Medium',
                'subject'     => 'Need assistance with vehicle lookup',
                'description' => 'Describing an issue with selecting a registered vehicle.',
            ])
            ->assertStatus(201)
            ->assertJsonPath('ticket.status', 'Open');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/support-tickets/tkt_closed/replies', ['message' => 'Hello'])
            ->assertStatus(409);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->patchJson('/api/vehicle-owner/support-tickets/tkt_1/close')
            ->assertStatus(200)
            ->assertJsonPath('ticket.is_closed', true);
    }
}
