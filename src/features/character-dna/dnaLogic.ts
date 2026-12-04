import type {
  CharacterDNA,
  CharacterPreset,
  DnaConflict,
  DnaTraitEntry,
  DnaTraitId,
  FusionSource,
} from '../../types/iconify';

export interface DnaTraitMeta {
  id: DnaTraitId;
  group: 'face_hair' | 'accessories' | 'costume' | 'scene';
  labelVi: string;
  labelEn: string;
  arLiveSupported: boolean;
  aiSupported: boolean;
}

export const DNA_TRAIT_META: DnaTraitMeta[] = [
  { id: 'hair_shape', group: 'face_hair', labelVi: 'Kiểu tóc', labelEn: 'Hair Shape', arLiveSupported: true, aiSupported: true },
  { id: 'hair_color', group: 'face_hair', labelVi: 'Màu tóc', labelEn: 'Hair Color', arLiveSupported: true, aiSupported: true },
  { id: 'beard', group: 'face_hair', labelVi: 'Bộ râu', labelEn: 'Beard', arLiveSupported: true, aiSupported: true },
  { id: 'mustache', group: 'face_hair', labelVi: 'Ria mép', labelEn: 'Mustache', arLiveSupported: true, aiSupported: true },
  { id: 'eyebrows', group: 'face_hair', labelVi: 'Chân mày', labelEn: 'Eyebrows', arLiveSupported: false, aiSupported: true },
  { id: 'eye_color', group: 'face_hair', labelVi: 'Màu mắt (Lens)', labelEn: 'Eye Color', arLiveSupported: false, aiSupported: true },
  { id: 'makeup', group: 'face_hair', labelVi: 'Hóa trang', labelEn: 'Makeup', arLiveSupported: true, aiSupported: true },
  { id: 'facial_markings', group: 'face_hair', labelVi: 'Dấu ấn / Vệt mặt', labelEn: 'Facial Markings', arLiveSupported: true, aiSupported: true },
  { id: 'glasses', group: 'accessories', labelVi: 'Kính / Bịt mắt', labelEn: 'Glasses / Eyewear', arLiveSupported: true, aiSupported: true },
  { id: 'headwear', group: 'accessories', labelVi: 'Mũ / Băng trán', labelEn: 'Headwear', arLiveSupported: true, aiSupported: true },
  { id: 'accessories', group: 'accessories', labelVi: 'Phụ kiện (Tai/Khuyên)', labelEn: 'Accessories', arLiveSupported: true, aiSupported: true },
  { id: 'outfit', group: 'costume', labelVi: 'Trang phục', labelEn: 'Outfit', arLiveSupported: false, aiSupported: true },
  { id: 'armor', group: 'costume', labelVi: 'Áo giáp', labelEn: 'Armor', arLiveSupported: false, aiSupported: true },
  { id: 'fantasy_equipment', group: 'costume', labelVi: 'Trang bị giả tưởng', labelEn: 'Fantasy Gear', arLiveSupported: false, aiSupported: true },
  { id: 'background', group: 'scene', labelVi: 'Bối cảnh', labelEn: 'Background', arLiveSupported: false, aiSupported: true },
  { id: 'lighting', group: 'scene', labelVi: 'Ánh sáng', labelEn: 'Lighting', arLiveSupported: false, aiSupported: true },
  { id: 'visual_effects', group: 'scene', labelVi: 'Hiệu ứng hào quang', labelEn: 'Visual Effects', arLiveSupported: true, aiSupported: true },
];

export const ALL_DNA_TRAIT_IDS: DnaTraitId[] = DNA_TRAIT_META.map((m) => m.id);

export function createDefaultDna(preset: CharacterPreset): CharacterDNA {
  const traits = {} as Record<DnaTraitId, DnaTraitEntry>;
  for (const id of ALL_DNA_TRAIT_IDS) {
    const def = preset.dnaDefaults[id];
    traits[id] = {
      enabled: def ? def.enabled !== false : false,
      value: def?.value ?? '',
      sourceCharacterId: def ? preset.id : undefined,
      sourceCharacterName: def ? preset.name : undefined,
      colorHex: def?.colorHex,
      intensity: 80,
    };
  }

  return {
    baseCharacterId: preset.id,
    traits,
    arControls: {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
      opacity: 0.95,
      tintHex: '',
    },
    aiControls: {
      exaggeration: 55,
      realism: 85,
    },
  };
}

