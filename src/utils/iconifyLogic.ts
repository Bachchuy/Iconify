import type {
  FeedTab,
  PostItem,
  VoteCounts,
  VoteOption,
} from '../types/iconify';
import { getCharacterById } from '../features/character-library/registry';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6MB

export interface VoteDistributionEntry {
  option: VoteOption;
  count: number;
  percentage: number;
}

export function createEmptyVoteCounts(): VoteCounts {
  return {
    very_similar: 0,
    somewhat_similar: 0,
    not_similar: 0,
    just_funny: 0,
  };
}

export function computeVoteDistribution(counts: VoteCounts): {
  total: number;
  entries: VoteDistributionEntry[];
} {
  const options: VoteOption[] = [
    'very_similar',
    'somewhat_similar',
    'not_similar',
    'just_funny',
  ];
  const total = options.reduce((sum, opt) => sum + Math.max(0, counts[opt] || 0), 0);

  if (total === 0) {
    return {
      total: 0,
      entries: options.map((option) => ({ option, count: 0, percentage: 0 })),
    };
  }

  const raw = options.map((option) => {
    const count = Math.max(0, counts[option] || 0);
    const exact = (count / total) * 100;
    return {
      option,
      count,
      floor: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });

  const remaining = 100 - raw.reduce((s, r) => s + r.floor, 0);
  const byRemainder = [...raw].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < remaining; i++) {
    byRemainder[i % byRemainder.length].floor += 1;
  }

  const pctMap = new Map(byRemainder.map((r) => [r.option, r.floor]));
  return {
    total,
    entries: options.map((option) => ({
      option,
      count: Math.max(0, counts[option] || 0),
      percentage: pctMap.get(option) ?? 0,
    })),
  };
}

export function computeBlindBattlePercentages(
  votesA: number,
  votesB: number
): { pctA: number; pctB: number; total: number } {
  const a = Math.max(0, votesA || 0);
  const b = Math.max(0, votesB || 0);
  const total = a + b;
  if (total === 0) return { pctA: 50, pctB: 50, total: 0 };
  const pctA = Math.round((a / total) * 100);
  return { pctA, pctB: 100 - pctA, total };
}

export function applyVoteTransition(
  currentCounts: VoteCounts,
  previousOption: VoteOption | null,
  nextOption: VoteOption
): { voteCounts: VoteCounts; votesTotal: number; changed: boolean } {
  const next: VoteCounts = {
    very_similar: Math.max(0, currentCounts.very_similar || 0),
    somewhat_similar: Math.max(0, currentCounts.somewhat_similar || 0),
    not_similar: Math.max(0, currentCounts.not_similar || 0),
    just_funny: Math.max(0, currentCounts.just_funny || 0),
  };

  if (previousOption === nextOption) {
    const total =
      next.very_similar + next.somewhat_similar + next.not_similar + next.just_funny;
    return { voteCounts: next, votesTotal: total, changed: false };
  }

  if (previousOption && next[previousOption] > 0) {
    next[previousOption] -= 1;
  }
  next[nextOption] += 1;

  const votesTotal =
    next.very_similar + next.somewhat_similar + next.not_similar + next.just_funny;

  return { voteCounts: next, votesTotal, changed: true };
}

export function validateUploadMeta(
  mimeType: string,
  byteSize: number
): { valid: true } | { valid: false; code: 'INVALID_TYPE' | 'FILE_TOO_LARGE' | 'EMPTY_FILE' } {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return { valid: false, code: 'INVALID_TYPE' };
  }
  if (!Number.isFinite(byteSize) || byteSize <= 0) {
    return { valid: false, code: 'EMPTY_FILE' };
  }
  if (byteSize > MAX_IMAGE_BYTES) {
    return { valid: false, code: 'FILE_TOO_LARGE' };
  }
  return { valid: true };
}

export function scoreTrendingPost(post: PostItem, nowMs: number): number {
  const ageHours = Math.max(1, (nowMs - post.createdAtMs) / (1000 * 60 * 60));
  const engagement =
    post.reactionsCount * 2 +
    post.commentsCount * 3 +
    post.votesTotal * 2.5 +
    (post.voteCounts.very_similar || 0) * 1.5;
  return engagement / Math.pow(ageHours + 2, 0.85);
}

