import React, { useState } from 'react';
import { Award, Flame, Heart, Sparkles, Vote } from 'lucide-react';
import type { Language, PostItem } from '../types/iconify';
import { CHARACTER_PRESETS, getDailyChallengeCharacter } from '../utils/characters';
import { computeLeaderboard } from '../utils/iconifyLogic';
import { getT } from '../utils/i18n';
import { SafeImage, UserAvatar } from './CharacterAvatar';

interface LeaderboardViewProps {
  lang: Language;
  posts: PostItem[];
  onTryFilter: (characterId: string) => void;
}

type BoardTab = 'today' | 'week' | 'character';

export function LeaderboardView({ lang, posts, onTryFilter }: LeaderboardViewProps) {
  const t = getT(lang);
  const [tab, setTab] = useState<BoardTab>('today');
  const [selectedCharId, setSelectedCharId] = useState<string>('');

  const todayKey = new Date().toISOString().slice(0, 10);
  const dailyChallenge = getDailyChallengeCharacter(todayKey);

  const ranked = computeLeaderboard(posts, {
    period: tab === 'today' ? 'today' : tab === 'week' ? 'week' : 'all',
    characterId: tab === 'character' && selectedCharId ? selectedCharId : null,
  });

  return (
    <section className="space-y-6" aria-labelledby="leaderboard-heading">
      <div>
        <h1
          id="leaderboard-heading"
          className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50"
        >
          {t.leaderboard.title}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">{t.leaderboard.subtitle}</p>
      </div>

      {/* Daily Character Challenge Banner */}
      <div className="rounded-2xl border border-violet-200/80 dark:border-violet-800/70 bg-violet-50/70 dark:bg-violet-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
            <Flame className="w-4 h-4" />
            <span>{t.explore.dailyChallenge}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{todayKey}</span>
          </div>
          <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50">
            {dailyChallenge.name}
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {lang === 'vi' ? dailyChallenge.shortTagVi : dailyChallenge.shortTagEn}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onTryFilter(dailyChallenge.id)}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {t.explore.tryChallenge}
        </button>
      </div>

      {/* Period Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'today', label: t.leaderboard.today },
            { id: 'week', label: t.leaderboard.week },
            { id: 'character', label: t.leaderboard.byCharacter },
          ] as { id: BoardTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Character Filter Strip when By Character is selected */}
      {tab === 'character' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCharId('')}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedCharId === ''
                ? 'bg-violet-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            {t.leaderboard.allCharacters}
          </button>
          {CHARACTER_PRESETS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCharId(c.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedCharId === c.id
                  ? 'bg-violet-600 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* Ranked Rows */}
      {ranked.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-10 text-center space-y-2">
          <Award className="w-8 h-8 mx-auto text-zinc-400" />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t.leaderboard.emptyPeriod}</p>
        </div>
      ) : (
        <ol className="space-y-3">
          {ranked.map((post, idx) => (
            <li
              key={post.id}
              className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4"
            >
              <div
                className={`w-9 h-9 rounded-xl font-mono-tabular font-bold text-sm flex items-center justify-center shrink-0 ${
                  idx === 0
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                    : idx === 1
                    ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                    : idx === 2
                    ? 'bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300'
                    : 'bg-zinc-100 dark:bg-zinc-950 text-zinc-500'
                }`}
              >
                {idx + 1}
              </div>

              <div className="w-16 h-20 rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-950 shrink-0">
                <SafeImage
                  src={post.imageUrl}
                  alt={post.characterName}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <UserAvatar src={post.authorAvatarUrl} name={post.authorDisplayName} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
                      {post.authorDisplayName}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {post.characterName}
                      {post.isDemo ? ` · ${t.feed.demoBadge}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs text-zinc-600 dark:text-zinc-400 font-mono-tabular pt-1">
                  <span className="flex items-center gap-1">
                    <Vote className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    {post.votesTotal}
                  </span>
                  <span className="flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-rose-500" />
                    {post.reactionsCount}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onTryFilter(post.characterId)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-violet-600/12 hover:bg-violet-600/20 dark:bg-violet-500/20 dark:hover:bg-violet-500/30 dark:border dark:border-violet-500/30 text-violet-700 dark:text-violet-200 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {t.actions.tryFilter}
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