export function applyTraitFromCharacter(
  currentDna: CharacterDNA,
  traitId: DnaTraitId,
  sourcePreset: CharacterPreset
): CharacterDNA {
  const sourceDefault = sourcePreset.dnaDefaults[traitId];
  const fallbackVal =
    sourceDefault?.value ||
    (traitId === 'hair_shape' ? sourcePreset.promptTraits.hair : undefined) ||
    (traitId === 'beard' ? sourcePreset.promptTraits.beard : undefined) ||
    (traitId === 'mustache' ? sourcePreset.promptTraits.mustache : undefined) ||
    (traitId === 'outfit' ? sourcePreset.promptTraits.cosplayOutfit : undefined) ||
    (traitId === 'background' ? sourcePreset.promptTraits.cinematicScene : undefined) ||
    `${sourcePreset.name} inspired ${traitId.replace(/_/g, ' ')}`;

  return {
    ...currentDna,
    traits: {
      ...currentDna.traits,
      [traitId]: {
        enabled: true,
        value: fallbackVal,
        sourceCharacterId: sourcePreset.id,
        sourceCharacterName: sourcePreset.name,
        colorHex: sourceDefault?.colorHex ?? currentDna.traits[traitId]?.colorHex,
        intensity: currentDna.traits[traitId]?.intensity ?? 80,
      },
    },
  };
}

export function fuseCharacterDnas(
  basePreset: CharacterPreset,
  overrides: { preset: CharacterPreset; traits: DnaTraitId[] }[]
): { dna: CharacterDNA; fusionSources: FusionSource[]; arAssetIds: string[] } {
  let dna = createDefaultDna(basePreset);
  const assetSet = new Set<string>(basePreset.arAssetIds);

  for (const item of overrides) {
    for (const traitId of item.traits) {
      dna = applyTraitFromCharacter(dna, traitId, item.preset);
    }
    for (const assetId of item.preset.arAssetIds) {
      if (
        (item.traits.includes('hair_shape') && assetId.startsWith('hair-')) ||
        (item.traits.includes('beard') && assetId.startsWith('beard-')) ||
        (item.traits.includes('mustache') && assetId.startsWith('mustache-')) ||
        (item.traits.includes('glasses') && assetId.startsWith('glasses-')) ||
        (item.traits.includes('headwear') && (assetId.startsWith('hat-') || assetId.startsWith('headband-'))) ||
        (item.traits.includes('facial_markings') && assetId.startsWith('markings-')) ||
        (item.traits.includes('accessories') && assetId.startsWith('ears-')) ||
        (item.traits.includes('visual_effects') && assetId.startsWith('effect-'))
      ) {
        assetSet.add(assetId);
      }
    }
  }

  const sourcesMap = new Map<string, { name: string; traits: DnaTraitId[] }>();
  for (const id of ALL_DNA_TRAIT_IDS) {
    const entry = dna.traits[id];
    if (entry.enabled && entry.sourceCharacterId && entry.sourceCharacterName) {
      const existing = sourcesMap.get(entry.sourceCharacterId) || {
        name: entry.sourceCharacterName,
        traits: [],
      };
      existing.traits.push(id);
      sourcesMap.set(entry.sourceCharacterId, existing);
    }
  }

  const fusionSources: FusionSource[] = Array.from(sourcesMap.entries()).map(([characterId, data]) => ({
    characterId,
    characterName: data.name,
    traits: data.traits,
  }));

  return {
    dna,
    fusionSources,
    arAssetIds: Array.from(assetSet).slice(0, 6),
  };
}

export function detectDnaConflicts(dna: CharacterDNA): DnaConflict[] {
  const conflicts: DnaConflict[] = [];
  const t = dna.traits;

  // Conflict 1: Large headwear + voluminous hair
  if (t.headwear.enabled && t.hair_shape.enabled) {
    const headwearLower = t.headwear.value.toLowerCase();
    const hairLower = t.hair_shape.value.toLowerCase();
    if (
      (headwearLower.includes('helmet') ||
        headwearLower.includes('kabuto') ||
        headwearLower.includes('helm') ||
        headwearLower.includes('hood')) &&
      (hairLower.includes('wild') || hairLower.includes('spiky') || hairLower.includes('voluminous'))
    ) {
      conflicts.push({
        id: 'headwear-vs-hair',
        traits: ['headwear', 'hair_shape'],
        severity: 'warning',
        messageVi: 'Mũ giáp / mũ trùm có thể che khuất kiểu tóc dựng lớn.',
        messageEn: 'Helmet or hood headwear may obscure tall or voluminous hair.',
        resolutionVi: 'Ưu tiên mũ giáp và tự động gọn tóc phía dưới.',
        resolutionEn: 'Prioritize headwear and tuck hair naturally beneath.',
      });
    }
  }

  // Conflict 2: Blindfold eyewear + eye color
  if (t.glasses.enabled && t.eye_color.enabled) {
    const glassesLower = t.glasses.value.toLowerCase();
    if (glassesLower.includes('blindfold') || glassesLower.includes('opaque')) {
      conflicts.push({
        id: 'blindfold-vs-eyes',
        traits: ['glasses', 'eye_color'],
        severity: 'warning',
        messageVi: 'Băng bịt mắt sẽ che hoàn toàn màu mắt (lens) đã chọn.',
        messageEn: 'An opaque blindfold hides the selected eye color lens.',
        resolutionVi: 'Tắt màu mắt khi đang bật băng bịt mắt.',
        resolutionEn: 'Disable eye color while blindfold is active.',
      });
    }
  }

  // Conflict 3: Armor + Outfit both active
  if (t.armor.enabled && t.outfit.enabled) {
    conflicts.push({
      id: 'armor-vs-outfit',
      traits: ['armor', 'outfit'],
      severity: 'info',
      messageVi: 'Cả Trang phục và Áo giáp đều đang bật — AI sẽ mặc giáp bên ngoài trang phục.',
      messageEn: 'Both Outfit and Armor are active — AI will layer armor over the outfit.',
      resolutionVi: 'Giữ áo giáp làm lớp chính.',
      resolutionEn: 'Keep armor as primary outer layer.',
    });
  }

  return conflicts;
}

