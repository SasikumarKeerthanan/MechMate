<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\VehicleOwnerReviewServiceInterface;
use App\Services\Firebase\FirebaseVehicleOwnerReviewService;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VehicleOwnerReviewTest extends TestCase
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
                    'shop-token' => [
                        'id'              => 'shop-1',
                        'firebase_uid'    => 'uid-shop-1',
                        'name'            => 'Shop Owner',
                        'email'           => 'shop@test.local',
                        'role'            => 'Shop Owner',
                        'status'          => 'approved',
                        'approval_status' => 'approved',
                        'email_verified'  => true,
                    ],
                    default => null,
                };
            });

        $this->app->instance(AdminAuthServiceInterface::class, $mockAuth);
    }

    public function test_review_endpoints_enforce_auth_role_and_email_verification(): void
    {
        $this->bindAuthMock();

        $this->getJson('/api/vehicle-owner/reviews')->assertStatus(401);
        $this->postJson('/api/vehicle-owner/reviews', [])->assertStatus(401);
        $this->patchJson('/api/vehicle-owner/reviews/r1', [])->assertStatus(401);
        $this->deleteJson('/api/vehicle-owner/reviews/r1')->assertStatus(401);

        $this->withHeaders(['Authorization' => 'Bearer unverified-vo-token'])
            ->getJson('/api/vehicle-owner/reviews')
            ->assertStatus(403);

        $this->withHeaders(['Authorization' => 'Bearer shop-token'])
            ->getJson('/api/vehicle-owner/reviews')
            ->assertStatus(403);
    }

    public function test_deterministic_review_id_distinguishes_composite_activity_identity(): void
    {
        $bookingRevId = FirebaseVehicleOwnerReviewService::deterministicReviewId('uid-vo-1042', 'service_booking', 'shared-100');
        $requestRevId = FirebaseVehicleOwnerReviewService::deterministicReviewId('uid-vo-1042', 'mechanic_request', 'shared-100');
        $otherOwnerId = FirebaseVehicleOwnerReviewService::deterministicReviewId('uid-vo-9999', 'service_booking', 'shared-100');

        $this->assertNotSame($bookingRevId, $requestRevId);
        $this->assertNotSame($bookingRevId, $otherOwnerId);
        $this->assertStringStartsWith('rev_', $bookingRevId);
    }

    public function test_review_validation_rejects_invalid_ratings_text_and_activity_types(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerReviewServiceInterface::class);
        $mockService->expects($this->never())->method('createReview');
        $this->app->instance(VehicleOwnerReviewServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/reviews', [
                'activity_type' => 'shop_view',
                'activity_id'   => 'shop-1',
                'rating'        => 6,
                'title'         => 'Ok',
                'comment'       => 'Short',
            ])
            ->assertStatus(422);
    }

    public function test_review_crud_and_duplicate_conflict_handling(): void
    {
        $this->bindAuthMock();

        $mockService = $this->createMock(VehicleOwnerReviewServiceInterface::class);
        $mockService->method('listReviews')->willReturn([
            'items' => [[
                'id'            => 'rev_1',
                'activity_type' => 'service_booking',
                'activity_id'   => 'bk-1',
                'target_name'   => 'Auto Care',
                'rating'        => 5,
                'title'         => 'Great service',
                'comment'       => 'Very thorough inspection and timely work.',
                'status'        => 'pending',
                'provider_reply'=> null,
            ]],
            'search_coverage_note' => 'Bounded owner-scoped retrieval.',
        ]);

        $mockService->method('createReview')
            ->willReturnCallback(function (array $owner, array $payload): array {
                if ($payload['activity_id'] === 'bk-dup') {
                    throw new HttpException(409, 'A review already exists for this activity.');
                }
                if ($payload['activity_id'] === 'bk-pending') {
                    throw new HttpException(422, 'Only completed activities can be reviewed.');
                }

                return [
                    'id'            => 'rev_created',
                    'activity_type' => $payload['activity_type'],
                    'activity_id'   => $payload['activity_id'],
                    'rating'        => $payload['rating'],
                    'title'         => $payload['title'],
                    'comment'       => $payload['comment'],
                    'status'        => 'pending',
                ];
            });

        $mockService->method('updateReview')->willReturn([
            'id'     => 'rev_1',
            'rating' => 4,
            'title'  => 'Updated review title',
            'comment'=> 'Updated review comment with clear details.',
            'status' => 'pending',
        ]);

        $mockService->method('deleteReview')->willReturn(['deleted' => true]);

        $this->app->instance(VehicleOwnerReviewServiceInterface::class, $mockService);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->getJson('/api/vehicle-owner/reviews')
            ->assertStatus(200)
            ->assertJsonPath('items.0.id', 'rev_1');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/reviews', [
                'activity_type' => 'service_booking',
                'activity_id'   => 'bk-1',
                'rating'        => 5,
                'title'         => 'Great service',
                'comment'       => 'Very thorough inspection and timely work.',
            ])
            ->assertStatus(201)
            ->assertJsonPath('review.status', 'pending');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/reviews', [
                'activity_type' => 'service_booking',
                'activity_id'   => 'bk-dup',
                'rating'        => 5,
                'title'         => 'Duplicate review',
                'comment'       => 'Trying to submit a duplicate review.',
            ])
            ->assertStatus(409);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->postJson('/api/vehicle-owner/reviews', [
                'activity_type' => 'service_booking',
                'activity_id'   => 'bk-pending',
                'rating'        => 5,
                'title'         => 'Incomplete activity',
                'comment'       => 'Trying to review a pending booking.',
            ])
            ->assertStatus(422);

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->patchJson('/api/vehicle-owner/reviews/rev_1', [
                'rating'  => 4,
                'title'   => 'Updated review title',
                'comment' => 'Updated review comment with clear details.',
            ])
            ->assertStatus(200)
            ->assertJsonPath('review.status', 'pending');

        $this->withHeaders(['Authorization' => 'Bearer valid-vo-token'])
            ->deleteJson('/api/vehicle-owner/reviews/rev_1')
            ->assertStatus(200)
            ->assertJsonPath('deleted', true);
    }
}
