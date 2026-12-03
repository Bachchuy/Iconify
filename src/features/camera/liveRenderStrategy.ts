/** Production live routing; laboratory GLB experiments do not override these routes. */
export type LiveRenderStrategy = 'real_person_beard' | 'real_person_beard_hair' | 'anime_hybrid' | 'legacy_fallback';

const REAL_HAIR_IDS = new Set(['volodymyr-zelensky', 'albert-einstein', 'donald-trump', 'karl-marx']);

export function resolveLiveRenderStrategy(characterId: string): LiveRenderStrategy {
  if (characterId === 'satoru-gojo') return 'anime_hybrid';
  if (REAL_HAIR_IDS.has(characterId)) return 'real_person_beard_hair';
  return 'legacy_fallback';
}
export function usesPhotorealVolume(characterId:string):boolean {
  return characterId === 'albert-einstein' || characterId === 'karl-marx';
}
export function allowsLive3d(characterId: string): boolean {
  return resolveLiveRenderStrategy(characterId) === 'legacy_fallback';
}
export function resolveStudioLiveRenderer(characterId: string, preference: 'legacy' | 'native-v2', nativeUnavailable = false): 'legacy' | 'native-v2' {
  const strategy = resolveLiveRenderStrategy(characterId);
  if (strategy === 'anime_hybrid' || usesPhotorealVolume(characterId) || nativeUnavailable) return 'legacy';
  if (strategy === 'real_person_beard_hair' || strategy === 'real_person_beard') return 'native-v2';
  return preference;
}

/** Fixed per-character native effects: arbitrary accessory or beard fusion is not supported. */
export function realPersonTraitSupported(id: string, trait: string): boolean {
  if (usesPhotorealVolume(id) && trait === 'hair_shape') return true;
  if (trait === 'hair_color') return REAL_HAIR_IDS.has(id) && !usesPhotorealVolume(id);
  if (id === 'albert-einstein') return trait === 'mustache';
  if (id === 'volodymyr-zelensky' || id === 'karl-marx') return trait === 'beard';
  return false;
}
