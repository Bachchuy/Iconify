import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARACTER_PRESETS,
  buildTransformationPrompt,
  getCharacterById,
  getDailyChallengeCharacter,
} from './characters';
import {
  RateLimitAndQuotaTracker,
  applyVoteTransition,
  computeLeaderboard,
  computeVoteDistribution,
  filterAndRankPosts,
  parseSharedPostId,
  pinFocusedPost,
  sanitizeUsername,
  validateUploadMeta,
} from './iconifyLogic';
import type { PostItem } from '../types/iconify';

test('character presets preserve all 9 original iconic figures in the expanded Multiverse', () => {
  assert.ok(CHARACTER_PRESETS.length >= 28, `Expected >= 28 characters, got ${CHARACTER_PRESETS.length}`);
  const ids = CHARACTER_PRESETS.map((c) => c.id);
  for (const expected of [
    'donald-trump',
    'volodymyr-zelensky',
    'xi-jinping',
    'albert-einstein',
    'karl-marx',
    'vladimir-lenin',
    'abraham-lincoln',
    'salvador-dali',
    'charlie-chaplin',
  ]) {
    assert.ok(ids.includes(expected), `Missing character ${expected}`);
  }
});

test('transformation prompt enforces identity preservation and selected components only', () => {
  const chaplin = getCharacterById('charlie-chaplin')!;
  const promptWithHat = buildTransformationPrompt(chaplin, ['mustache', 'bowler_hat'], 'iconic');
  assert.match(promptWithHat, /Preserve the exact facial identity/i);
  assert.match(promptWithHat, /Do NOT perform face swapping/i);
  assert.match(promptWithHat, /bowler hat/i);

  const promptWithoutHat = buildTransformationPrompt(chaplin, ['mustache'], 'natural');
  assert.match(promptWithoutHat, /Do NOT add hats/i);
  assert.match(promptWithoutHat, /NATURAL/);
});

test('daily challenge selection is deterministic per date', () => {
  const a = getDailyChallengeCharacter('2026-11-30');
  const b = getDailyChallengeCharacter('2026-11-30');
  assert.equal(a.id, b.id);
});

test('vote transition prevents duplicate voting and updates counts accurately', () => {
  const initial = { very_similar: 2, somewhat_similar: 1, not_similar: 0, just_funny: 1 };
  // First vote
  const afterFirst = applyVoteTransition(initial, null, 'very_similar');
  assert.equal(afterFirst.changed, true);
  assert.equal(afterFirst.voteCounts.very_similar, 3);
  assert.equal(afterFirst.votesTotal, 5);

  // Duplicate vote on same option -> no-op
  const afterDup = applyVoteTransition(afterFirst.voteCounts, 'very_similar', 'very_similar');
  assert.equal(afterDup.changed, false);
  assert.equal(afterDup.votesTotal, 5);

  // Switch vote to just_funny -> total unchanged, old decremented, new incremented
  const afterSwitch = applyVoteTransition(afterFirst.voteCounts, 'very_similar', 'just_funny');
  assert.equal(afterSwitch.changed, true);
  assert.equal(afterSwitch.voteCounts.very_similar, 2);
  assert.equal(afterSwitch.voteCounts.just_funny, 2);
  assert.equal(afterSwitch.votesTotal, 5);
});

test('vote distribution percentages always sum to 100 when votes > 0', () => {
  const dist = computeVoteDistribution({
    very_similar: 1,
    somewhat_similar: 1,
    not_similar: 1,
    just_funny: 0,
  });
  assert.equal(dist.total, 3);
  const sum = dist.entries.reduce((s, e) => s + e.percentage, 0);
  assert.equal(sum, 100);
});

test('upload metadata validation enforces allowed MIME types and 6MB cap', () => {
  assert.deepEqual(validateUploadMeta('image/jpeg', 500_000), { valid: true });
  assert.deepEqual(validateUploadMeta('image/svg+xml', 1000), {
    valid: false,
    code: 'INVALID_TYPE',
  });
  assert.deepEqual(validateUploadMeta('image/png', 10 * 1024 * 1024), {
    valid: false,
    code: 'FILE_TOO_LARGE',
  });
});

test('rate limiter and daily quota tracker enforce limits and daily reset', () => {
  const tracker = new RateLimitAndQuotaTracker(2, 2);
  const day1 = Date.parse('2026-11-30T10:00:00Z');
  assert.deepEqual(tracker.checkCanGenerate('u1', day1), { allowed: true });
  tracker.recordAttempt('u1', day1);
  tracker.consumeQuota('u1', day1);

  tracker.recordAttempt('u1', day1 + 5_000);
  tracker.consumeQuota('u1', day1 + 5_000);

  // Quota exhausted on day 1
  const blocked = tracker.checkCanGenerate('u1', day1 + 10_000);
  assert.equal(blocked.allowed, false);
  if (!blocked.allowed) assert.equal(blocked.reason, 'QUOTA_EXCEEDED');

  // Resets next day
  const day2 = Date.parse('2026-12-01T00:05:00Z');
  assert.deepEqual(tracker.checkCanGenerate('u1', day2), { allowed: true });
});

