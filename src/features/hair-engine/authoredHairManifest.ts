/**
 * Authored 3D Hairstyle Asset Manifest & Binary glTF 2.0 (.glb) Verifier (P1 & P3).
 *
 * Mirrors `/public/ar-assets/3d/manifest.json` with strict provenance, license,
 * SHA-256 hash, triangle/UV/texture metadata, and cranial pivot calibration.
 */

export interface AuthoredHairTextureSpec {
  slot: 'baseColorTexture' | 'normalTexture' | 'roughnessTexture';
  dimensions: string;
  channels: 'RGBA' | 'RGB';
  colorSpace: 'sRGB' | 'Linear';
  alphaMode: string;
}

export interface AuthoredHairPivotConfig {
  origin: string;
  units: string;
  /** Optional anatomical inner cranium width in meters so spiky silhouettes scale by skull width, not tip width */
  innerHeadWidthMeters?: number;
  /** Scale relative to normalized cranial occluder width */
  scaleMultiplier: number;
  /** Vertical offset in cranial rig units (+Y = upward) */
  offsetY: number;
  /** Depth offset in cranial rig units (+Z = toward camera) */
  offsetZ: number;
  /** Yaw alignment correction in degrees (0 = facing +Z) */
  yawOffsetDeg: number;
}

export interface Bundled3DHairAsset {
  id: string;
  name: string;
  characterId: string;
  role: 'neutral_reference' | 'character_specific';
  assetOriginType: 'artist_authored_cc0_mesh';
  url: string;
  sourceUrl: string;
  sourceDownloadUrl: string | null;
  sourceArchiveEntry: string;
  sourceObjSha256: string;
  author: string;
  license: string;
  /** Explicitly scopes what the CC0 1.0 license covers (3D mesh & textures only) */
  meshLicense: string;
  /** Explicitly separates CC0 3D asset license from third-party fictional character IP/trademarks */
  characterIpNotice: string;
  licenseUrl: string;
  attribution: string;
  redistributionPermitted: boolean;
  fileSizeBytes: number;
  sha256: string;
  vertexCount: number;
  triangleCount: number;
  hasValidUVs: boolean;
  hasAlphaCards: boolean;
  isSculptedAnimeMesh: boolean;
  hasNormalMap: boolean;
  dimensionsMeters: { width: number; height: number; depth: number };
  textures: AuthoredHairTextureSpec[];
  pivotConfig: AuthoredHairPivotConfig;
  conversionWorkflow: string;
}

