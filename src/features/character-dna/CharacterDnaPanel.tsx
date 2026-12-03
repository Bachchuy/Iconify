import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  GitMerge,
  RotateCcw,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  CharacterDNA,
  CharacterPreset,
  DnaTraitId,
  Language,
} from '../../types/iconify';
import { CHARACTER_PRESETS } from '../character-library/registry';
import {
  DNA_TRAIT_META,
  applyTraitFromCharacter,
  createDefaultDna,
  detectDnaConflicts,
  resolveDnaConflicts,
} from './dnaLogic';

interface CharacterDnaPanelProps {
  lang: Language;
  basePreset: CharacterPreset;
  dna: CharacterDNA;
  mode: 'live_ar' | 'ai_studio';
  liveTraitDisabled?: (trait: DnaTraitId) => boolean;
  disableLiveFusion?: boolean;
  disableLiveTraitText?: boolean;
  onChange: (nextDna: CharacterDNA, addedArAssets?: string[]) => void;
  onReset: () => void;
}

const FUSION_TRAITS: DnaTraitId[] = [
  'hair_shape',
  'beard',
  'mustache',
  'glasses',
  'headwear',
  'facial_markings',
  'outfit',
  'armor',
  'background',
  'visual_effects',
];

export function CharacterDnaPanel({
  lang,
  basePreset,
  dna,
  mode,
  liveTraitDisabled,
  disableLiveFusion,
  disableLiveTraitText,
  onChange,
  onReset,
}: CharacterDnaPanelProps) {
  const [subTab, setSubTab] = useState<'traits' | 'adjust' | 'fusion'>('traits');
  const [fusionCharId, setFusionCharId] = useState<string>(
    CHARACTER_PRESETS.find((c) => c.id !== basePreset.id)?.id || CHARACTER_PRESETS[0].id
  );
  const [fusionTrait, setFusionTrait] = useState<DnaTraitId>('mustache');

  const conflicts = useMemo(() => detectDnaConflicts(dna), [dna]);

  const isDisabled = (traitId: DnaTraitId) => mode === 'live_ar' && Boolean(liveTraitDisabled?.(traitId));
  const fusionDisabled = mode === 'live_ar' && Boolean(disableLiveFusion);
  const toggleTrait = (traitId: DnaTraitId) => {
    if (isDisabled(traitId)) return;
    const curr = dna.traits[traitId];
    onChange({
      ...dna,
      traits: {
        ...dna.traits,
        [traitId]: {
          ...curr,
          enabled: !curr.enabled,
          value: curr.value || basePreset.dnaDefaults[traitId]?.value || `${basePreset.name} ${traitId.replace(/_/g, ' ')}`,
        },
      },
    });
  };

  const updateTraitText = (traitId: DnaTraitId, value: string) => {
    if (isDisabled(traitId) || (mode === 'live_ar' && disableLiveTraitText)) return;
    const curr = dna.traits[traitId];
    onChange({
      ...dna,
      traits: {
        ...dna.traits,
        [traitId]: {
          ...curr,
          enabled: Boolean(value.trim()) ? true : curr.enabled,
          value,
        },
      },
    });
  };

  const handleFuseTrait = () => {
    if (fusionDisabled) return;
    const srcPreset = CHARACTER_PRESETS.find((c) => c.id === fusionCharId);
    if (!srcPreset) return;
    const nextDna = applyTraitFromCharacter(dna, fusionTrait, srcPreset);
    // Find matching AR assets from fused character if applicable
    const matchingAr = srcPreset.arAssetIds.filter((id) => {
      if (fusionTrait === 'hair_shape') return id.startsWith('hair-');
      if (fusionTrait === 'beard') return id.startsWith('beard-');
      if (fusionTrait === 'mustache') return id.startsWith('mustache-');
      if (fusionTrait === 'glasses') return id.startsWith('glasses-');
      if (fusionTrait === 'headwear') return id.startsWith('hat-') || id.startsWith('headband-');
      if (fusionTrait === 'facial_markings') return id.startsWith('markings-');
      if (fusionTrait === 'visual_effects') return id.startsWith('effect-');
      return false;
    });
    onChange(nextDna, matchingAr);
  };

  const fusedEntries = useMemo(() => {
    return DNA_TRAIT_META.filter(
      (m) =>
        dna.traits[m.id]?.enabled &&
        dna.traits[m.id]?.sourceCharacterId &&
        dna.traits[m.id]?.sourceCharacterId !== basePreset.id
    );
  }, [dna, basePreset.id]);

  return (
    <div className="space-y-3">
      {/* Sub-navigation */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-950 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('traits')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
              subTab === 'traits'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            DNA 2.0
          </button>
          <button
            type="button"
            onClick={() => setSubTab('adjust')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
              subTab === 'adjust'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            {lang === 'vi' ? 'Tinh chỉnh' : 'Tune'}
          </button>
          <button
            type="button"
            disabled={fusionDisabled}
            title={fusionDisabled ? 'Unavailable for this live renderer; use AI Cosplay' : undefined}
            onClick={() => setSubTab('fusion')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
              subTab === 'fusion'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <GitMerge className="w-3.5 h-3.5" />
            {lang === 'vi' ? 'Kết hợp' : 'Fusion'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onChange(createDefaultDna(basePreset));
            onReset();
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {lang === 'vi' ? 'Đặt lại' : 'Reset'}
        </button>
      </div>

      {/* Conflict Alert */}
      {conflicts.length > 0 && (
        <div className="rounded-xl border border-amber-300/80 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-2">
          {conflicts.map((c) => (
            <div key={c.id} className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="space-y-0.5">
                <p className="font-semibold">{lang === 'vi' ? c.messageVi : c.messageEn}</p>
                <p className="text-[11px] opacity-85">{lang === 'vi' ? c.resolutionVi : c.resolutionEn}</p>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => onChange(resolveDnaConflicts(dna))}
            className="text-xs font-semibold text-amber-800 dark:text-amber-300 underline hover:opacity-80"
          >
            {lang === 'vi' ? 'Tự động tối ưu xung đột' : 'Auto-resolve conflicts'}
          </button>
        </div>
      )}

      {/* TAB 1: 17 Independent Traits */}
      {subTab === 'traits' && (
        <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {mode === 'live_ar'
              ? lang === 'vi'
                ? 'Nhãn AR áp dụng ngay trên camera; nhãn AI áp dụng khi nhấn Nâng cấp AI.'
                : 'AR traits update live on camera; AI traits apply when you run AI Enhance.'
              : lang === 'vi'
              ? 'Bật/tắt từng đặc điểm độc lập cho AI Cosplay.'
              : 'Toggle individual character traits for AI Cosplay generation.'}
          </p>

          {DNA_TRAIT_META.map((meta) => {
            const entry = dna.traits[meta.id];
            return (
              <div
                key={meta.id}
                className={`rounded-xl border p-2.5 space-y-1.5 transition-colors ${
                  entry.enabled
                    ? 'border-violet-500/70 bg-violet-50/40 dark:bg-violet-950/25'
                    : 'border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isDisabled(meta.id)}
                    onClick={() => toggleTrait(meta.id)}
                    aria-pressed={entry.enabled}
                    className="flex items-center gap-2 text-left min-w-0 flex-1"
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        entry.enabled
                          ? 'bg-violet-600 border-violet-600 text-white'
                          : 'border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {entry.enabled && <Check className="w-3 h-3" />}
                    </span>
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {lang === 'vi' ? meta.labelVi : meta.labelEn}
                    </span>
                    {entry.sourceCharacterName && entry.sourceCharacterId !== basePreset.id && (
                      <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 truncate">
                        · {entry.sourceCharacterName}
                      </span>
                    )}
                  </button>

                  <span
                    className={`text-[10px] font-mono-tabular font-semibold shrink-0 ${
                      meta.arLiveSupported
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    {isDisabled(meta.id) ? 'Unavailable live' : meta.arLiveSupported || (mode === 'live_ar' && liveTraitDisabled) ? 'AR + AI' : 'AI only'}
                  </span>
                </div>

                {entry.enabled && (
                  <input
                    type="text"
                    value={entry.value}
                    disabled={isDisabled(meta.id) || (mode === 'live_ar' && disableLiveTraitText)}
                    onChange={(e) => updateTraitText(meta.id, e.target.value)}
                    maxLength={140}
                    placeholder={lang === 'vi' ? 'Mô tả đặc điểm...' : 'Describe trait...'}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-violet-500"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Live AR Geometry & AI Realism Controls */}
      {subTab === 'adjust' && (
        <div className="space-y-3 text-xs">
          <div className="space-y-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3">
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
              {lang === 'vi' ? 'Điều chỉnh AR trực tiếp' : 'Live AR Fit Controls'}
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>{lang === 'vi' ? 'Kích thước (Scale)' : 'Scale'}</span>
                <span className="font-mono-tabular">{Math.round(dna.arControls.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.35}
                step={0.02}
                value={dna.arControls.scale}
                onChange={(e) =>
                  onChange({
                    ...dna,
                    arControls: { ...dna.arControls, scale: Number(e.target.value) },
                  })
                }
                className="w-full accent-violet-600"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>{lang === 'vi' ? 'Vị trí dọc (Y)' : 'Vertical Offset'}</span>
                <span className="font-mono-tabular">{Math.round(dna.arControls.offsetY * 100)}%</span>
              </div>
              <input
                type="range"
                min={-0.25}
                max={0.25}
                step={0.01}
                value={dna.arControls.offsetY}
                onChange={(e) =>
                  onChange({
                    ...dna,
                    arControls: { ...dna.arControls, offsetY: Number(e.target.value) },
                  })
                }
                className="w-full accent-violet-600"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>{lang === 'vi' ? 'Góc xoay (Rotation)' : 'Rotation'}</span>
                <span className="font-mono-tabular">{dna.arControls.rotationDeg}°</span>
              </div>
              <input
                type="range"
                min={-25}
                max={25}
                step={1}
                value={dna.arControls.rotationDeg}
                onChange={(e) =>
                  onChange({
                    ...dna,
                    arControls: { ...dna.arControls, rotationDeg: Number(e.target.value) },
                  })
                }
                className="w-full accent-violet-600"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>{lang === 'vi' ? 'Độ rõ (Intensity / Opacity)' : 'AR Opacity'}</span>
                <span className="font-mono-tabular">{Math.round(dna.arControls.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={1}
                step={0.05}
                value={dna.arControls.opacity}
                onChange={(e) =>
                  onChange({
                    ...dna,
                    arControls: { ...dna.arControls, opacity: Number(e.target.value) },
                  })
                }
                className="w-full accent-violet-600"
              />
            </label>
          </div>

          <div className="space-y-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3">
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
              {lang === 'vi' ? 'Tham số AI Cosplay (Khi tạo AI)' : 'AI Enhance Parameters'}
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>{lang === 'vi' ? 'Độ chân thực (Realism)' : 'Realism'}</span>
                <span className="font-mono-tabular">{dna.aiControls.realism}/100</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={dna.aiControls.realism}
                onChange={(e) =>
                  onChange({
                    ...dna,
                    aiControls: { ...dna.aiControls, realism: Number(e.target.value) },
                  })
                }
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>{lang === 'vi' ? 'Độ cường điệu (Exaggeration)' : 'Exaggeration'}</span>
                <span className="font-mono-tabular">{dna.aiControls.exaggeration}/100</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={dna.aiControls.exaggeration}
                onChange={(e) =>
                  onChange({
                    ...dna,
                    aiControls: { ...dna.aiControls, exaggeration: Number(e.target.value) },
                  })
                }
                className="w-full accent-blue-600"
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 3: Multiverse Fusion */}
      {subTab === 'fusion' && !fusionDisabled && (
        <div className="space-y-3 text-xs">
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {lang === 'vi'
              ? 'Ghép thêm đặc điểm từ bất kỳ nhân vật nào khác trong Đa vũ trụ để tạo bản kết hợp độc nhất.'
              : 'Mix any trait from another Multiverse character onto your active look.'}
          </p>

          <div className="space-y-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                {lang === 'vi' ? 'Chọn đặc điểm muốn ghép' : 'Trait to graft'}
              </span>
              <select
                value={fusionTrait}
                onChange={(e) => setFusionTrait(e.target.value as DnaTraitId)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
              >
                {FUSION_TRAITS.map((id) => {
                  const meta = DNA_TRAIT_META.find((m) => m.id === id);
                  return (
                    <option key={id} value={id}>
                      {meta ? (lang === 'vi' ? meta.labelVi : meta.labelEn) : id}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                {lang === 'vi' ? 'Lấy từ nhân vật' : 'Source character'}
              </span>
              <select
                value={fusionCharId}
                onChange={(e) => setFusionCharId(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
              >
                {CHARACTER_PRESETS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={handleFuseTrait}
              className="w-full min-h-[38px] rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'vi' ? 'Ghép đặc điểm vào nhân vật' : 'Fuse Trait into Look'}
            </button>
          </div>

          {fusedEntries.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                {lang === 'vi' ? 'Đang kết hợp đa vũ trụ:' : 'Active Multiverse Fusion:'}
              </div>
              <ul className="space-y-1">
                {fusedEntries.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/35 text-[11px] text-blue-900 dark:text-blue-200"
                  >
                    <span>
                      <strong>{lang === 'vi' ? m.labelVi : m.labelEn}</strong> ←{' '}
                      {dna.traits[m.id].sourceCharacterName}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
