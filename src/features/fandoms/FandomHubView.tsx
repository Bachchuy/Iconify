import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { FandomHub, Language, PostItem } from '../../types/iconify';
import {
  FANDOM_HUBS,
  getCharactersByFandom,
  getGuessTheCharacterChallenge,
  getWeeklyEvent,
} from '../character-library/registry';
import { CharacterEmblem } from '../../components/CharacterAvatar';

interface FandomHubViewProps {
  lang: Language;
  activeHubId: string;
  posts: PostItem[];
  onSelectHub: (hubId: string) => void;
  onBackToExplore: () => void;
  onTryInCamera: (characterId: string) => void;
  onTryInAiStudio: (characterId: string) => void;
  onBrowseCharacterFeed: (characterId: string) => void;
}

export function FandomHubView({
  lang,
  activeHubId,
  posts,
  onSelectHub,
  onBackToExplore,
  onTryInCamera,
  onTryInAiStudio,
  onBrowseCharacterFeed,
}: FandomHubViewProps) {
  const hub: FandomHub = useMemo(
    () => FANDOM_HUBS.find((h) => h.id === activeHubId) || FANDOM_HUBS[0],
    [activeHubId]
  );

  const hubCharacters = useMemo(() => getCharactersByFandom(hub.id), [hub.id]);
  const hubCharIds = useMemo(() => new Set(hubCharacters.map((c) => c.id)), [hubCharacters]);
  const hubPostsCount = useMemo(
    () => posts.filter((p) => p.fandomId === hub.id || hubCharIds.has(p.characterId)).length,
    [posts, hub.id, hubCharIds]
  );

  // Interactive "Guess the Character" mini-game state
  const [roundSeed, setRoundSeed] = useState(1);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);

  const quiz = useMemo(() => getGuessTheCharacterChallenge(roundSeed), [roundSeed]);
  const todayKey = new Date().toISOString().slice(0, 10);
  const weeklyEvent = getWeeklyEvent(todayKey);

  const handleGuess = (id: string) => {
    if (pickedId) return;
    setPickedId(id);
    if (id === quiz.target.id) {
      setStreak((s) => s + 1);
    } else {
      setStreak(0);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToExplore}
          className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          {lang === 'vi' ? 'Quay lại Khám phá Đa vũ trụ' : 'Back to Multiverse Explore'}
        </button>
      </div>

      {/* Hub Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {FANDOM_HUBS.map((h) => (
          <button
            key={h.id}
            type="button"
            onClick={() => onSelectHub(h.id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              h.id === hub.id
                ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
            }`}
          >
            {lang === 'vi' ? h.nameVi : h.nameEn}
          </button>
        ))}
      </div>

      {/* Shared Hub Hero */}
      <div
        className="rounded-2xl text-white p-6 space-y-2"
        style={{
          backgroundImage: `linear-gradient(135deg, ${hub.accentFrom}, ${hub.accentTo})`,
        }}
      >
        <div className="flex flex-wrap items-center gap-2 text-xs text-white/85">
          <span>{hubCharacters.length} {lang === 'vi' ? 'nhân vật' : 'characters'}</span>
          <span>·</span>
          <span>{hubPostsCount} {lang === 'vi' ? 'bài cộng đồng' : 'community posts'}</span>
          {hub.isUnofficialFanHub && (
            <>
              <span>·</span>
              <span>
                {lang === 'vi'
                  ? 'Cộng đồng Fan-made (Không chính thức)'
                  : 'Unofficial Fan-Made Hub'}
              </span>
            </>
          )}
        </div>
        <h2 className="text-2xl font-bold">{lang === 'vi' ? hub.nameVi : hub.nameEn}</h2>
        <p className="text-sm text-white/90 max-w-2xl">
          {lang === 'vi' ? hub.taglineVi : hub.taglineEn}
        </p>
      </div>

      {/* Hub Characters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {hubCharacters.map((preset) => (
          <article
            key={preset.id}
            className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <CharacterEmblem characterId={preset.id} size="md" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
                    {preset.name}
                  </h3>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {preset.era}
                  </div>
                </div>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {lang === 'vi' ? preset.descriptionVi : preset.descriptionEn}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onTryInCamera(preset.id)}
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                {lang === 'vi' ? 'Camera AR' : 'Live AR'}
              </button>
              <button
                type="button"
                onClick={() => onTryInAiStudio(preset.id)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" />
                AI
              </button>
              <button
                type="button"
                onClick={() => onBrowseCharacterFeed(preset.id)}
                className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-zinc-500 hover:text-violet-600"
              >
                Feed
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Retention Discovery Row: Weekly Event + Guess the Character Mini-Game */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
            <Trophy className="w-4 h-4" />
            <span>{lang === 'vi' ? 'Sự kiện chủ đề tuần này' : 'Weekly Themed Event'}</span>
          </div>
          <h3 className="text-lg font-bold text-zinc-950 dark:text-zinc-50">
            {lang === 'vi' ? weeklyEvent.titleVi : weeklyEvent.titleEn}
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {lang === 'vi' ? weeklyEvent.descriptionVi : weeklyEvent.descriptionEn}
          </p>
          <button
            type="button"
            onClick={() => onTryInCamera(weeklyEvent.characterIds[0])}
            className="min-h-[40px] px-4 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5" />
            {lang === 'vi' ? 'Tham gia trên Live Camera' : 'Join on Live Camera'}
          </button>
        </div>

        {/* Guess the Character Mini-Game */}
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-violet-600 dark:text-violet-400">
              <HelpCircle className="w-4 h-4" />
              <span>{lang === 'vi' ? 'Đoán nhân vật Đa vũ trụ' : 'Guess the Character'}</span>
            </div>
            <span className="text-xs font-mono-tabular font-semibold text-zinc-500">
              Streak: {streak}
            </span>
          </div>

          <ul className="space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
            {(lang === 'vi' ? quiz.cluesVi : quiz.cluesEn).map((clue, idx) => (
              <li key={idx}>• {clue}</li>
            ))}
          </ul>

          <div className="grid grid-cols-2 gap-2">
            {quiz.options.map((opt) => {
              const isCorrect = opt.id === quiz.target.id;
              const isPicked = pickedId === opt.id;
              let btnClass =
                'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:border-violet-500';
              if (pickedId) {
                if (isCorrect) {
                  btnClass =
                    'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200';
                } else if (isPicked) {
                  btnClass =
                    'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200';
                }
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleGuess(opt.id)}
                  className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold text-left transition-colors flex items-center justify-between gap-1 ${btnClass}`}
                >
                  <span className="truncate">{opt.name}</span>
                  {pickedId && isCorrect && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>

          {pickedId && (
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => onTryInCamera(quiz.target.id)}
                className="text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline"
              >
                {lang === 'vi'
                  ? `Thử ngay ${quiz.target.name} trên Camera AR →`
                  : `Try ${quiz.target.name} on Live AR →`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickedId(null);
                  setRoundSeed((s) => s + 1);
                }}
                className="px-3 py-1.5 rounded-lg bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold"
              >
                {lang === 'vi' ? 'Câu tiếp theo' : 'Next'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