export const BUNDLED_3D_HAIR_ASSETS: Bundled3DHairAsset[] = [
  {
    id: 'makehuman-short02-cc0',
    name: 'MakeHuman Short02 (CC0 Textured Hair Cards)',
    characterId: 'neutral-reference',
    role: 'neutral_reference',
    assetOriginType: 'artist_authored_cc0_mesh',
    url: '/ar-assets/3d/makehuman_short02_cc0.glb',
    sourceUrl: 'https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html',
    sourceDownloadUrl:
      'https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip',
    sourceArchiveEntry: 'hair/short02/short02.obj',
    sourceObjSha256: '48f979114adfa712165a69cc55c45a70831af1fb3cba8e2a89120f0c87407b64',
    author: 'MakeHuman Community / MakeHuman Team',
    license: 'CC0 1.0 Universal',
    meshLicense:
      'CC0 1.0 Universal — applies to short02.obj, short02_diffuse.png, and short02_normal.png.',
    characterIpNotice: 'Neutral generic hairstyle reference with no fictional character IP.',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution: 'MakeHuman System Assets (hair/short02) — CC0 1.0 Public Domain Dedication',
    redistributionPermitted: true,
    fileSizeBytes: 2089332,
    sha256: '591fe27c6200251427f6a3e7c784cfd0046a91733ea0fcc09f8ded596a049ad7',
    vertexCount: 2061,
    triangleCount: 3344,
    hasValidUVs: true,
    hasAlphaCards: true,
    isSculptedAnimeMesh: false,
    hasNormalMap: true,
    dimensionsMeters: { width: 0.1752, height: 0.2018, depth: 0.2177 },
    textures: [
      {
        slot: 'baseColorTexture',
        dimensions: '1024x1024',
        channels: 'RGBA',
        colorSpace: 'sRGB',
        alphaMode: 'MASK (cutoff 0.30)',
      },
      {
        slot: 'normalTexture',
        dimensions: '1024x1024',
        channels: 'RGB',
        colorSpace: 'Linear',
        alphaMode: 'N/A',
      },
    ],
    pivotConfig: {
      origin: 'Cranial volume center (0,0,0), Y-up, +Z facing forward',
      units: 'meters (converted from MakeHuman decimeters via 0.1x)',
      innerHeadWidthMeters: 0.16,
      scaleMultiplier: 1.14,
      offsetY: 0.21,
      offsetZ: -0.04,
      yawOffsetDeg: 0,
    },
    conversionWorkflow:
      'python3 scripts/build-hair-glbs.py (HTTP Range fetch hair/short02/ from makehuman_system_assets_cc0.zip + OBJ quad-triangulation + smooth normals + V-flip UV + 2x alpha-weighted box downsample 2048->1024 + Khronos glTF 2.0 binary packing)',
  },
  {
    id: 'gojo-stylized-white-v1',
    name: 'Gojo-Inspired White Layered 3D Hair (culturalibre_hair_06 CC0)',
    characterId: 'satoru-gojo',
    role: 'character_specific',
    assetOriginType: 'artist_authored_cc0_mesh',
    url: '/ar-assets/3d/gojo_stylized_white_v1.glb',
    sourceUrl: 'https://static.makehumancommunity.org/assets/assetpacks/hair01.html',
    sourceDownloadUrl: 'https://files.makehumancommunity.org/asset_packs/hair01/hair01_cc0.zip',
    sourceArchiveEntry: 'hair/culturalibre_hair_06/hair_06.obj',
    sourceObjSha256: '94625d491707002bcd16ef11111284949988f95bd2114988ca131b60deff6f9b',
    author: 'culturalibre (MakeHuman Community CC0 base mesh) + Iconify (snow-white strand PBR textures)',
    license: 'CC0 1.0 Universal (Mesh & Textures Only)',
    meshLicense:
      'CC0 1.0 Universal — applies strictly to culturalibre_hair_06.obj & Iconify strand textures.',
    characterIpNotice:
      'Fan-made inspiration only. CC0 1.0 covers the 3D mesh and textures, NOT third-party fictional character rights, names, or trademarks (Satoru Gojo / Jujutsu Kaisen belong to their respective copyright/trademark holders).',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution:
      'Base mesh: culturalibre_hair_06 by culturalibre (MakeHuman Community hair01_cc0.zip, CC0 1.0). Procedural Bezier spike prototype rejected under P0 artistic audit.',
    redistributionPermitted: true,
    fileSizeBytes: 737100,
    sha256: '8d0d5367cdef9250928ffdbfbe07c81c7985c78559d0fcac57351d35e756eba1',
    vertexCount: 12256,
    triangleCount: 14688,
    hasValidUVs: true,
    hasAlphaCards: false,
    isSculptedAnimeMesh: true,
    hasNormalMap: true,
    dimensionsMeters: { width: 0.1978, height: 0.2072, depth: 0.2437 },
    textures: [
      {
        slot: 'baseColorTexture',
        dimensions: '512x512',
        channels: 'RGB',
        colorSpace: 'sRGB',
        alphaMode: 'OPAQUE (sculpted layered anime strands)',
      },
      {
        slot: 'normalTexture',
        dimensions: '512x512',
        channels: 'RGB',
        colorSpace: 'Linear',
        alphaMode: 'N/A',
      },
    ],
    pivotConfig: {
      origin: 'Cranial volume center (0,0,0), Y-up, +Z facing forward',
      units: 'meters (converted from MakeHuman decimeters via 0.1x)',
      innerHeadWidthMeters: 0.168,
      scaleMultiplier: 1.1,
      offsetY: 0.21,
      offsetZ: -0.02,
      yawOffsetDeg: 0,
    },
    conversionWorkflow:
      'python3 scripts/build-hair-glbs.py (HTTP Range fetch hair/culturalibre_hair_06/hair_06.obj from hair01_cc0.zip + OBJ triangulation + smooth normals + V-flip UV + 512x512 snow-white strand albedo & tangent-space normal map + glTF 2.0 binary)',
  },
];

export function getBundled3DHairById(id: string): Bundled3DHairAsset | undefined {
  return BUNDLED_3D_HAIR_ASSETS.find((a) => a.id === id);
}

