import { ImageProviderPicker } from '../components/ImageProviderPicker';
import type { ImageProviderId, ImageProviderStatus } from '../shared/imageProviders';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Download,
  ImagePlus,
  Lock,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  CharacterCategory,
  CharacterDNA,
  CommunityPreset,
  Language,
  PostItem,
  PrivateGeneration,
  QuotaStatus,
  TransformComponent,
  TransformIntensity,
  TransformationLevel,
  UserProfile,
} from '../types/iconify';
import {
  CHARACTER_CATEGORIES,
  CHARACTER_PRESETS,
  getCharacterById,
} from '../features/character-library/registry';
import { ALL_DNA_TRAIT_IDS, createDefaultDna } from '../features/character-dna/dnaLogic';
import { CharacterDnaPanel } from '../features/character-dna/CharacterDnaPanel';
import { getT } from '../utils/i18n';
import {
  sanitizeAndStripImage,
  sanitizeDataUrlToJpeg,
  triggerImageDownload,
  type SanitizedImageResult,
} from '../utils/imageProcessing';
import {
  ApiTransformError,
  requestAiTransformation,
  uploadPrivateMedia,
  uploadPublicMedia,
} from '../lib/apiClient';
import { publishTransformationPost, savePrivateGenerationRecord } from '../lib/firestoreService';
import { CharacterEmblem, SafeImage } from './CharacterAvatar';
import { BeforeAfterSlider } from './BeforeAfterSlider';

interface TransformationStudioProps {
  lang: Language;
  initialCharacterId: string;
  initialPhotoDataUrl?: string | null;
  initialDna?: CharacterDNA | null;
  initialCommunityPreset?: CommunityPreset | null;
  currentUser: UserProfile | null;
  localGuestGeneration?: boolean;
  imageProvider: ImageProviderId;
  imageProviders: ImageProviderStatus[];
  onImageProviderChange: (id:ImageProviderId)=>void;
  quota: QuotaStatus | null;
  onQuotaChange: (q: QuotaStatus) => void;
  onRequireSignIn: () => void;
  onPostPublished: (post: PostItem) => void;
  onPrivateSaved: (gen: PrivateGeneration) => void;
  onOpenLiveCamera: (characterId: string) => void;
  onNotify: (msg: string) => void;
}

const INTENSITIES: TransformIntensity[] = ['natural', 'iconic', 'exaggerated'];
const LEVELS: { id: TransformationLevel; vi: string; en: string; descVi: string; descEn: string }[] = [
  {
    id: 1,
    vi: 'Cấp 1 · Filter Biểu tượng',
    en: 'Level 1 · Iconic Filter',
    descVi: 'Tóc, râu, ria mép & phụ kiện nhỏ — giữ nguyên áo & nền gốc',
    descEn: 'Hair, beard, mustache & small accessory — keeps clothes & background',
  },
  {
    id: 2,
    vi: 'Cấp 2 · Full Cosplay',
    en: 'Level 2 · Full Cosplay',
    descVi: 'Thêm trang phục, giáp & hóa trang cosplay chân thực',
    descEn: 'Adds cosplay outfit, armor, makeup & props while keeping your face',
  },
  {
    id: 3,
    vi: 'Cấp 3 · Điện ảnh',
    en: 'Level 3 · Cinematic',
    descVi: 'Bối cảnh sử thi, ánh sáng điện ảnh & hiệu ứng hào quang',
    descEn: 'Atmospheric scene, dramatic lighting & VFX — exact facial identity preserved',
  },
];

