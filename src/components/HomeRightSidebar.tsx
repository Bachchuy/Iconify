import React from 'react';
import { Flame } from 'lucide-react';
import { getCharacterById } from '../features/character-library/registry';
import { getT } from '../utils/i18n';
import type { CharacterPreset, Language, PostItem } from '../types/iconify';
import { CharacterEmblem, UserAvatar } from './CharacterAvatar';

interface HomeRightSidebarProps {
  lang: Language;
  dailyChallenge: CharacterPreset;
  topTodayMini: PostItem[];
  onTryInCamera: (characterId: string) => void;
  onOpenExplore: () => void;
  onOpenLeaderboard: () => void;
}

const TRENDING_PRESET_IDS = [
  'satoru-gojo',
  'monkey-d-luffy',
  'vietnamese-imperial',
  'albert-einstein',
  'cyberpunk-runner',
  'salvador-dali',
] as const;

export function HomeRightSidebar({
  lang,
  dailyChallenge,
  topTodayMini,
  onTryInCamera,
  onOpenExplore,
  onOpenLeaderboard,
}: HomeRightSidebarProps) {
  const t = getT(lang);

  return (
    <aside className="hidden xl:block w-80 shrink-0 py-6">
      <div className="sticky top-6 space-y-5">
        {/* Daily Challenge Card */}
        <div className="rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 text-white p-5 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-100">
            <Flame className="w-4 h-4" />
            <span>{t.explore.dailyChallenge}</span>
          </div>
          <div>
            <h2 className="text-lg font-bold">{dailyChallenge.name}</h2>
            <p className="text-xs text-violet-100/90 mt-1">
              {lang === 'vi' ? dailyChallenge.shortTagVi : dailyChallenge.shortTagEn}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onTryInCamera(dailyChallenge.id)}
            className="w-full min-h-[40px] rounded-xl bg-white text-violet-700 hover:bg-violet-50 text-xs font-bold transition-colors"
          >
            {t.explore.tryChallenge}
          </button>
        </div>

        {/* Trending Multiverse Filters */}
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {t.explore.trendingFilters}
            </h2>
            <button
              type="button"
              onClick={onOpenExplore}
              className="text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
            >
              {lang === 'vi' ? 'Xem tất cả' : 'See all'}
            </button>
          </div>

          <ul className="space-y-1.5">
            {TRENDING_PRESET_IDS.map((id) => getCharacterById(id))
              .filter((p): p is NonNullable<typeof p> => Boolean(p))
              .map((preset) => (
                <li key={preset.id}>
                  <button
                    type="button"
                    onClick={() => onTryInCamera(preset.id)}
                    className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left hover:bg-zinc-100/80 dark:hover:bg-zinc-800/70 transition-colors"
                  >
                    <CharacterEmblem characterId={preset.id} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {preset.name}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {lang === 'vi' ? preset.shortTagVi : preset.shortTagEn}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
          </ul>
        </div>

        {/* Top Today Mini Leaderboard */}
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {t.leaderboard.topTodayWidget}
            </h2>
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
            >
              {t.nav.leaderboard}
            </button>
          </div>

          <ol className="space-y-2.5">
            {topTodayMini.map((p, idx) => (
              <li key={p.id} className="flex items-center gap-2.5">
                <span className="w-5 text-xs font-mono-tabular font-bold text-zinc-400">
                  {idx + 1}.
                </span>
                <UserAvatar src={p.authorAvatarUrl} name={p.authorDisplayName} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {p.authorDisplayName}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {p.characterName}
                  </div>
                </div>
                <span className="text-xs font-mono-tabular font-semibold text-violet-600 dark:text-violet-400">
                  {p.votesTotal}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </aside>
  );
}
