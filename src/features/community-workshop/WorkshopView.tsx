import React, { useMemo, useState } from 'react';
import {
  Camera,
  GitBranch,
  GitFork,
  Layers,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  CharacterCategory,
  CharacterDNA,
  CommunityPreset,
  Language,
  RemixTreeNode,
  UserProfile,
} from '../../types/iconify';
import {
  CHARACTER_CATEGORIES,
  CHARACTER_PRESETS,
  getCharacterById,
} from '../character-library/registry';
import {
  ALL_DNA_TRAIT_IDS,
  createDefaultDna,
} from '../character-dna/dnaLogic';
import { CharacterDnaPanel } from '../character-dna/CharacterDnaPanel';
import { buildRemixTree, countPresetDescendants } from '../remix-tree/remixTreeLogic';
import { createCommunityPreset } from '../../lib/firestoreService';
import { CharacterEmblem } from '../../components/CharacterAvatar';

interface WorkshopViewProps {
  lang: Language;
  currentUser: UserProfile | null;
  presets: CommunityPreset[];
  onRequireSignIn: () => void;
  onPresetCreated: (preset: CommunityPreset) => void;
  onTryPresetInCamera: (preset: CommunityPreset) => void;
  onTryPresetInAiStudio: (preset: CommunityPreset) => void;
  onNotify: (msg: string) => void;
}

function RemixTreeBranch({
  node,
  lang,
  focusId,
  onSelectFocus,
  onRemix,
  onTryCamera,
}: {
  node: RemixTreeNode;
  lang: Language;
  focusId: string;
  onSelectFocus: (id: string) => void;
  onRemix: (preset: CommunityPreset) => void;
  onTryCamera: (preset: CommunityPreset) => void;
}) {
  const isFocus = node.preset.id === focusId;
  return (
    <div className={node.depth > 0 ? 'ml-5 pl-4 border-l-2 border-violet-200 dark:border-violet-800/70 mt-2.5' : ''}>
      <div
        className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
          isFocus
            ? 'border-violet-600 dark:border-violet-400 bg-violet-50/70 dark:bg-violet-950/35'
            : 'border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectFocus(node.preset.id)}
              className="text-xs font-bold text-zinc-950 dark:text-zinc-50 hover:text-violet-600 dark:hover:text-violet-400 truncate"
            >
              {node.preset.name}
            </button>
            <span className="text-[10px] font-mono-tabular text-zinc-400">v{node.preset.version}</span>
            {node.depth === 0 && (
              <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                · {lang === 'vi' ? 'Gốc' : 'Root'}
              </span>
            )}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
            @{node.preset.authorUsername} · {node.preset.usageCount}{' '}
            {lang === 'vi' ? 'lượt dùng' : 'uses'} · {node.preset.remixCount} remixes
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onTryCamera(node.preset)}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 flex items-center gap-1"
          >
            <Camera className="w-3 h-3" />
            AR
          </button>
          <button
            type="button"
            onClick={() => onRemix(node.preset)}
            className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold flex items-center gap-1"
          >
            <GitFork className="w-3 h-3" />
            Remix
          </button>
        </div>
      </div>

      {node.children.map((child) => (
        <RemixTreeBranch
          key={child.preset.id}
          node={child}
          lang={lang}
          focusId={focusId}
          onSelectFocus={onSelectFocus}
          onRemix={onRemix}
          onTryCamera={onTryCamera}
        />
      ))}
    </div>
  );
}