export function resolveDnaConflicts(dna: CharacterDNA): CharacterDNA {
  const next: CharacterDNA = {
    ...dna,
    traits: { ...dna.traits },
  };
  const conflicts = detectDnaConflicts(next);
  for (const c of conflicts) {
    if (c.id === 'blindfold-vs-eyes') {
      next.traits.eye_color = { ...next.traits.eye_color, enabled: false };
    }
    if (c.id === 'headwear-vs-hair') {
      next.traits.hair_shape = {
        ...next.traits.hair_shape,
        value: 'neatly tucked hair beneath headwear',
      };
    }
  }
  return next;
}

const UNSAFE_CODE_PATTERN = /(<script|javascript:|onerror=|onload=|eval\(|Function\(|gl_FragColor|shader)/i;
const VALID_TRAIT_SET = new Set<DnaTraitId>(ALL_DNA_TRAIT_IDS);

function sanitizeTextValue(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  if (UNSAFE_CODE_PATTERN.test(val)) {
    return '';
  }
  const cleaned = val
    .replace(/[\r\n\u0000-\u001f]+/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  if (UNSAFE_CODE_PATTERN.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeHex(val: unknown): string {
  if (typeof val !== 'string') return '';
  return /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim() : '';
}

/**
 * Strictly validates and strips community preset DNA configs so only pure
 * safe declarative configuration values are persisted (zero executable code/shaders).
 */
export function sanitizeCharacterDna(input: unknown, fallbackPreset: CharacterPreset): CharacterDNA {
  const base = createDefaultDna(fallbackPreset);
  if (!input || typeof input !== 'object') return base;
  const obj = input as Partial<CharacterDNA>;

  const traits = { ...base.traits };
  if (obj.traits && typeof obj.traits === 'object') {
    for (const id of ALL_DNA_TRAIT_IDS) {
      const raw = (obj.traits as Record<string, Partial<DnaTraitEntry> | undefined>)[id];
      if (!raw || typeof raw !== 'object') continue;
      traits[id] = {
        enabled: Boolean(raw.enabled),
        value: sanitizeTextValue(raw.value, 160),
        sourceCharacterId: sanitizeTextValue(raw.sourceCharacterId, 60) || undefined,
        sourceCharacterName: sanitizeTextValue(raw.sourceCharacterName, 80) || undefined,
        colorHex: sanitizeHex(raw.colorHex) || undefined,
        intensity: clampNum(raw.intensity, 0, 100, 80),
      };
    }
  }

  const arRaw = obj.arControls;
  const aiRaw = obj.aiControls;

  return {
    baseCharacterId: sanitizeTextValue(obj.baseCharacterId, 60) || fallbackPreset.id,
    customName: sanitizeTextValue(obj.customName, 64) || undefined,
    traits,
    arControls: {
      scale: clampNum(arRaw?.scale, 0.75, 1.35, 1),
      offsetX: clampNum(arRaw?.offsetX, -0.25, 0.25, 0),
      offsetY: clampNum(arRaw?.offsetY, -0.25, 0.25, 0),
      rotationDeg: clampNum(arRaw?.rotationDeg, -25, 25, 0),
      opacity: clampNum(arRaw?.opacity, 0.3, 1, 0.95),
      tintHex: sanitizeHex(arRaw?.tintHex),
    },
    aiControls: {
      exaggeration: clampNum(aiRaw?.exaggeration, 0, 100, 55),
      realism: clampNum(aiRaw?.realism, 0, 100, 85),
    },
  };
}

/**
 * Validates and sanitizes fusion source entries before including character names in AI prompts.
 */
export function sanitizeFusionSources(input: unknown): FusionSource[] {
  if (!Array.isArray(input)) return [];
  const sanitized: FusionSource[] = [];

  for (const item of input) {
    if (sanitized.length >= 5) break;
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<FusionSource>;

    const characterId = sanitizeTextValue(raw.characterId, 64);
    const characterName = sanitizeTextValue(raw.characterName, 80);
    if (!characterId || !/^[a-z0-9_-]+$/i.test(characterId) || !characterName) {
      continue;
    }

    const traits = Array.isArray(raw.traits)
      ? Array.from(
          new Set(raw.traits.filter((t): t is DnaTraitId => typeof t === 'string' && VALID_TRAIT_SET.has(t as DnaTraitId)))
        ).slice(0, 17)
      : [];

    sanitized.push({
      characterId,
      characterName,
      traits,
    });
  }

  return sanitized;
}
