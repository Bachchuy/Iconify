import type { CommunityPreset, RemixTreeNode } from '../../types/iconify';

/**
 * Checks whether assigning `parentPresetId` as the parent of `candidateId`
 * would introduce a circular lineage loop.
 */
export function wouldCreateCycle(
  presets: Pick<CommunityPreset, 'id' | 'parentPresetId'>[],
  parentPresetId: string | null | undefined,
  candidateId: string
): boolean {
  if (!parentPresetId) return false;
  if (parentPresetId === candidateId) return true;

  const byId = new Map(presets.map((p) => [p.id, p]));
  const visited = new Set<string>([candidateId]);
  let cursor: string | null | undefined = parentPresetId;

  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = byId.get(cursor)?.parentPresetId;
  }

  return false;
}

/**
 * Returns the ancestor chain from root preset down to the given preset.
 */
export function getPresetAncestors(
  presets: CommunityPreset[],
  presetId: string
): CommunityPreset[] {
  const byId = new Map(presets.map((p) => [p.id, p]));
  const chain: CommunityPreset[] = [];
  const visited = new Set<string>();
  let curr = byId.get(presetId);

  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    chain.unshift(curr);
    curr = curr.parentPresetId ? byId.get(curr.parentPresetId) : undefined;
  }

  return chain;
}

/**
 * Finds the root ancestor ID for any preset, guarding against cycles.
 */
export function resolveRootPresetId(
  presets: CommunityPreset[],
  presetId: string
): string {
  const ancestors = getPresetAncestors(presets, presetId);
  return ancestors.length > 0 ? ancestors[0].id : presetId;
}

/**
 * Builds a cycle-safe hierarchical Remix Tree rooted at the top-most ancestor
 * of `focusPresetId`.
 */
export function buildRemixTree(
  presets: CommunityPreset[],
  focusPresetId: string
): RemixTreeNode | null {
  const byId = new Map(presets.map((p) => [p.id, p]));
  if (!byId.has(focusPresetId)) return null;

  const rootId = resolveRootPresetId(presets, focusPresetId);
  const rootPreset = byId.get(rootId);
  if (!rootPreset) return null;

  const childrenMap = new Map<string, CommunityPreset[]>();
  for (const p of presets) {
    if (p.parentPresetId && p.parentPresetId !== p.id) {
      const list = childrenMap.get(p.parentPresetId) ?? [];
      list.push(p);
      childrenMap.set(p.parentPresetId, list);
    }
  }

  const visited = new Set<string>();
  const buildNode = (preset: CommunityPreset, depth: number): RemixTreeNode => {
    visited.add(preset.id);
    const directChildren = (childrenMap.get(preset.id) ?? [])
      .filter((child) => !visited.has(child.id))
      .sort((a, b) => a.createdAtMs - b.createdAtMs);

    return {
      preset,
      depth,
      children: directChildren.map((child) => buildNode(child, depth + 1)),
    };
  };

  return buildNode(rootPreset, 0);
}

/**
 * Counts all unique descendants beneath a preset in the remix tree.
 */
export function countPresetDescendants(node: RemixTreeNode | null): number {
  if (!node) return 0;
  let total = 0;
  for (const child of node.children) {
    total += 1 + countPresetDescendants(child);
  }
  return total;
}