test('feed filtering respects blocked users, following tab, and leaderboard sorting', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const mkPost = (id: string, authorId: string, characterId: string, votes: number, ageHours: number): PostItem => ({
    id,
    authorId,
    authorUsername: authorId,
    authorDisplayName: authorId,
    authorAvatarUrl: '',
    characterId,
    characterName: characterId,
    components: ['hair'],
    intensity: 'iconic',
    caption: '',
    imageUrl: '/api/media/public/a.jpg',
    includeOriginal: false,
    isAiGenerated: true,
    status: 'active',
    reactionsCount: votes,
    commentsCount: 1,
    votesTotal: votes,
    voteCounts: { very_similar: votes, somewhat_similar: 0, not_similar: 0, just_funny: 0 },
    createdAtMs: now - ageHours * 3600_000,
    updatedAtMs: now - ageHours * 3600_000,
  });

  const posts = [
    mkPost('p1', 'alice', 'albert-einstein', 20, 2),
    mkPost('p2', 'bob', 'salvador-dali', 50, 48),
    mkPost('p3', 'charlie', 'albert-einstein', 5, 1),
  ];

  const unblocked = filterAndRankPosts(posts, {
    tab: 'following',
    followingIds: new Set(['alice', 'charlie']),
    blockedUserIds: new Set(['charlie']),
    nowMs: now,
  });
  assert.deepEqual(unblocked.map((p) => p.id), ['p1']);

  const todayBoard = computeLeaderboard(posts, { period: 'today', nowMs: now });
  assert.deepEqual(todayBoard.map((p) => p.id), ['p1', 'p3']);

  assert.equal(sanitizeUsername('Nguyễn Minh Khôi!'), 'nguyen_minh_khoi');
});

test('RateLimitAndQuotaTracker reserveSlot prevents concurrent quota bypass and restores on release', () => {
  const tracker = new RateLimitAndQuotaTracker(2, 5);
  const day1 = Date.parse('2026-12-01T10:00:00Z');

  // Reserve 2 concurrent slots up to daily limit 2
  assert.deepEqual(tracker.reserveSlot('u1', day1), { allowed: true });
  assert.deepEqual(tracker.reserveSlot('u1', day1 + 10), { allowed: true });
  assert.equal(tracker.getQuota('u1', day1 + 10).remaining, 0);

  // 3rd concurrent request is blocked before either completes
  const blocked = tracker.reserveSlot('u1', day1 + 20);
  assert.equal(blocked.allowed, false);
  if (!blocked.allowed) assert.equal(blocked.reason, 'QUOTA_EXCEEDED');

  // Failure releases slot without consuming daily quota; success commits daily quota
  tracker.releaseReservation('u1');
  assert.equal(tracker.getQuota('u1', day1 + 30).used, 0);
  assert.equal(tracker.getQuota('u1', day1 + 30).remaining, 1);

  const committed = tracker.commitReservation('u1', day1 + 40);
  assert.equal(committed.used, 1);
  assert.equal(committed.remaining, 1);

  // Prune triggers when > 1000 stale entries accumulate and clears expired days
  for (let i = 0; i < 1005; i++) {
    tracker.reserveSlot(`stale-${i}`, day1);
    tracker.commitReservation(`stale-${i}`, day1);
  }
  const day2 = Date.parse('2026-12-02T01:00:00Z');
  assert.deepEqual(tracker.reserveSlot('u1', day2), { allowed: true });
  assert.equal(tracker.getQuota('u1', day2).used, 0);
});

test('parseSharedPostId and pinFocusedPost validate and prioritize shared post links', () => {
  assert.equal(parseSharedPostId('?post=post_abc123'), 'post_abc123');
  assert.equal(parseSharedPostId('?foo=1&post=demo-einstein'), 'demo-einstein');
  assert.equal(parseSharedPostId('?post=../etc/passwd'), null);
  assert.equal(parseSharedPostId('?post=<script>'), null);
  assert.equal(parseSharedPostId(''), null);
  assert.equal(parseSharedPostId(`?post=${'a'.repeat(200)}`), null);

  const mkPost = (id: string): PostItem => ({
    id,
    authorId: 'u1',
    authorUsername: 'u1',
    authorDisplayName: 'User 1',
    authorAvatarUrl: '',
    characterId: 'albert-einstein',
    characterName: 'Albert Einstein',
    components: ['hair'],
    intensity: 'iconic',
    caption: '',
    imageUrl: '/api/media/public/a.jpg',
    includeOriginal: false,
    isAiGenerated: true,
    status: 'active',
    reactionsCount: 0,
    commentsCount: 0,
    votesTotal: 0,
    voteCounts: { very_similar: 0, somewhat_similar: 0, not_similar: 0, just_funny: 0 },
    createdAtMs: 1,
    updatedAtMs: 1,
  });

  const list = [mkPost('p1'), mkPost('p2'), mkPost('p3')];
  assert.equal(pinFocusedPost(list, null), list);
  assert.equal(pinFocusedPost(list, 'missing'), list);
  const pinned = pinFocusedPost(list, 'p3');
  assert.deepEqual(pinned.map((p) => p.id), ['p3', 'p1', 'p2']);
  assert.deepEqual(list.map((p) => p.id), ['p1', 'p2', 'p3']);
});
