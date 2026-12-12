<?php

namespace Tests\Feature;

use App\Services\Contracts\AdminAuthServiceInterface;
use App\Services\Contracts\MechanicReviewServiceInterface;
use App\Services\Firebase\FirebaseMechanicReviewService;
use Google\Cloud\Firestore\CollectionReference;
use Google\Cloud\Firestore\DocumentReference;
use Google\Cloud\Firestore\DocumentSnapshot;
use Google\Cloud\Firestore\FirestoreClient;
use Google\Cloud\Firestore\Query;
use Google\Cloud\Firestore\Transaction;
use Kreait\Firebase\Contract\Firestore;
use Tests\TestCase;

class MechanicReviewTest extends TestCase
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

    public function test_review_endpoints_enforce_auth_role_and_approval(): void
    {
        $this->getJson('/api/mechanic/reviews')->assertStatus(401);
        $this->getJson('/api/mechanic/reviews/summary')->assertStatus(401);
        $this->getJson('/api/mechanic/reviews/rev-1')->assertStatus(401);
        $this->postJson('/api/mechanic/reviews/rev-1/reply', ['reply' => 'Thank you very much!'])->assertStatus(401);

        $this->bindSession($this->mechanicUser(['role' => 'Shop Owner', 'provider_type' => 'shop']));
        $this->withToken('valid-token')->getJson('/api/mechanic/reviews')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['email_verified' => false]));
        $this->withToken('valid-token')->getJson('/api/mechanic/reviews/summary')->assertStatus(403);

        $this->bindSession($this->mechanicUser(['approval_status' => 'pending']));
        $this->withToken('valid-token')->postJson('/api/mechanic/reviews/rev-1/reply', ['reply' => 'Thank you!'])->assertStatus(403);
    }

    public function test_reviews_list_summary_details_and_privacy_filtering(): void
    {
        $this->bindSession($this->mechanicUser());

        $reqCompleted = $this->makeDocSnap('mr-comp-1', [
            'status'                => 'completed',
            'reference_no'          => 'EM-501',
            'assigned_mechanic_uid' => 'uid-mech-1',
            'assigned_mechanic_id'  => 'prov-mech-1',
            'owner_uid'             => 'uid-cust-1',
        ]);
        $reqCancelled = $this->makeDocSnap('mr-canc-1', [
            'status'                => 'cancelled',
            'assigned_mechanic_uid' => 'uid-mech-1',
        ]);

        $revValid = $this->makeDocSnap('rev-valid-1', [
            'provider_id'        => 'prov-mech-1',
            'target_type'        => 'mechanic',
            'activity_type'      => 'mechanic_request',
            'activity_id'        => 'mr-comp-1',
            'owner_uid'          => 'uid-cust-1',
            'user'               => 'Kasun Silva',
            'customer_email'     => 'kasun@secret.test',
            'contact_phone'      => '0771112222',
            'rating'             => 5,
            'title'              => 'Fast roadside repair',
            'comment'            => 'Arrived quickly and fixed the alternator.',
            'status'             => 'published',
            'flagged'            => false,
            'provider_reply'     => null,
            'created_at'         => '2026-12-10T18:45:00.500Z',
            'internal_admin_notes' => 'Confidential note',
        ]);

        $revLegacy = $this->makeDocSnap('rev-legacy-1', [
            'provider_id' => 'prov-mech-1',
            'target_type' => 'mechanic',
            'user'        => 'Nimali',
            'rating'      => 4,
            'comment'     => 'Helpful mechanic.',
            'status'      => 'published',
            'flagged'     => false,
            'provider_reply' => 'Thank you for your feedback!',
            'provider_reply_at' => '2026-12-09T10:00:00Z',
            'created_at'  => '2026-12-09T09:00:00Z',
        ]);

        // Must be excluded
        $revPending = $this->makeDocSnap('rev-pend-1', [
            'provider_id' => 'prov-mech-1', 'target_type' => 'mechanic', 'activity_type' => 'mechanic_request',
            'activity_id' => 'mr-comp-1', 'rating' => 1, 'status' => 'pending', 'flagged' => false,
        ]);
        $revFlagged = $this->makeDocSnap('rev-flag-1', [
            'provider_id' => 'prov-mech-1', 'target_type' => 'mechanic', 'activity_type' => 'mechanic_request',
            'activity_id' => 'mr-comp-1', 'rating' => 2, 'status' => 'published', 'flagged' => true,
        ]);
        $revShopTarget = $this->makeDocSnap('rev-shop-1', [
            'provider_id' => 'prov-mech-1', 'target_type' => 'shop', 'rating' => 5, 'status' => 'published', 'flagged' => false,
        ]);
        $revCancelledJob = $this->makeDocSnap('rev-canc-job', [
            'provider_id' => 'prov-mech-1', 'target_type' => 'mechanic', 'activity_type' => 'mechanic_request',
            'activity_id' => 'mr-canc-1', 'rating' => 3, 'status' => 'published', 'flagged' => false,
        ]);
        $revOtherMech = $this->makeDocSnap('rev-other-1', [
            'provider_id' => 'prov-other', 'target_type' => 'mechanic', 'rating' => 5, 'status' => 'published', 'flagged' => false,
        ]);

        $query = $this->createMock(Query::class);
        $query->method('limit')->willReturnSelf();
        $query->method('documents')->willReturn([
            $revValid, $revLegacy, $revPending, $revFlagged, $revShopTarget, $revCancelledJob, $revOtherMech,
        ]);

        $reviewsCol = $this->createMock(CollectionReference::class);
        $reviewsCol->method('where')->willReturn($query);
        $reviewsCol->method('document')->willReturnCallback(function ($id) use ($revValid, $revLegacy, $revPending, $revOtherMech) {
            $ref = $this->createMock(DocumentReference::class);
            $ref->expects($this->never())->method('set');
            $ref->expects($this->never())->method('update');
            $ref->expects($this->never())->method('delete');
            if ($id === 'rev-valid-1') $ref->method('snapshot')->willReturn($revValid);
            elseif ($id === 'rev-legacy-1') $ref->method('snapshot')->willReturn($revLegacy);
            elseif ($id === 'rev-pend-1') $ref->method('snapshot')->willReturn($revPending);
            elseif ($id === 'rev-other-1') $ref->method('snapshot')->willReturn($revOtherMech);
            else $ref->method('snapshot')->willReturn($this->makeDocSnap($id, [], false));
            return $ref;
        });

        $requestsCol = $this->createMock(CollectionReference::class);
        $requestsCol->method('document')->willReturnCallback(function ($id) use ($reqCompleted, $reqCancelled) {
            $ref = $this->createMock(DocumentReference::class);
            if ($id === 'mr-comp-1') $ref->method('snapshot')->willReturn($reqCompleted);
            elseif ($id === 'mr-canc-1') $ref->method('snapshot')->willReturn($reqCancelled);
            else $ref->method('snapshot')->willReturn($this->makeDocSnap($id, [], false));
            return $ref;
        });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->willReturnCallback(fn ($name) => $name === 'reviews' ? $reviewsCol : $requestsCol);

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicReviewServiceInterface::class,
            new FirebaseMechanicReviewService($firestore)
        );

        // Summary returns authoritative stats across the 2 eligible reviews (5 & 4 => avg 4.5)
        $this->withToken('valid-token')
            ->getJson('/api/mechanic/reviews/summary')
            ->assertStatus(200)
            ->assertJsonPath('summary.total_reviews', 2)
            ->assertJsonPath('summary.average_rating', 4.5)
            ->assertJsonPath('summary.replied_count', 1)
            ->assertJsonPath('summary.unreplied_count', 1)
            ->assertJsonPath('summary.total_available', true);

        // Paginated list & privacy allowlist
        $listRes = $this->withToken('valid-token')->getJson('/api/mechanic/reviews?limit=1');
        $listRes->assertStatus(200)
            ->assertJsonPath('total', 2)
            ->assertJsonPath('has_more', true)
            ->assertJsonCount(1, 'reviews')
            ->assertJsonPath('reviews.0.id', 'rev-valid-1')
            ->assertJsonPath('reviews.0.can_reply', true)
            ->assertJsonPath('reviews.0.job_reference', 'EM-501')
            ->assertJsonMissingPath('reviews.0.owner_uid')
            ->assertJsonMissingPath('reviews.0.customer_email')
            ->assertJsonMissingPath('reviews.0.contact_phone')
            ->assertJsonMissingPath('reviews.0.internal_admin_notes');

        // Review detail & 404 for ineligible/other provider
        $this->withToken('valid-token')->getJson('/api/mechanic/reviews/rev-valid-1')
            ->assertStatus(200)
            ->assertJsonPath('review.id', 'rev-valid-1');
        $this->withToken('valid-token')->getJson('/api/mechanic/reviews/rev-pend-1')->assertStatus(404);
        $this->withToken('valid-token')->getJson('/api/mechanic/reviews/rev-other-1')->assertStatus(404);

        // Invalid cursor returns 422
        $this->withToken('valid-token')->getJson('/api/mechanic/reviews?cursor=bad')->assertStatus(422);
    }

    public function test_provider_reply_submission_transactional_and_field_protected(): void
    {
        $this->bindSession($this->mechanicUser());

        $reqCompleted = $this->makeDocSnap('mr-comp-1', [
            'status'                => 'completed',
            'reference_no'          => 'EM-501',
            'assigned_mechanic_uid' => 'uid-mech-1',
            'owner_uid'             => 'uid-cust-1',
        ]);

        $revValid = $this->makeDocSnap('rev-valid-1', [
            'provider_id'    => 'prov-mech-1',
            'target_type'    => 'mechanic',
            'activity_type'  => 'mechanic_request',
            'activity_id'    => 'mr-comp-1',
            'owner_uid'      => 'uid-cust-1',
            'user'           => 'Kasun Silva',
            'rating'         => 5,
            'title'          => 'Fast repair',
            'comment'        => 'Great service.',
            'status'         => 'published',
            'flagged'        => false,
            'provider_reply' => null,
            'created_at'     => '2026-12-10T10:00:00Z',
        ]);

        $revLegacy = $this->makeDocSnap('rev-legacy-1', [
            'provider_id' => 'prov-mech-1',
            'target_type' => 'mechanic',
            'rating'      => 4,
            'comment'     => 'Legacy review.',
            'status'      => 'published',
            'flagged'     => false,
        ]);

        $revRefValid = $this->createMock(DocumentReference::class);
        $revRefLegacy = $this->createMock(DocumentReference::class);
        $reqRef = $this->createMock(DocumentReference::class);

        $reviewsCol = $this->createMock(CollectionReference::class);
        $reviewsCol->method('document')->willReturnCallback(function ($id) use ($revRefValid, $revRefLegacy) {
            if ($id === 'rev-valid-1') return $revRefValid;
            if ($id === 'rev-legacy-1') return $revRefLegacy;
            return $this->createMock(DocumentReference::class);
        });

        $requestsCol = $this->createMock(CollectionReference::class);
        $requestsCol->method('document')->with('mr-comp-1')->willReturn($reqRef);

        $writtenUpdates = [];
        $transaction = $this->createMock(Transaction::class);
        $transaction->method('snapshot')->willReturnCallback(function ($ref) use ($revRefValid, $revRefLegacy, $reqRef, $revValid, $revLegacy, $reqCompleted) {
            if ($ref === $revRefValid) return $revValid;
            if ($ref === $revRefLegacy) return $revLegacy;
            if ($ref === $reqRef) return $reqCompleted;
            return $this->makeDocSnap('missing', [], false);
        });
        $transaction->expects($this->once())
            ->method('update')
            ->willReturnCallback(function ($ref, $updates) use (&$writtenUpdates) {
                $writtenUpdates = $updates;
            });

        $db = $this->createMock(FirestoreClient::class);
        $db->method('collection')->willReturnCallback(fn ($name) => $name === 'reviews' ? $reviewsCol : $requestsCol);
        $db->method('runTransaction')->willReturnCallback(fn ($cb) => $cb($transaction));

        $firestore = $this->createMock(Firestore::class);
        $firestore->method('database')->willReturn($db);

        $this->app->instance(
            MechanicReviewServiceInterface::class,
            new FirebaseMechanicReviewService($firestore)
        );

        // Reject whitespace-only, short, and protected-field payloads with 422
        $this->withToken('valid-token')->postJson('/api/mechanic/reviews/rev-valid-1/reply', ['reply' => '   '])->assertStatus(422);
        $this->withToken('valid-token')->postJson('/api/mechanic/reviews/rev-valid-1/reply', ['reply' => 'Hi'])->assertStatus(422);
        $this->withToken('valid-token')->postJson('/api/mechanic/reviews/rev-valid-1/reply', [
            'reply' => 'Thank you very much!',
            'rating' => 5,
            'status' => 'published',
        ])->assertStatus(422);

        // Legacy review without verified completed job rejects reply mutation
        $this->withToken('valid-token')->postJson('/api/mechanic/reviews/rev-legacy-1/reply', [
            'reply' => 'Thank you for the legacy feedback!',
        ])->assertStatus(422);

        // Valid reply persists via transaction updating ONLY provider_reply, provider_reply_at, updated_at
        $res = $this->withToken('valid-token')->postJson('/api/mechanic/reviews/rev-valid-1/reply', [
            'reply' => 'Thank you Kasun! Safe driving ahead.',
        ]);
        $res->assertStatus(200)
            ->assertJsonPath('review.id', 'rev-valid-1')
            ->assertJsonPath('review.rating', 5)
            ->assertJsonPath('review.comment', 'Great service.')
            ->assertJsonPath('review.provider_reply.text', 'Thank you Kasun! Safe driving ahead.');

        $paths = array_column($writtenUpdates, 'path');
        sort($paths);
        $this->assertSame(['provider_reply', 'provider_reply_at', 'updated_at'], $paths);
    }
}