export function WorkshopView({
  lang,
  currentUser,
  presets,
  onRequireSignIn,
  onPresetCreated,
  onTryPresetInCamera,
  onTryPresetInAiStudio,
  onNotify,
}: WorkshopViewProps) {
  const [viewMode, setViewMode] = useState<'browse' | 'create' | 'tree'>('browse');
  const [focusTreePresetId, setFocusTreePresetId] = useState<string>('');

  // Creator / Remixer state
  const [remixParent, setRemixParent] = useState<CommunityPreset | null>(null);
  const [presetName, setPresetName] = useState('');
  const [presetDesc, setPresetDesc] = useState('');
  const [category, setCategory] = useState<CharacterCategory>('fantasy_original');
  const [baseCharId, setBaseCharId] = useState<string>('satoru-gojo');
  const basePreset = useMemo(
    () => getCharacterById(baseCharId) || CHARACTER_PRESETS[0],
    [baseCharId]
  );
  const [dna, setDna] = useState<CharacterDNA>(() => createDefaultDna(basePreset));
  const [arAssetIds, setArAssetIds] = useState<string[]>(basePreset.arAssetIds);
  const [tagsInput, setTagsInput] = useState('fusion, cosplay');
  const [saving, setSaving] = useState(false);

  const handleBaseChange = (charId: string) => {
    const found = getCharacterById(charId);
    if (!found) return;
    setBaseCharId(found.id);
    setDna(createDefaultDna(found));
    setArAssetIds(found.arAssetIds);
  };

  const startRemix = (parent: CommunityPreset) => {
    setRemixParent(parent);
    setPresetName(`${parent.name} Remix`);
    setPresetDesc(parent.description);
    setCategory(parent.category);
    setBaseCharId(parent.baseCharacterId);
    setDna(parent.dnaConfig);
    setArAssetIds(parent.arAssetIds);
    setTagsInput(parent.tags.join(', '));
    setViewMode('create');
  };

  const handlePublishPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (!presetName.trim() || saving) return;

    setSaving(true);
    try {
      const fusionMap = new Map<string, { characterId: string; characterName: string; traits: typeof ALL_DNA_TRAIT_IDS }>();
      for (const id of ALL_DNA_TRAIT_IDS) {
        const entry = dna.traits[id];
        if (entry.enabled && entry.sourceCharacterId && entry.sourceCharacterName) {
          const item = fusionMap.get(entry.sourceCharacterId) || {
            characterId: entry.sourceCharacterId,
            characterName: entry.sourceCharacterName,
            traits: [],
          };
          item.traits.push(id);
          fusionMap.set(entry.sourceCharacterId, item);
        }
      }

      const tags = tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const created = await createCommunityPreset({
        author: currentUser,
        name: presetName,
        description: presetDesc,
        category,
        baseCharacterId: basePreset.id,
        dnaConfig: { ...dna, customName: presetName.trim() },
        arAssetIds,
        fusionSources: Array.from(fusionMap.values()),
        tags,
        parentPreset: remixParent,
        existingPresets: presets,
      });

      onPresetCreated(created);
      setPresetName('');
      setPresetDesc('');
      setRemixParent(null);
      setFocusTreePresetId(created.id);
      setViewMode('browse');
      onNotify(
        lang === 'vi'
          ? 'Đã xuất bản preset lên Community Workshop!'
          : 'Published preset to Community Workshop!'
      );
    } catch {
      onNotify(
        lang === 'vi' ? 'Không thể lưu preset lúc này.' : 'Unable to publish preset right now.'
      );
    } finally {
      setSaving(false);
    }
  };

  const activeTreeId = focusTreePresetId || presets[0]?.id || '';
  const remixTree = useMemo(
    () => (activeTreeId ? buildRemixTree(presets, activeTreeId) : null),
    [presets, activeTreeId]
  );

  return (
    <section className="space-y-6" aria-labelledby="workshop-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            id="workshop-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50"
          >
            {lang === 'vi' ? 'Community Workshop & Remix Tree' : 'Community Workshop & Remix Tree'}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 max-w-2xl">
            {lang === 'vi'
              ? 'Thiết kế nhân vật nguyên bản, kết hợp Đa vũ trụ, thử ngay trên Live Camera AR và theo dõi cây phả hệ Remix.'
              : 'Design original characters, fuse multiverse traits, test live on AR Camera, and explore full Remix lineage.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('browse')}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'browse'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {lang === 'vi' ? 'Khám phá' : 'Browse'} ({presets.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setRemixParent(null);
              setViewMode('create');
            }}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'create'
                ? 'bg-violet-600 text-white shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            {lang === 'vi' ? 'Tạo Preset' : 'Create'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tree')}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'tree'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            Remix Tree
          </button>
        </div>
      </div>

      {/* BROWSE PRESETS */}
      {viewMode === 'browse' && (
        <div className="space-y-4">
          {presets.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-10 text-center space-y-4">
              <Wand2 className="w-9 h-9 mx-auto text-violet-600 dark:text-violet-400" />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                  {lang === 'vi'
                    ? 'Chưa có Community Preset nào được xuất bản'
                    : 'No Community Presets Published Yet'}
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {lang === 'vi'
                    ? 'Hãy là nhà sáng tạo đầu tiên kết hợp đặc điểm từ các nhân vật Đa vũ trụ và xuất bản preset để mọi người thử trên Live Camera AR và Remix!'
                    : 'Be the first creator to fuse Multiverse traits and publish a reusable preset for everyone to try in Live Camera AR and remix.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewMode('create')}
                className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                {lang === 'vi' ? 'Tạo Preset đầu tiên' : 'Create First Preset'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {presets.map((preset) => (
                <article
                  key={preset.id}
                  className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CharacterEmblem characterId={preset.baseCharacterId} size="md" />
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 truncate">
                            {preset.name}
                          </h3>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            @{preset.authorUsername} · v{preset.version} ·{' '}
                            {lang === 'vi' ? 'Cộng đồng tạo' : 'Community'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
                        <div>{preset.usageCount} {lang === 'vi' ? 'dùng' : 'uses'}</div>
                        <div>{preset.remixCount} remix</div>
                      </div>
                    </div>

                    {preset.description && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {preset.description}
                      </p>
                    )}

                    {preset.fusionSources.length > 1 && (
                      <div className="text-[11px] text-blue-700 dark:text-blue-400 font-medium">
                        Fusion: {preset.fusionSources.map((s) => s.characterName).join(' × ')}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => onTryPresetInCamera(preset)}
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {lang === 'vi' ? 'Thử AR' : 'Try AR'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTryPresetInAiStudio(preset)}
                      className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      AI
                    </button>
                    <button
                      type="button"
                      onClick={() => startRemix(preset)}
                      className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1"
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      Remix
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusTreePresetId(preset.id);
                        setViewMode('tree');
                      }}
                      className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-violet-700 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/30 flex items-center gap-1"
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      Tree
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CREATE / REMIX PRESET FORM */}
      {viewMode === 'create' && (
        <form
          onSubmit={handlePublishPreset}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                {remixParent
                  ? `${lang === 'vi' ? 'Remix từ' : 'Remixing'}: ${remixParent.name}`
                  : lang === 'vi'
                  ? 'Thông tin nhân vật / Preset mới'
                  : 'New Original Character / Preset'}
              </h2>
              {remixParent && (
                <button
                  type="button"
                  onClick={() => setRemixParent(null)}
                  className="text-xs text-zinc-500 hover:underline"
                >
                  {lang === 'vi' ? 'Tạo độc lập' : 'Detach remix'}
                </button>
              )}
            </div>

            {!currentUser && (
              <div className="rounded-xl bg-violet-50 dark:bg-violet-950/35 border border-violet-200 dark:border-violet-800 p-3 flex items-center justify-between gap-3 text-xs">
                <span className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300">
                  <Lock className="w-4 h-4 text-violet-600" />
                  {lang === 'vi'
                    ? 'Đăng nhập Google để xuất bản preset.'
                    : 'Sign in with Google to publish presets.'}
                </span>
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold shrink-0"
                >
                  {lang === 'vi' ? 'Đăng nhập' : 'Sign in'}
                </button>
              </div>
            )}

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                {lang === 'vi' ? 'Tên nhân vật / Preset *' : 'Character / Preset Name *'}
              </span>
              <input
                type="text"
                required
                maxLength={64}
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder={
                  lang === 'vi'
                    ? 'VD: Gojo Cổ Phục Việt, Cyberpunk Einstein...'
                    : 'e.g., Cyberpunk Einstein, Samurai Gojo...'
                }
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                {lang === 'vi' ? 'Mô tả phong cách' : 'Style Description'}
              </span>
              <textarea
                rows={3}
                maxLength={280}
                value={presetDesc}
                onChange={(e) => setPresetDesc(e.target.value)}
                placeholder={
                  lang === 'vi'
                    ? 'Mô tả ý tưởng kết hợp hoặc bối cảnh nhân vật nguyên bản của bạn...'
                    : 'Describe your original character or multiverse fusion idea...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                  {lang === 'vi' ? 'Nhân vật nền (Base)' : 'Base Character'}
                </span>
                <select
                  value={baseCharId}
                  onChange={(e) => handleBaseChange(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                >
                  {CHARACTER_PRESETS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                  {lang === 'vi' ? 'Danh mục' : 'Category'}
                </span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CharacterCategory)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                >
                  {CHARACTER_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {lang === 'vi' ? cat.labelVi : cat.labelEn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                {lang === 'vi' ? 'Thẻ khám phá (cách nhau bằng dấu phẩy)' : 'Discovery Tags (comma separated)'}
              </span>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                className="w-full min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
              />
            </label>

            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              {lang === 'vi'
                ? 'Chỉ lưu cấu hình JSON an toàn (không chứa mã JS/shader). Được gắn nhãn Cộng đồng tạo.'
                : 'Validated data-only schema (no scripts or shaders). Labeled as Community-created.'}
            </p>

            <button
              type="submit"
              disabled={!presetName.trim() || saving}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 disabled:opacity-45 text-white text-sm font-bold flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {saving
                ? lang === 'vi'
                  ? 'Đang xuất bản...'
                  : 'Publishing...'
                : lang === 'vi'
                ? 'Xuất bản Preset lên Workshop'
                : 'Publish Preset to Workshop'}
            </button>
          </div>

          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {lang === 'vi' ? 'Cấu hình Character DNA 2.0 & Multiverse Fusion' : 'Configure Character DNA 2.0 & Fusion'}
            </h2>
            <CharacterDnaPanel
              lang={lang}
              basePreset={basePreset}
              dna={dna}
              mode="ai_studio"
              onChange={(nextDna, addedAssets) => {
                setDna(nextDna);
                if (addedAssets && addedAssets.length > 0) {
                  setArAssetIds((prev) => Array.from(new Set([...prev, ...addedAssets])));
                }
              }}
              onReset={() => setArAssetIds(basePreset.arAssetIds)}
            />
          </div>
        </form>
      )}

      {/* REMIX TREE LINEAGE EXPLORER */}
      {viewMode === 'tree' && (
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                {lang === 'vi' ? 'Cây phả hệ Remix (Remix Tree)' : 'Preset Remix Lineage'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {lang === 'vi'
                  ? 'Theo dõi nguồn gốc, tác giả ban đầu và mọi nhánh sáng tạo được cộng đồng phát triển.'
                  : 'Trace original attribution, direct remixes, and multi-generation community branches.'}
              </p>
            </div>
            {remixTree && (
              <span className="text-xs font-mono-tabular font-semibold text-violet-700 dark:text-violet-300">
                {countPresetDescendants(remixTree)} {lang === 'vi' ? 'nhánh con' : 'descendants'}
              </span>
            )}
          </div>

          {remixTree ? (
            <RemixTreeBranch
              node={remixTree}
              lang={lang}
              focusId={activeTreeId}
              onSelectFocus={setFocusTreePresetId}
              onRemix={startRemix}
              onTryCamera={onTryPresetInCamera}
            />
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-8 text-center">
              {lang === 'vi'
                ? 'Chưa có chuỗi Remix nào. Hãy tạo preset đầu tiên và remix để thấy cây phả hệ hiển thị tại đây.'
                : 'No remix lineage yet. Publish a preset and remix it to visualize the family tree here.'}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
