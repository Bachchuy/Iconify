import React, { useState } from 'react';
import { Camera, Compass, Flame, Search, Sparkles } from 'lucide-react';
import type { CharacterCategory, Language, PostItem } from '../types/iconify';
import {
  CHARACTER_CATEGORIES,
  CHARACTER_PRESETS,
  FANDOM_HUBS,
  getDailyChallengeCharacter,
} from '../features/character-library/registry';
import { FandomHubView } from '../features/fandoms/FandomHubView';
import { getT } from '../utils/i18n';
import { CharacterEmblem, SafeImage } from './CharacterAvatar';

interface ExploreViewProps {
  lang: Language;
  posts: PostItem[];
  postCountByCharacter: Record<string, number>;
  onTryInCamera: (characterId: string) => void;
  onTryFilter: (characterId: string) => void;
  onBrowseCharacterFeed: (characterId: string) => void;
  onOpenWorkshop: () => void;
}

type CategoryFilter = 'all' | CharacterCategory;

export function ExploreView({
  lang,
  posts,
  postCountByCharacter,
  onTryInCamera,
  onTryFilter,
  onBrowseCharacterFeed,
  onOpenWorkshop,
}: ExploreViewProps) {
  const t = getT(lang);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [queryText, setQueryText] = useState('');
  const [activeHubId, setActiveHubId] = useState<string | null>(null);

  if (activeHubId) {
    return (
      <FandomHubView
        lang={lang}
        activeHubId={activeHubId}
        posts={posts}
        onSelectHub={setActiveHubId}
        onBackToExplore={() => setActiveHubId(null)}
        onTryInCamera={onTryInCamera}
        onTryInAiStudio={onTryFilter}
        onBrowseCharacterFeed={onBrowseCharacterFeed}
      />
    );
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  const dailyChallenge = getDailyChallengeCharacter(todayKey);

  const filtered = CHARACTER_PRESETS.filter((preset) => {
    if (category !== 'all' && preset.category !== category) return false;
    if (queryText.trim()) {
      const q = queryText.toLowerCase();
      const hay = `${preset.name} ${preset.shortTagVi} ${preset.shortTagEn} ${preset.descriptionVi} ${preset.descriptionEn}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <section className="space-y-6" aria-labelledby="explore-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            id="explore-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50"
          >
            {t.explore.title}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">{t.explore.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onOpenWorkshop}
          className="min-h-[40px] px-4 rounded-xl border border-violet-300 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/35 text-violet-700 dark:text-violet-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {lang === 'vi' ? 'Tạo nhân vật gốc (Workshop)' : 'Create Original (Workshop)'}
        </button>
      </div>

      {/* Daily Challenge Spotlight */}
      <div className="rounded-2xl bg-gradient-to-br from-violet-600 via-violet-700 to-blue-700 text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-100">
            <Flame className="w-4 h-4" />
            <span>{t.explore.dailyChallenge}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{todayKey}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold">{dailyChallenge.name}</h2>
          <p className="text-sm text-violet-100/90 max-w-lg">
            {lang === 'vi' ? dailyChallenge.descriptionVi : dailyChallenge.descriptionEn}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onTryInCamera(dailyChallenge.id)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-violet-700 hover:bg-violet-50 text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Camera className="w-4 h-4" />
            {t.explore.tryChallenge}
          </button>
        </div>
      </div>

      {/* Fandom Hubs Shelf */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            {lang === 'vi' ? 'Fandom Hubs & Mini-Game' : 'Fandom Hubs & Mini-Game'}
          </h2>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {FANDOM_HUBS.length} {lang === 'vi' ? 'cộng đồng' : 'hubs'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {FANDOM_HUBS.map((hub) => (
            <button
              key={hub.id}
              type="button"
              onClick={() => setActiveHubId(hub.id)}
              className="rounded-xl p-3.5 text-left text-white transition-transform hover:-translate-y-0.5 space-y-1"
              style={{
                backgroundImage: `linear-gradient(135deg, ${hub.accentFrom}, ${hub.accentTo})`,
              }}
            >
              <div className="text-xs font-bold leading-snug line-clamp-1">
                {lang === 'vi' ? hub.nameVi : hub.nameEn}
              </div>
              <div className="text-[11px] text-white/85 line-clamp-2 leading-snug">
                {lang === 'vi' ? hub.taglineVi : hub.taglineEn}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Search & 6 Category Filters */}
      <div className="flex flex-col gap-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t.feed.searchPlaceholder}
            aria-label={t.feed.searchPlaceholder}
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              category === 'all'
                ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
            }`}
          >
            {t.explore.allCategories} ({CHARACTER_PRESETS.length})
          </button>
          {CHARACTER_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                category === cat.id
                  ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
              }`}
            >
              {lang === 'vi' ? cat.labelVi : cat.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Multiverse Character Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((preset) => {
          const count = postCountByCharacter[preset.id] || 0;
          return (
            <article
              key={preset.id}
              className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 overflow-hidden flex flex-col"
            >
              {preset.previewImageUrl ? (
                <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-950 relative">
                  <SafeImage
                    src={preset.previewImageUrl}
                    alt={preset.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3.5 py-2.5 flex items-center justify-between text-[11px] text-white/90">
                    <span>{t.feed.demoBadge}</span>
                    <span className="font-mono-tabular">{preset.era}</span>
                  </div>
                </div>
              ) : (
                <div className="aspect-[4/3] w-full bg-gradient-to-br from-violet-100/70 via-zinc-50 to-blue-100/70 dark:from-violet-950/50 dark:via-zinc-900 dark:to-blue-950/50 flex flex-col items-center justify-center gap-2.5 p-5 border-b border-zinc-100 dark:border-zinc-800/80 relative overflow-hidden">
                  <CharacterEmblem
                    characterId={preset.id}
                    size="lg"
                    className="w-16 h-16 rounded-2xl shadow-2xs"
                  />
                  <div className="text-center space-y-0.5">
                    <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {lang === 'vi' ? preset.shortTagVi : preset.shortTagEn}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
                      {preset.era}
                    </div>
                  </div>
                </div>
              )}

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
                      {preset.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onBrowseCharacterFeed(preset.id)}
                      className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-violet-600 dark:hover:text-violet-400 font-mono-tabular whitespace-nowrap shrink-0"
                    >
                      {count} {lang === 'vi' ? 'bài' : 'posts'}
                    </button>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                    {lang === 'vi' ? preset.descriptionVi : preset.descriptionEn}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onTryInCamera(preset.id)}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {lang === 'vi' ? 'Camera AR' : 'Live AR'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onTryFilter(preset.id)}
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    AI
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
        {lang === 'vi'
          ? 'Lưu ý: Các phong cách Anime, Game và Điện ảnh là preset sáng tạo fan-made không chính thức, phục vụ mục đích cosplay giải trí.'
          : 'Note: Anime, Gaming, and Cinema presets are unofficial fan-made cosplay inspirations created for playful entertainment.'}
      </p>
    </section>
  );
}