export function getBundled3DHairForCharacter(characterId: string): Bundled3DHairAsset | null {
  return BUNDLED_3D_HAIR_ASSETS.find((a) => a.characterId === characterId) || null;
}

export interface GlbBinaryInspection {
  valid: boolean;
  magic: string;
  version: number;
  byteLength: number;
  meshCount: number;
  triangleCount: number;
  hasPosition: boolean;
  hasNormal: boolean;
  hasUV: boolean;
  imageCount: number;
  materialDoubleSided: boolean;
  alphaMode: string | null;
  error: string | null;
}

/**
 * Pure binary glTF 2.0 (.glb) structural inspector (runs in Node tests & browser without WebGL).
 */
export function inspectGlbBinary(bytes: Uint8Array): GlbBinaryInspection {
  if (bytes.byteLength < 20) {
    return {
      valid: false,
      magic: '',
      version: 0,
      byteLength: bytes.byteLength,
      meshCount: 0,
      triangleCount: 0,
      hasPosition: false,
      hasNormal: false,
      hasUV: false,
      imageCount: 0,
      materialDoubleSided: false,
      alphaMode: null,
      error: 'Buffer too small to be a valid glTF 2.0 binary.',
    };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const version = view.getUint32(4, true);
  const totalLen = view.getUint32(8, true);
  if (magic !== 'glTF' || version !== 2) {
    return {
      valid: false,
      magic,
      version,
      byteLength: bytes.byteLength,
      meshCount: 0,
      triangleCount: 0,
      hasPosition: false,
      hasNormal: false,
      hasUV: false,
      imageCount: 0,
      materialDoubleSided: false,
      alphaMode: null,
      error: `Invalid GLB header (magic="${magic}", version=${version}).`,
    };
  }
  const jsonLen = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > bytes.byteLength) {
    return {
      valid: false,
      magic,
      version,
      byteLength: bytes.byteLength,
      meshCount: 0,
      triangleCount: 0,
      hasPosition: false,
      hasNormal: false,
      hasUV: false,
      imageCount: 0,
      materialDoubleSided: false,
      alphaMode: null,
      error: 'Missing or truncated glTF JSON chunk.',
    };
  }

  try {
    const jsonText = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen));
    const doc = JSON.parse(jsonText) as {
      meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number>; indices?: number }> }>;
      accessors?: Array<{ count?: number }>;
      images?: unknown[];
      materials?: Array<{ doubleSided?: boolean; alphaMode?: string }>;
    };
    const meshes = doc.meshes || [];
    const accessors = doc.accessors || [];
    let triangleCount = 0;
    let hasPosition = false;
    let hasNormal = false;
    let hasUV = false;
    for (const mesh of meshes) {
      for (const prim of mesh.primitives || []) {
        const attrs = prim.attributes || {};
        if (attrs.POSITION !== undefined) hasPosition = true;
        if (attrs.NORMAL !== undefined) hasNormal = true;
        if (attrs.TEXCOORD_0 !== undefined) hasUV = true;
        if (prim.indices !== undefined && accessors[prim.indices]?.count) {
          triangleCount += Math.round((accessors[prim.indices].count || 0) / 3);
        } else if (attrs.POSITION !== undefined && accessors[attrs.POSITION]?.count) {
          triangleCount += Math.round((accessors[attrs.POSITION].count || 0) / 3);
        }
      }
    }
    const firstMat = (doc.materials || [])[0];
    return {
      valid: totalLen === bytes.byteLength && meshes.length > 0 && triangleCount > 0 && hasPosition && hasUV,
      magic,
      version,
      byteLength: bytes.byteLength,
      meshCount: meshes.length,
      triangleCount,
      hasPosition,
      hasNormal,
      hasUV,
      imageCount: (doc.images || []).length,
      materialDoubleSided: Boolean(firstMat?.doubleSided),
      alphaMode: firstMat?.alphaMode || null,
      error: null,
    };
  } catch (err) {
    return {
      valid: false,
      magic,
      version,
      byteLength: bytes.byteLength,
      meshCount: 0,
      triangleCount: 0,
      hasPosition: false,
      hasNormal: false,
      hasUV: false,
      imageCount: 0,
      materialDoubleSided: false,
      alphaMode: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