export function TransformationStudio({
  lang,
  initialCharacterId,
  initialPhotoDataUrl,
  initialDna,
  initialCommunityPreset,
  currentUser,
  localGuestGeneration = false,
  imageProvider,imageProviders,onImageProviderChange,
  quota,
  onQuotaChange,
  onRequireSignIn,
  onPostPublished,
  onPrivateSaved,
  onOpenLiveCamera,
  onNotify,
}: TransformationStudioProps) {
  const t = getT(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [selectedCharId, setSelectedCharId] = useState<string>(
    initialCommunityPreset?.baseCharacterId ||
      getCharacterById(initialCharacterId)?.id ||
      CHARACTER_PRESETS[0].id
  );
  const character = getCharacterById(selectedCharId) || CHARACTER_PRESETS[0];

  const [charCategory, setCharCategory] = useState<'all' | CharacterCategory>('all');
  const [charSearch, setCharSearch] = useState('');

  const [components, setComponents] = useState<TransformComponent[]>(character.defaultComponents);
  const [intensity, setIntensity] = useState<TransformIntensity>('iconic');
  const [level, setLevel] = useState<TransformationLevel>(1);
  const [dna, setDna] = useState<CharacterDNA>(
    () => initialDna || initialCommunityPreset?.dnaConfig || createDefaultDna(character)
  );
  const [showDnaEditor, setShowDnaEditor] = useState(Boolean(initialDna || initialCommunityPreset));

  const [sourceImage, setSourceImage] = useState<SanitizedImageResult | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  // Private save & Publish modal state
  const [savingPrivate, setSavingPrivate] = useState(false);
  const [savedPrivateDone, setSavedPrivateDone] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [includeOriginal, setIncludeOriginal] = useState(false);
  const [arenaOptIn, setArenaOptIn] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    if (initialCommunityPreset) {
      const base = getCharacterById(initialCommunityPreset.baseCharacterId) || CHARACTER_PRESETS[0];
      setSelectedCharId(base.id);
      setComponents(base.defaultComponents);
      setDna(initialCommunityPreset.dnaConfig);
      setShowDnaEditor(true);
      setLevel(2);
      return;
    }
    const preset = getCharacterById(initialCharacterId);
    if (preset) {
      setSelectedCharId(preset.id);
      setComponents(preset.defaultComponents);
      setDna(initialDna || createDefaultDna(preset));
    }
  }, [initialCharacterId, initialDna, initialCommunityPreset]);

  // Accept photo captured from Live Camera Studio
  useEffect(() => {
    if (!initialPhotoDataUrl) return;
    let active = true;
    fetch(initialPhotoDataUrl)
      .then((r) => r.blob())
      .then((blob) => sanitizeAndStripImage(blob))
      .then((sanitized) => {
        if (!active) return;
        setSourceImage(sanitized);
        setResultImageUrl(null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialPhotoDataUrl]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  const filteredCharacters = useMemo(() => {
    const q = charSearch.trim().toLowerCase();
    return CHARACTER_PRESETS.filter((c) => {
      if (charCategory !== 'all' && c.category !== charCategory) return false;
      if (q && !`${c.name} ${c.shortTagVi} ${c.shortTagEn}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [charCategory, charSearch]);

  const handleSelectCharacter = (charId: string) => {
    const next = getCharacterById(charId);
    if (!next) return;
    setSelectedCharId(next.id);
    setComponents(next.defaultComponents);
    setDna(createDefaultDna(next));
    setErrorCode(null);
    setErrorDetail(null);
  };

  const handleToggleComponent = (comp: TransformComponent) => {
    setComponents((prev) => {
      if (comp === 'full_style') {
        const hasHat = prev.includes('bowler_hat');
        return hasHat ? ['full_style', 'bowler_hat'] : ['full_style'];
      }
      if (comp === 'bowler_hat') {
        return prev.includes('bowler_hat')
          ? prev.filter((c) => c !== 'bowler_hat')
          : [...prev, 'bowler_hat'];
      }
      const withoutFull = prev.filter((c) => c !== 'full_style');
      if (withoutFull.includes(comp)) {
        const next = withoutFull.filter((c) => c !== comp);
        return next.filter((c) => c !== 'bowler_hat').length > 0 ? next : [comp];
      }
      return [...withoutFull, comp];
    });
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setErrorCode(null);
    setErrorDetail(null);
    try {
      const sanitized = await sanitizeAndStripImage(file);
      setSourceImage(sanitized);
      setResultImageUrl(null);
      setSavedPrivateDone(false);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'INVALID_TYPE';
      setErrorCode(code);
      setErrorDetail(null);
    }
  };

  const openCamera = async () => {
    setErrorCode(null);
    setErrorDetail(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setErrorCode('CAMERA_DENIED');
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const captureFromCamera = async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 720;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    closeCamera();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9)
    );
    if (blob) {
      const sanitized = await sanitizeAndStripImage(blob);
      setSourceImage(sanitized);
      setResultImageUrl(null);
      setSavedPrivateDone(false);
    }
  };

  const handleGenerate = async () => {
    if (!currentUser && !localGuestGeneration) {
      onRequireSignIn();
      return;
    }
    if (!sourceImage) return;

    setGenerating(true);
    setErrorCode(null);
    setErrorDetail(null);
    setSavedPrivateDone(false);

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

    try {
      const result = await requestAiTransformation({
        provider:imageProvider,
        imageBase64: sourceImage.base64,
        mimeType: sourceImage.mimeType,
        characterId: character.id,
        components,
        intensity,
        transformationLevel: level,
        dnaConfig: showDnaEditor || level > 1 || fusionMap.size > 1 ? dna : undefined,
        fusionSources: Array.from(fusionMap.values()),
      }, localGuestGeneration);
      setResultImageUrl(result.imageDataUrl);
      if (result.quota) {
        onQuotaChange(result.quota);
      }
    } catch (err) {
      if (err instanceof ApiTransformError) {
        setErrorCode(err.errorCode);
        setErrorDetail(err.message);
        if (err.quota) onQuotaChange(err.quota);
      } else {
        setErrorCode('GENERATION_FAILED');
        setErrorDetail(err instanceof Error ? err.message : null);
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!resultImageUrl) return;
    triggerImageDownload(resultImageUrl, `iconify-${character.id}-lv${level}-${Date.now()}.jpg`);
  };

  const handleSavePrivate = async () => {
    if (!currentUser || !resultImageUrl || savingPrivate) return;
    setSavingPrivate(true);
    try {
      const cleanJpeg = await sanitizeDataUrlToJpeg(resultImageUrl, 1024, 0.86);
      const privateMediaUrl = await uploadPrivateMedia(cleanJpeg);
      const gen = await savePrivateGenerationRecord({
        userId: currentUser.uid,
        characterId: character.id,
        characterName: dna.customName || character.name,
        components,
        intensity,
        imageUrl: privateMediaUrl,
      });
      setSavedPrivateDone(true);
      onPrivateSaved(gen);
      onNotify(t.actions.savedPrivate);
    } catch {
      setErrorCode('GENERATION_FAILED');
    } finally {
      setSavingPrivate(false);
    }
  };

  const handleConfirmPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !resultImageUrl || !consentChecked || publishing) return;
    setPublishing(true);
    try {
      const cleanAfter = await sanitizeDataUrlToJpeg(resultImageUrl, 1024, 0.86);
      const publicAfterUrl = await uploadPublicMedia(cleanAfter);

      let publicOriginalUrl: string | undefined;
      if (includeOriginal && sourceImage) {
        publicOriginalUrl = await uploadPublicMedia(sourceImage.dataUrl);
      }

      const published = await publishTransformationPost({
        author: currentUser,
        characterId: character.id,
        characterName: dna.customName || character.name,
        postType: includeOriginal ? 'before_after' : 'ai_cosplay',
        category: character.category,
        transformationLevel: level,
        fandomId: character.fandomId,
        presetId: initialCommunityPreset?.id,
        arenaOptIn,
        components,
        intensity,
        caption,
        imageUrl: publicAfterUrl,
        originalImageUrl: publicOriginalUrl,
        includeOriginal,
        isAiGenerated: true,
      });

      setPublishOpen(false);
      setCaption('');
      setIncludeOriginal(false);
      setArenaOptIn(false);
      setConsentChecked(false);
      onPostPublished(published);
    } catch {
      setErrorCode('GENERATION_FAILED');
    } finally {
      setPublishing(false);
    }
  };

  const resolvedErrorMessage = errorCode
    ? (errorCode.startsWith('PROVIDER_') ? errorDetail : t.errors[errorCode as keyof typeof t.errors]) || errorDetail || t.errors.GENERATION_FAILED
    : null;

  return (
    <section className="space-y-6" aria-labelledby="studio-heading">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            id="studio-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50"
          >
            {t.studio.title}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 max-w-xl">
            {t.studio.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onOpenLiveCamera(character.id)}
            className="min-h-[40px] px-3.5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold flex items-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5" />
            {lang === 'vi' ? 'Thử trên Live Camera AR' : 'Try in Live AR'}
          </button>
          {(currentUser || localGuestGeneration) && quota && (
            <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
              <span>{t.studio.quotaLabel}:</span>
              <span className="font-mono-tabular font-semibold text-violet-700 dark:text-violet-300">
                {quota.remaining}/{quota.limit}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Auth Gate Notice for Guests */}
      {!currentUser && !localGuestGeneration && (
        <div className="rounded-2xl border border-violet-200 dark:border-violet-800/70 bg-violet-50/70 dark:bg-violet-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                {t.studio.authRequiredTitle}
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
                {t.studio.authRequiredDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            {t.actions.signIn}
          </button>
        </div>
      )}

      {!currentUser && localGuestGeneration && <p className="text-xs text-amber-700 dark:text-amber-300">{lang === 'vi' ? 'Chế độ test local: tạo và tải ảnh không cần đăng nhập.' : 'Local test mode: generate and download without signing in.'}</p>}
      {/* Main 2-column Studio Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Controls */}
        <div className="xl:col-span-7 space-y-5">
          {/* Step 1: Upload or Camera */}
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{t.studio.step1}</h2>
              {sourceImage && (
                <button
                  type="button"
                  onClick={() => {
                    setSourceImage(null);
                    setResultImageUrl(null);
                  }}
                  className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
                >
                  {t.studio.changePhoto}
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              className="sr-only"
              aria-label={t.studio.uploadBtn}
            />

            {cameraOpen ? (
              <div className="space-y-3">
                <div className="relative rounded-2xl overflow-hidden bg-black aspect-[3/4] max-h-[380px] mx-auto">
                  <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                </div>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={captureFromCamera}
                    className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold flex items-center gap-2"
                  >
                    <Camera className="w-4 h-4" />
                    {t.studio.captureBtn}
                  </button>
                  <button
                    type="button"
                    onClick={closeCamera}
                    className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200"
                  >
                    {t.studio.closeCamera}
                  </button>
                </div>
              </div>
            ) : sourceImage ? (
              <div className="flex items-center gap-4">
                <img
                  src={sourceImage.dataUrl}
                  alt={t.studio.beforeLabel}
                  className="w-20 h-24 rounded-xl object-cover border border-zinc-200 dark:border-zinc-800 shrink-0"
                />
                <div className="min-w-0 space-y-1.5">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {lang === 'vi' ? 'Ảnh chân dung đã sẵn sàng' : 'Portrait photo ready'}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                    {sourceImage.width} × {sourceImage.height}px · {Math.round(sourceImage.byteSize / 1024)} KB · EXIF stripped
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200"
                    >
                      {t.studio.uploadBtn}
                    </button>
                    <button
                      type="button"
                      onClick={openCamera}
                      className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200"
                    >
                      {t.studio.cameraBtn}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileChange(e.dataTransfer.files?.[0] ?? null);
                }}
                className="rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/60 p-6 text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 mx-auto flex items-center justify-center">
                  <ImagePlus className="w-6 h-6" />
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-300">{t.studio.uploadHint}</p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-semibold flex items-center gap-2"
                  >
                    <Upload className="w-4 h-4" />
                    {t.studio.uploadBtn}
                  </button>
                  <button
                    type="button"
                    onClick={openCamera}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 text-sm font-semibold flex items-center gap-2"
                  >
                    <Camera className="w-4 h-4" />
                    {t.studio.cameraBtn}
                  </button>
                </div>
              </div>
            )}

            <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{t.studio.privacyNote}</span>
            </p>
          </div>

          {/* Step 2: Select Multiverse Character */}
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{t.studio.step2}</h2>
              <div className="relative sm:w-52">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={charSearch}
                  onChange={(e) => setCharSearch(e.target.value)}
                  placeholder={lang === 'vi' ? 'Tìm nhân vật...' : 'Search...'}
                  className="w-full min-h-[34px] pl-8 pr-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCharCategory('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  charCategory === 'all'
                    ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {t.explore.allCategories}
              </button>
              {CHARACTER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCharCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                    charCategory === cat.id
                      ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {lang === 'vi' ? cat.labelVi : cat.labelEn}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 max-h-[260px] overflow-y-auto pr-1">
              {filteredCharacters.map((preset) => {
                const active = preset.id === character.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectCharacter(preset.id)}
                    aria-pressed={active}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-violet-600 dark:border-violet-400 bg-violet-50/80 dark:bg-violet-950/35'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <CharacterEmblem characterId={preset.id} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {preset.name}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {lang === 'vi' ? preset.shortTagVi : preset.shortTagEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3 & Step 4: Transformation Levels, Components, DNA 2.0 & Intensity */}
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-5">
            {/* 3 Transformation Levels */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{t.studio.step3}</h2>
                <button
                  type="button"
                  onClick={() => setShowDnaEditor((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                    showDnaEditor
                      ? 'bg-violet-600 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  DNA 2.0 & Fusion
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {LEVELS.map((lvl) => {
                  const active = level === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setLevel(lvl.id)}
                      aria-pressed={active}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-violet-600 dark:border-violet-400 bg-violet-50/75 dark:bg-violet-950/35'
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-zinc-950 dark:text-zinc-50">
                        {lang === 'vi' ? lvl.vi : lvl.en}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {lang === 'vi' ? lvl.descVi : lvl.descEn}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Quick Component Toggles for Level 1 */}
              {level === 1 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {character.supportedComponents.map((comp) => {
                    const selected = components.includes(comp);
                    return (
                      <button
                        key={comp}
                        type="button"
                        onClick={() => handleToggleComponent(comp)}
                        aria-pressed={selected}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                          selected
                            ? 'bg-violet-600 border-violet-600 text-white'
                            : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                        {t.components[comp]}
                      </button>
                    );
                  })}
                </div>
              )}

              {showDnaEditor && (
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <CharacterDnaPanel
                    lang={lang}
                    basePreset={character}
                    dna={dna}
                    mode="ai_studio"
                    onChange={(nextDna) => setDna(nextDna)}
                    onReset={() => setDna(createDefaultDna(character))}
                  />
                </div>
              )}
            </div>

            {/* Step 4: Intensity */}
            <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{t.studio.step4}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {INTENSITIES.map((lvl) => {
                  const active = intensity === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setIntensity(lvl)}
                      aria-pressed={active}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-blue-600 dark:border-blue-400 bg-blue-50/70 dark:bg-blue-950/35'
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-zinc-950 dark:text-zinc-50">
                        {t.intensities[lvl].label}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {t.intensities[lvl].desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Error Banner */}
            {resolvedErrorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3.5 flex items-start gap-2.5 text-rose-800 dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-xs font-semibold leading-relaxed">{resolvedErrorMessage}</p>
              </div>
            )}

            <ImageProviderPicker lang={lang} value={imageProvider} providers={imageProviders} onChange={onImageProviderChange} disabled={generating}/>
            {/* Primary Generate CTA */}
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || !sourceImage}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 disabled:opacity-45 text-white text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm"
            >
              {generating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  {t.studio.generating}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {t.studio.generateBtn} (Cấp {level}) · {dna.customName || character.name}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Preview & Publish Workspace */}
        <div className="xl:col-span-5 space-y-4 xl:sticky xl:top-6">
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {lang === 'vi' ? 'Xem trước kết quả' : 'Result Preview'}
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {dna.customName || character.name}
              </span>
            </div>

            {resultImageUrl && sourceImage ? (
              <>
                <BeforeAfterSlider
                  beforeUrl={sourceImage.dataUrl}
                  afterUrl={resultImageUrl}
                  beforeLabel={t.studio.beforeLabel}
                  afterLabel={t.studio.afterLabel}
                  alt={`${character.name} transformation`}
                />

                <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.studio.aiLabel}</p>

                <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/35 rounded-xl px-3 py-2 flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  {t.studio.keepPrivateNote}
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={generating}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t.actions.regenerate}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t.actions.download}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => currentUser ? handleSavePrivate() : onRequireSignIn()}
                    disabled={savingPrivate || savedPrivateDone}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-60 text-zinc-900 dark:text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    {savedPrivateDone ? t.actions.savedPrivate : t.actions.savePrivate}
                  </button>
                  <button
                    type="button"
                    onClick={() => currentUser ? setPublishOpen(true) : onRequireSignIn()}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    {t.actions.publish}
                  </button>
                </div>
              </>
            ) : sourceImage ? (
              <div className="aspect-[3/4] max-h-[460px] rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-950 relative">
                <img
                  src={sourceImage.dataUrl}
                  alt={t.studio.beforeLabel}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-4 text-left">
                  <div className="text-xs font-semibold text-white">{t.studio.beforeLabel}</div>
                  <div className="text-[11px] text-white/80 mt-0.5">
                    {lang === 'vi' ? 'Nhấn Tạo ảnh AI để biến hóa thành ' : 'Click Generate AI Look for '}
                    {dna.customName || character.name}
                  </div>
                </div>
              </div>
            ) : character.previewImageUrl ? (
              <div className="aspect-[3/4] max-h-[460px] rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-950 relative">
                <SafeImage
                  src={character.previewImageUrl}
                  alt={character.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-4 text-left">
                  <div className="text-sm font-bold text-white">{character.name}</div>
                  <div className="text-xs text-white/85 mt-0.5">
                    {t.feed.demoBadge} · {lang === 'vi' ? character.shortTagVi : character.shortTagEn}
                  </div>
                </div>
              </div>
            ) : (
              <div className="aspect-[3/4] max-h-[460px] rounded-2xl bg-gradient-to-br from-violet-50 via-zinc-50 to-blue-50 dark:from-violet-950/40 dark:via-zinc-950 dark:to-blue-950/40 flex flex-col items-center justify-center p-6 text-center space-y-4">
                <CharacterEmblem characterId={character.id} size="lg" className="w-20 h-20" />
                <div className="space-y-1.5">
                  <p className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                    {character.name}
                  </p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-xs leading-relaxed">
                    {lang === 'vi' ? character.descriptionVi : character.descriptionEn}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit Publish Confirmation Modal */}
      {publishOpen && resultImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <h2 id="publish-modal-title" className="text-lg font-bold text-zinc-950 dark:text-zinc-50">
                {t.studio.publishModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                aria-label={t.actions.cancel}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPublish} className="space-y-4">
              <div className="flex items-center gap-4 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <img
                  src={resultImageUrl}
                  alt={character.name}
                  className="w-20 h-24 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {dna.customName || character.name}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Level {level} · {t.intensities[intensity].label}
                  </div>
                  <div className="text-[11px] text-violet-600 dark:text-violet-400">
                    {t.studio.aiLabel}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="publish-caption"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  {t.studio.captionLabel}
                </label>
                <textarea
                  id="publish-caption"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={300}
                  rows={3}
                  placeholder={t.studio.captionPlaceholder}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeOriginal}
                  onChange={(e) => setIncludeOriginal(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-violet-600"
                />
                <div className="text-xs space-y-0.5">
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {t.studio.includeOriginalLabel}
                  </div>
                  <div className="text-zinc-500 dark:text-zinc-400">{t.studio.includeOriginalHint}</div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={arenaOptIn}
                  onChange={(e) => setArenaOptIn(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-violet-600"
                />
                <span className="text-xs text-zinc-800 dark:text-zinc-200">
                  {lang === 'vi'
                    ? 'Cho phép bài đăng này tham gia Đấu trường Cosplay (Cosplay Arena)'
                    : 'Allow this post to enter Cosplay Arena blind-voting battles'}
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-violet-200 dark:border-violet-800/70 bg-violet-50/50 dark:bg-violet-950/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  required
                  className="mt-0.5 w-4 h-4 accent-violet-600"
                />
                <span className="text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {t.studio.consentCheckbox}
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={!consentChecked || publishing}
                  className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-45 text-white text-sm font-bold"
                >
                  {publishing ? t.studio.publishing : t.studio.confirmPublish}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