export function filterAndRankPosts(
  posts: PostItem[],
  opts: {
    tab: FeedTab;
    characterId?: string | null;
    followingIds?: Set<string>;
    blockedUserIds?: Set<string>;
    searchQuery?: string;
    nowMs?: number;
  }
): PostItem[] {
  const nowMs = opts.nowMs ?? Date.now();
  const q = (opts.searchQuery ?? '').trim().toLowerCase();

  let list = posts.filter((p) => {
    if (p.status !== 'active') return false;
    if (opts.blockedUserIds?.has(p.authorId)) return false;
    if (opts.characterId && p.characterId !== opts.characterId) return false;
    if (opts.tab === 'following' && opts.followingIds && !opts.followingIds.has(p.authorId)) {
      return false;
    }

    const effectiveCategory = p.category || getCharacterById(p.characterId)?.category;
    if (opts.tab === 'anime' && effectiveCategory !== 'anime_manga') return false;
    if (opts.tab === 'gaming' && effectiveCategory !== 'video_games') return false;
    if (opts.tab === 'historical' && effectiveCategory !== 'history_culture') return false;
    if (
      opts.tab === 'original' &&
      effectiveCategory !== 'fantasy_original' &&
      p.postType !== 'original' &&
      p.postType !== 'fusion'
    ) {
      return false;
    }
    if (opts.tab === 'presets' && !p.presetId && p.postType !== 'preset_showcase') {
      return false;
    }

    if (q) {
      const hay = `${p.characterName} ${p.caption} ${p.authorDisplayName} ${p.authorUsername}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (opts.tab === 'latest') {
    list = [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
  } else if (opts.tab === 'trending') {
    list = [...list].sort((a, b) => scoreTrendingPost(b, nowMs) - scoreTrendingPost(a, nowMs));
  } else if (opts.tab === 'for_you') {
    list = [...list].sort((a, b) => {
      const scoreA = scoreTrendingPost(a, nowMs) + (a.isDemo ? 0 : 12);
      const scoreB = scoreTrendingPost(b, nowMs) + (b.isDemo ? 0 : 12);
      return scoreB - scoreA;
    });
  } else {
    list = [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  return list;
}

export function parseSharedPostId(search: string): string | null {
  const raw = new URLSearchParams(search).get('post')?.trim() ?? '';
  return /^[a-zA-Z0-9_-]{1,128}$/.test(raw) ? raw : null;
}

export function pinFocusedPost(posts: PostItem[], focusedPostId: string | null): PostItem[] {
  if (!focusedPostId) return posts;
  const idx = posts.findIndex((p) => p.id === focusedPostId);
  if (idx <= 0) return posts;
  return [posts[idx], ...posts.slice(0, idx), ...posts.slice(idx + 1)];
}

export function computeLeaderboard(
  posts: PostItem[],
  opts: {
    period: 'today' | 'week' | 'all';
    characterId?: string | null;
    nowMs?: number;
  }
): PostItem[] {
  const nowMs = opts.nowMs ?? Date.now();
  const windowMs =
    opts.period === 'today'
      ? 24 * 60 * 60 * 1000
      : opts.period === 'week'
      ? 7 * 24 * 60 * 60 * 1000
      : Infinity;

  return posts
    .filter((p) => {
      if (p.status !== 'active') return false;
      if (opts.characterId && p.characterId !== opts.characterId) return false;
      if (Number.isFinite(windowMs) && nowMs - p.createdAtMs > windowMs) return false;
      return true;
    })
    .sort((a, b) => {
      const scoreA = a.votesTotal * 3 + a.reactionsCount * 2 + a.commentsCount;
      const scoreB = b.votesTotal * 3 + b.reactionsCount * 2 + b.commentsCount;
      return scoreB - scoreA;
    });
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_.]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
  return cleaned.length >= 2 ? cleaned : `icon_${Math.floor(1000 + Math.random() * 9000)}`;
}

export class RateLimitAndQuotaTracker {
  private dailyUsage = new Map<string, { dateKey: string; count: number }>();
  private recentRequests = new Map<string, number[]>();
  private inFlight = new Map<string, number>();

  constructor(
    private readonly dailyLimit: number,
    private readonly maxPerMinute: number
  ) {}

  private getDateKey(nowMs: number): string {
    return new Date(nowMs).toISOString().slice(0, 10);
  }

  private pruneStale(nowMs: number) {
    if (
      this.dailyUsage.size <= 1000 &&
      this.recentRequests.size <= 1000 &&
      this.inFlight.size <= 1000
    ) {
      return;
    }

    const today = this.getDateKey(nowMs);
    for (const [uid, entry] of this.dailyUsage) {
      if (entry.dateKey !== today) {
        this.dailyUsage.delete(uid);
      }
    }

    const windowStart = nowMs - 60_000;
    for (const [uid, timestamps] of this.recentRequests) {
      const active = timestamps.filter((t) => t > windowStart);
      if (active.length === 0) {
        this.recentRequests.delete(uid);
      } else {
        this.recentRequests.set(uid, active);
      }
    }

    for (const [uid, count] of this.inFlight) {
      if (count <= 0) {
        this.inFlight.delete(uid);
      }
    }
  }

  getQuota(uid: string, nowMs = Date.now()) {
    const dateKey = this.getDateKey(nowMs);
    const entry = this.dailyUsage.get(uid);
    const used = entry && entry.dateKey === dateKey ? entry.count : 0;
    const pending = Math.max(0, this.inFlight.get(uid) ?? 0);
    return {
      used,
      limit: this.dailyLimit,
      remaining: Math.max(0, this.dailyLimit - used - pending),
      resetDate: dateKey,
    };
  }

  checkCanGenerate(
    uid: string,
    nowMs = Date.now()
  ): { allowed: true } | { allowed: false; reason: 'RATE_LIMITED' | 'QUOTA_EXCEEDED'; retryAfterSec?: number } {
    const quota = this.getQuota(uid, nowMs);
    if (quota.remaining <= 0) {
      return { allowed: false, reason: 'QUOTA_EXCEEDED' };
    }

    const windowStart = nowMs - 60_000;
    const timestamps = (this.recentRequests.get(uid) ?? []).filter((t) => t > windowStart);
    this.recentRequests.set(uid, timestamps);

    if (timestamps.length >= this.maxPerMinute) {
      const oldest = timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000));
      return { allowed: false, reason: 'RATE_LIMITED', retryAfterSec };
    }

    return { allowed: true };
  }

  recordAttempt(uid: string, nowMs = Date.now()) {
    const windowStart = nowMs - 60_000;
    const timestamps = (this.recentRequests.get(uid) ?? []).filter((t) => t > windowStart);
    timestamps.push(nowMs);
    this.recentRequests.set(uid, timestamps);
  }

  consumeQuota(uid: string, nowMs = Date.now()) {
    const dateKey = this.getDateKey(nowMs);
    const current = this.dailyUsage.get(uid);
    const nextCount = current && current.dateKey === dateKey ? current.count + 1 : 1;
    this.dailyUsage.set(uid, { dateKey, count: nextCount });
    return this.getQuota(uid, nowMs);
  }

  /**
   * Atomically reserves both a per-minute rate-limit slot and an in-flight daily quota slot.
   * Prevents concurrent requests from bypassing the daily quota before completion.
   */
  reserveSlot(
    uid: string,
    nowMs = Date.now()
  ): { allowed: true } | { allowed: false; reason: 'RATE_LIMITED' | 'QUOTA_EXCEEDED'; retryAfterSec?: number } {
    this.pruneStale(nowMs);
    const gate = this.checkCanGenerate(uid, nowMs);
    if (!gate.allowed) {
      return gate;
    }
    this.recordAttempt(uid, nowMs);
    this.inFlight.set(uid, (this.inFlight.get(uid) ?? 0) + 1);
    return { allowed: true };
  }

  /** Converts a reserved in-flight slot into committed daily usage on success. */
  commitReservation(uid: string, nowMs = Date.now()) {
    this.releaseReservation(uid);
    return this.consumeQuota(uid, nowMs);
  }

  /** Releases a reserved in-flight slot without consuming daily quota on failure or refusal. */
  releaseReservation(uid: string) {
    const current = this.inFlight.get(uid) ?? 0;
    if (current <= 1) {
      this.inFlight.delete(uid);
    } else {
      this.inFlight.set(uid, current - 1);
    }
  }
}
