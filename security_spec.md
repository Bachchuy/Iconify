# Iconify Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **PII Isolation**: User email addresses and blocked user lists live exclusively under `/users/{userId}/private/{docId}` and can only be read or written by the authenticated owner (`request.auth.uid == userId`). Public `/users/{userId}` documents contain zero PII.
2. **Private Generations**: Records in `/generations/{generationId}` are strictly owned by `userId == request.auth.uid`. No guest or other authenticated user may `get` or `list` another user's private generations.
3. **Post Ownership & Immutability**: Only verified authenticated users may publish posts (`authorId == request.auth.uid`). `authorId`, `imageUrl`, `characterId`, and `createdAt` are immutable after creation. Non-owners can never edit captions or delete another user's post.
4. **No Duplicate Votes or Reactions**: Vote documents use deterministic ID `{postId}_{userId}` in `/votes/{voteId}`, and reaction documents use `{postId}_{userId}` in `/reactions/{reactionId}`. Counter updates on `/posts/{postId}` require atomic batch sync verified via `existsAfter()` / `getAfter()`.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time` on creation/update.
6. **Boundary Limits & ID Hardening**: Every single-document ID matches `^[a-zA-Z0-9_\-]+$` with max length 128; every string and array field has strict size bounds.
7. **Moderation Privacy**: Reports in `/reports/{reportId}` can be created by verified signed-in users (`reporterId == request.auth.uid`, initial `status == 'open'`), and read/updated only by the reporter (read) or admin (read/update).

## 2. The Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on Post Create**: Authenticated user A creates `/posts/p1` with `authorId: "userB"`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on Post Create**: Authenticated user A creates `/posts/p1` with valid fields plus `isAdminFeatured: true`. Expected: `PERMISSION_DENIED`.
3. **Cross-User Post Edit**: Authenticated user B updates `/posts/p1` changing `caption`. Expected: `PERMISSION_DENIED`.
4. **Cross-User Post Delete**: Authenticated user B deletes `/posts/p1` owned by user A. Expected: `PERMISSION_DENIED`.
5. **Private Generation Snooping**: Guest or user B reads `/generations/g1` owned by user A. Expected: `PERMISSION_DENIED`.
6. **PII Read Leak**: User B reads `/users/userA/private/settings`. Expected: `PERMISSION_DENIED`.
7. **Duplicate Vote ID Bypass**: User A creates `/votes/randomId` instead of `/votes/{postId}_{uid}` to cast multiple votes. Expected: `PERMISSION_DENIED`.
8. **Counter Tampering Without Atomic Vote**: User A updates `/posts/p1` `votesTotal` by +50 without writing a synchronized `/votes/{postId}_{uid}` doc. Expected: `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: User A creates `/posts/p1` with backdated `createdAt: "2020-01-01T00:00:00Z"`. Expected: `PERMISSION_DENIED`.
10. **ID Poisoning**: User A writes `/posts/../../admin` or a 1.5KB document ID. Expected: `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: User A updates `/posts/p1` `caption` with a 5000-char string or boolean. Expected: `PERMISSION_DENIED`.
12. **Unverified Email Admin Spoof**: Token has `email: "khanhleo080306@gmail.com"` with `email_verified: false` attempting to resolve `/reports/r1`. Expected: `PERMISSION_DENIED`.
