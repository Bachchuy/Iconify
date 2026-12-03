import type { ARAssetDefinition } from '../../types/iconify';

/**
 * Modular, data-driven AR Asset Pipeline (v2 — Studio Photoreal + Multi-Layer Crafted Assets).
 * Combines 6 studio-rendered alpha-transparent WebP props (Gojo, Luffy, Vietnamese Khan Dong,
 * Samurai Kabuto, Cyberpunk Visor, Einstein) with deeply shaded, fibrous, skin-blended SVG overlays
 * cached to HTMLImageElement instances for 60fps Canvas rendering.
 */
export const AR_ASSETS: ARAssetDefinition[] = [
  // ================= HAIR =================
  {
    id: 'hair-gojo',
    nameVi: 'Tóc bạch kim dựng (Gojo)',
    nameEn: 'Spiky Silver-White Hair (Gojo)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 44,
    pivotX: 0.5,
    pivotY: 0.62,
    fitMode: 'temple_width',
    widthRatio: 1.84,
    aspectRatio: 0.852,
    offsetYRatio: 0.28,
    rotationOffsetDeg: 0,
    maxYawDeg: 48,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    sliceWarp: true,
    imageUrl: '/ar-assets/gojo-hair.webp',
    castShadow: true,
    ambientAdapt: true,
    defaultTintHex: '#F1F5F9',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 230">
      <defs>
        <linearGradient id="gjG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="60%" stop-color="#E2E8F0"/>
          <stop offset="100%" stop-color="#94A3B8"/>
        </linearGradient>
      </defs>
      <path d="M42 194 L20 132 L54 138 L44 74 L86 96 L94 28 L138 72 L168 12 L198 72 L242 26 L252 94 L296 72 L286 138 L320 132 L298 194 C272 152, 232 132, 170 132 C108 132, 68 152, 42 194 Z" fill="url(#gjG)"/>
    </svg>`,
  },
  {
    id: 'hair-einstein',
    nameVi: 'Tóc trắng bù xù (Einstein)',
    nameEn: 'Wild White Hair (Einstein)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.42,
    fitMode: 'temple_width',
    widthRatio: 2.02,
    aspectRatio: 0.874,
    offsetYRatio: 0.04,
    rotationOffsetDeg: 0,
    maxYawDeg: 48,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    sliceWarp: true,
    imageUrl: '/ar-assets/einstein-hair.webp',
    castShadow: true,
    ambientAdapt: true,
    defaultTintHex: '#E5E7EB',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 270">
      <path d="M62 232 C22 222, 8 186, 22 152 C6 130, 18 90, 50 82 C44 48, 86 24, 126 38 C154 10, 226 10, 254 38 C294 24, 336 48, 330 82 C362 90, 374 130, 358 152 C372 186, 358 222, 318 232 C310 176, 294 128, 266 102 C230 74, 150 74, 114 102 C86 128, 70 176, 62 232 Z" fill="#E5E7EB"/>
    </svg>`,
  },
  {
    id: 'hair-trump',
    nameVi: 'Tóc vàng rẽ ngôi lệch (Trump · Đa lớp 2.5D)',
    nameEn: 'Asymmetric Comb-Over (Trump · Multi-Layer 2.5D)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.63,
    foreheadArchY: 0.63,
    fitMode: 'temple_width',
    widthRatio: 1.16,
    aspectRatio: 0.8,
    offsetYRatio: 0.08,
    rotationOffsetDeg: 0,
    maxYawDeg: 48,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    qualityTier: 'experimental',
    qaStatus: 'FAILED_HUMAN_VISUAL_QA',
    anatomicalRenderer: 'multi_layer_combover',
    sliceWarp: false,
    imageUrl: '/ar-assets/trump-hair.webp',
    castShadow: false,
    ambientAdapt: true,
    defaultTintHex: '#D8B57C',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 198">
      <path d="M26 164 C16 102, 54 34, 138 20 C216 8, 294 26, 312 88 C320 116, 310 148, 296 166 C280 128, 258 106, 212 96 C152 84, 94 106, 44 162 Z" fill="#D8B57C"/>
    </svg>`,
  },
  {
    id: 'hair-zelensky',
    nameVi: 'Tóc ngắn tối màu (Zelensky)',
    nameEn: 'Short Dark Hair (Zelensky)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.56,
    foreheadArchY: 0.56,
    fitMode: 'temple_width',
    widthRatio: 1.24,
    aspectRatio: 0.677,
    offsetYRatio: 0.14,
    rotationOffsetDeg: 0,
    maxYawDeg: 48,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    sliceWarp: true,
    imageUrl: '/ar-assets/zelensky-hair.webp',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 130">
      <path d="M22 118 C20 56, 66 16, 140 14 C214 16, 260 56, 258 118 C242 86, 208 72, 140 72 C72 72, 38 86, 22 118 Z" fill="#27272A"/>
    </svg>`,
  },
  {
    id: 'hair-xi',
    nameVi: 'Tóc đen rẽ ngôi gọn (Xi)',
    nameEn: 'Dark Side-Part Hair',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.65,
    widthRatio: 2.8,
    aspectRatio: 0.48,
    offsetYRatio: 0.0,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 135">
      <defs>
        <linearGradient id="xiG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#3F3F46"/>
          <stop offset="45%" stop-color="#18181B"/>
          <stop offset="100%" stop-color="#09090B"/>
        </linearGradient>
      </defs>
      <path d="M20 120 C18 52, 68 14, 142 12 C216 12, 262 54, 260 120 C242 84, 206 72, 146 70 C106 68, 86 56, 78 46 C70 68, 48 86, 20 120 Z" fill="url(#xiG)"/>
      <path d="M76 32 L92 64" stroke="#A1A1AA" stroke-width="2" stroke-linecap="round" opacity="0.45"/>
      <path d="M96 44 C144 30, 198 34, 240 66" fill="none" stroke="#71717A" stroke-width="2.5" stroke-linecap="round" opacity="0.45"/>
      <path d="M104 56 C152 44, 204 48, 242 80" fill="none" stroke="#52525B" stroke-width="2" stroke-linecap="round" opacity="0.4"/>
    </svg>`,
  },
  {
    id: 'hair-marx',
    nameVi: 'Tóc xám bồng triết gia (Marx)',
    nameEn: 'Voluminous Gray Hair (Marx)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.264,
    foreheadArchY: 0.264,
    fitMode: 'temple_width',
    widthRatio: 2.06,
    aspectRatio: 0.845,
    offsetYRatio: 0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 48,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    sliceWarp: true,
    imageUrl: '/ar-assets/marx-hair.webp',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 232">
      <path d="M40 218 C12 182, 10 112, 42 66 C74 22, 126 10, 170 10 C214 10, 266 22, 298 66 C330 112, 328 182, 300 218 C292 162, 276 112, 244 92 C206 70, 134 70, 96 92 C64 112, 48 162, 40 218 Z" fill="#9CA3AF"/>
    </svg>`,
  },
  {
    id: 'hair-naruto',
    nameVi: 'Tóc vàng nhọn (Naruto)',
    nameEn: 'Spiky Golden Hair (Naruto)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.66,
    widthRatio: 3.45,
    aspectRatio: 0.64,
    offsetYRatio: -0.08,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    defaultTintHex: '#FACC15',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 230">
      <defs>
        <linearGradient id="nrBack" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#EAB308"/>
          <stop offset="100%" stop-color="#A16207"/>
        </linearGradient>
        <linearGradient id="nrFront" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FEF9C3"/>
          <stop offset="48%" stop-color="#FACC15"/>
          <stop offset="100%" stop-color="#CA8A04"/>
        </linearGradient>
      </defs>
      <!-- Back spiky silhouette layer -->
      <path d="M36 196 L10 144 L52 136 L26 78 L88 92 L96 24 L142 66 L178 8 L216 66 L262 24 L272 92 L334 78 L308 136 L350 144 L324 196 C286 154, 238 140, 180 140 C122 140, 74 154, 36 196 Z" fill="url(#nrBack)"/>
      <!-- Layered foreground spiky tufts -->
      <path d="M52 184 L32 136 L74 134 L56 76 L112 96 L124 38 L162 82 L182 26 L204 82 L242 38 L254 96 L306 76 L288 134 L330 136 L310 184 C272 146, 228 134, 180 134 C132 134, 88 146, 52 184 Z" fill="url(#nrFront)"/>
      <!-- Strand highlights & depth creases -->
      <g fill="none" stroke-linecap="round">
        <path d="M84 134 L124 48 M182 128 L182 32 M276 134 L240 48" stroke="#FEFCE8" stroke-width="3.2" opacity="0.72"/>
        <path d="M62 148 L96 84 M298 148 L264 84 M142 132 L162 72 M218 132 L198 72" stroke="#A16207" stroke-width="2" opacity="0.5"/>
      </g>
    </svg>`,
  },
  {
    id: 'hair-sasuke',
    nameVi: 'Tóc đen mái rẽ (Sasuke)',
    nameEn: 'Raven Ducktail Hair (Sasuke)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.52,
    widthRatio: 3.72,
    aspectRatio: 0.82,
    offsetYRatio: 0.34,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 296">
      <defs>
        <linearGradient id="ssBase" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1E293B"/>
          <stop offset="38%" stop-color="#0F172A"/>
          <stop offset="100%" stop-color="#020617"/>
        </linearGradient>
        <linearGradient id="ssInner" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="55%" stop-color="#0F172A"/>
          <stop offset="100%" stop-color="#020617"/>
        </linearGradient>
        <linearGradient id="ssSheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#475569" stop-opacity="0"/>
          <stop offset="35%" stop-color="#94A3B8" stop-opacity="0.52"/>
          <stop offset="65%" stop-color="#94A3B8" stop-opacity="0.52"/>
          <stop offset="100%" stop-color="#475569" stop-opacity="0"/>
        </linearGradient>
        <filter id="ssBlur"><feGaussianBlur stdDeviation="0.8"/></filter>
      </defs>
      <!-- Outer ducktail silhouette with fuller upper crown -->
      <path d="M52 272 L36 184 L8 152 L48 116 L32 60 L92 56 L132 14 L180 28 L228 14 L268 56 L328 60 L312 116 L352 152 L324 184 L308 272 C294 196, 276 136, 246 106 L218 176 L194 114 L180 166 L166 114 L142 176 L114 106 C84 136, 66 196, 52 272 Z" fill="url(#ssBase)"/>
      <!-- Foreground layered bangs framing forehead & cheekbones -->
      <path d="M104 94 C86 146, 74 206, 80 278 C64 226, 60 156, 78 102 Z" fill="url(#ssInner)"/>
      <path d="M256 94 C274 146, 286 206, 280 278 C296 226, 300 156, 282 102 Z" fill="url(#ssInner)"/>
      <!-- Multi-strand highlights -->
      <g fill="none" stroke-linecap="round" filter="url(#ssBlur)">
        <path d="M98 76 C138 48, 222 48, 262 76" stroke="url(#ssSheen)" stroke-width="5"/>
        <path d="M114 96 C146 74, 214 74, 246 96" stroke="#64748B" stroke-width="2.2" opacity="0.4"/>
        <path d="M148 108 L154 158 M180 96 L180 154 M212 108 L206 158" stroke="#475569" stroke-width="1.8" opacity="0.52"/>
        <path d="M88 122 C78 166, 74 212, 76 254 M272 122 C282 166, 286 212, 284 254" stroke="#64748B" stroke-width="1.8" opacity="0.4"/>
      </g>
    </svg>`,
  },
  {
    id: 'hair-zoro',
    nameVi: 'Tóc xanh rêu nhọn (Zoro)',
    nameEn: 'Moss-Green Spiky Hair (Zoro)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.66,
    widthRatio: 2.95,
    aspectRatio: 0.54,
    offsetYRatio: -0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    defaultTintHex: '#22C55E',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 162">
      <defs>
        <linearGradient id="zrG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#86EFAC"/>
          <stop offset="42%" stop-color="#22C55E"/>
          <stop offset="82%" stop-color="#15803D"/>
          <stop offset="100%" stop-color="#052E16"/>
        </linearGradient>
      </defs>
      <path d="M24 146 L16 96 L46 90 L42 46 L84 58 L104 16 L140 44 L164 10 L190 46 L224 18 L238 58 L276 50 L270 96 L284 146 C254 108, 214 96, 150 96 C86 96, 46 108, 24 146 Z" fill="url(#zrG)"/>
      <g fill="none" stroke-linecap="round">
        <path d="M84 86 L108 28 M164 84 L164 20 M228 86 L218 30" stroke="#BBF7D0" stroke-width="2.6" opacity="0.68"/>
        <path d="M56 102 L78 58 M244 102 L222 58 M126 88 L140 48 M188 88 L178 48" stroke="#14532D" stroke-width="2" opacity="0.5"/>
      </g>
    </svg>`,
  },
  {
    id: 'hair-levi',
    nameVi: 'Tóc đen Undercut (Levi)',
    nameEn: 'Sharp Undercut Hair (Levi)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.56,
    widthRatio: 2.95,
    aspectRatio: 0.64,
    offsetYRatio: 0.04,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 192">
      <defs>
        <linearGradient id="lvG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="45%" stop-color="#0F172A"/>
          <stop offset="100%" stop-color="#020617"/>
        </linearGradient>
      </defs>
      <path d="M22 162 C20 74, 74 20, 150 18 C226 20, 280 74, 278 162 L248 142 L226 96 L192 146 L164 90 L146 144 L114 92 L82 144 L54 136 Z" fill="url(#lvG)"/>
      <path d="M68 62 C110 38, 190 38, 232 62" fill="none" stroke="#94A3B8" stroke-width="3.2" stroke-linecap="round" opacity="0.45"/>
      <path d="M88 86 L94 134 M144 82 L148 136 M206 86 L198 138" stroke="#475569" stroke-width="1.8" opacity="0.48"/>
    </svg>`,
  },
  {
    id: 'hair-tanjiro',
    nameVi: 'Tóc đỏ rượu vang (Tanjiro)',
    nameEn: 'Burgundy Tousled Hair (Tanjiro)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.6,
    widthRatio: 3.15,
    aspectRatio: 0.62,
    offsetYRatio: 0.0,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 198">
      <defs>
        <linearGradient id="tnG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1C1917"/>
          <stop offset="52%" stop-color="#450A0A"/>
          <stop offset="100%" stop-color="#991B1B"/>
        </linearGradient>
      </defs>
      <path d="M28 172 L14 114 L50 104 L44 54 L92 64 L118 20 L156 50 L184 16 L218 54 L268 44 L270 104 L306 116 L292 172 C262 128, 218 110, 160 110 C102 110, 58 128, 28 172 Z" fill="url(#tnG)"/>
      <g fill="none" stroke-linecap="round">
        <path d="M54 142 L78 102 M266 142 L242 102" stroke="#EF4444" stroke-width="3.5" opacity="0.58"/>
        <path d="M98 112 L120 34 M222 112 L202 36 M160 108 L176 28" stroke="#7F1D1D" stroke-width="2.4" opacity="0.65"/>
      </g>
    </svg>`,
  },
  {
    id: 'hair-geralt',
    nameVi: 'Tóc trắng buộc nửa (Geralt)',
    nameEn: 'Silver-White Long Hair (Geralt)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 38,
    pivotX: 0.5,
    pivotY: 0.38,
    widthRatio: 3.4,
    aspectRatio: 0.94,
    offsetYRatio: 0.34,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 320">
      <defs>
        <linearGradient id="geG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F8FAFC"/>
          <stop offset="48%" stop-color="#CBD5E1"/>
          <stop offset="85%" stop-color="#64748B"/>
          <stop offset="100%" stop-color="#475569"/>
        </linearGradient>
      </defs>
      <path d="M46 306 C24 224, 20 116, 56 58 C88 20, 130 12, 170 12 C210 12, 252 20, 284 58 C320 116, 316 224, 294 306 C278 232, 274 138, 252 94 C224 62, 116 62, 88 94 C66 138, 62 232, 46 306 Z" fill="url(#geG)"/>
      <g fill="none" stroke-linecap="round">
        <path d="M72 98 C56 156, 52 222, 54 286 M268 98 C284 156, 288 222, 286 286" stroke="#FFFFFF" stroke-width="3" opacity="0.72"/>
        <path d="M62 112 C46 172, 42 234, 46 292 M278 112 C294 172, 298 234, 294 292" stroke="#64748B" stroke-width="2" opacity="0.5"/>
        <path d="M98 54 C132 32, 208 32, 242 54" stroke="#FFFFFF" stroke-width="3.2" opacity="0.55"/>
      </g>
    </svg>`,
  },
  {
    id: 'hair-joker',
    nameVi: 'Tóc xanh lá chải ngược (Jester)',
    nameEn: 'Emerald Swept Hair (Jester)',
    category: 'hair',
    dnaTrait: 'hair_shape',
    anchor: 'crown',
    layerOrder: 40,
    pivotX: 0.5,
    pivotY: 0.56,
    widthRatio: 3.15,
    aspectRatio: 0.64,
    offsetYRatio: 0.04,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    defaultTintHex: '#10B981',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 205">
      <defs>
        <linearGradient id="jkG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#34D399"/>
          <stop offset="48%" stop-color="#059669"/>
          <stop offset="100%" stop-color="#022C22"/>
        </linearGradient>
      </defs>
      <path d="M28 182 C10 130, 24 60, 78 32 C126 8, 206 10, 250 38 C298 68, 308 130, 290 182 C272 128, 242 98, 160 98 C78 98, 48 128, 28 182 Z" fill="url(#jkG)"/>
      <g fill="none" stroke-linecap="round">
        <path d="M56 98 C106 44, 214 44, 264 98" stroke="#A7F3D0" stroke-width="3.5" opacity="0.6"/>
        <path d="M46 122 C94 64, 226 64, 274 122" stroke="#064E3B" stroke-width="2.6" opacity="0.55"/>
        <path d="M78 72 C124 34, 196 34, 242 72" stroke="#6EE7B7" stroke-width="2.2" opacity="0.5"/>
      </g>
    </svg>`,
  },

  // ================= BEARDS & MUSTACHES (FIBROUS MULTI-STRAND CRAFT) =================
  {
    id: 'mustache-einstein',
    nameVi: 'Ria mép trắng dày (Einstein)',
    nameEn: 'Thick White Mustache (Einstein)',
    category: 'mustaches',
    dnaTrait: 'mustache',
    anchor: 'upper_lip',
    layerOrder: 50,
    pivotX: 0.5,
    pivotY: 0.42,
    fitMode: 'mouth_width',
    widthRatio: 1.62,
    aspectRatio: 0.47,
    offsetYRatio: 0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 32,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    sliceWarp: true,
    imageUrl: '/ar-assets/einstein-mustache.webp',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 96">
      <path d="M16 74 C20 30, 66 12, 110 24 C154 12, 200 30, 204 74 C180 86, 142 74, 110 60 C78 74, 40 86, 16 74 Z" fill="#E5E7EB"/>
    </svg>`,
  },
  {
    id: 'mustache-dali',
    nameVi: 'Ria vểnh siêu thực (Dalí)',
    nameEn: 'Upward-Curled Mustache (Dalí)',
    category: 'mustaches',
    dnaTrait: 'mustache',
    anchor: 'upper_lip',
    layerOrder: 52,
    pivotX: 0.5,
    pivotY: 0.72,
    widthRatio: 2.35,
    aspectRatio: 0.46,
    offsetYRatio: -0.08,
    rotationOffsetDeg: 0,
    maxYawDeg: 42,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 128">
      <defs>
        <linearGradient id="dlG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#27272A"/>
          <stop offset="55%" stop-color="#09090B"/>
          <stop offset="100%" stop-color="#18181B"/>
        </linearGradient>
      </defs>
      <path d="M140 97 C126 97, 114 107, 92 107 C58 107, 24 78, 12 16 C22 44, 48 87, 92 91 C114 93, 126 84, 140 84 C154 84, 166 93, 188 91 C232 87, 258 44, 268 16 C256 78, 222 107, 188 107 C166 107, 154 97, 140 97 Z" fill="url(#dlG)"/>
      <path d="M22 38 C42 82, 78 96, 120 92 M258 38 C238 82, 202 96, 160 92" fill="none" stroke="#71717A" stroke-width="1.6" stroke-linecap="round" opacity="0.55"/>
    </svg>`,
  },
  {
    id: 'mustache-chaplin',
    nameVi: 'Ria bàn chải (Chaplin)',
    nameEn: 'Toothbrush Mustache (Chaplin)',
    category: 'mustaches',
    dnaTrait: 'mustache',
    anchor: 'upper_lip',
    layerOrder: 52,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 0.52,
    aspectRatio: 0.52,
    offsetYRatio: 0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 42,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 52">
      <defs>
        <linearGradient id="chM" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#27272A" stop-opacity="0.82"/>
          <stop offset="100%" stop-color="#09090B"/>
        </linearGradient>
      </defs>
      <path d="M22 12 C34 8, 66 8, 78 12 L84 42 C66 46, 34 46, 16 42 Z" fill="url(#chM)"/>
      <path d="M26 14 L24 41 M36 12 L35 42 M46 11 L46 43 M56 11 L56 43 M66 12 L67 42 M75 14 L77 41" stroke="#52525B" stroke-width="1.8" stroke-linecap="round" opacity="0.45"/>
    </svg>`,
  },
  {
    id: 'beard-zelensky',
    nameVi: 'Râu cắt sát hiện đại (Zelensky)',
    nameEn: 'Close-Cropped Beard (Zelensky)',
    category: 'beards',
    dnaTrait: 'beard',
    anchor: 'chin_jaw',
    layerOrder: 45,
    pivotX: 0.5,
    pivotY: 0.52,
    fitMode: 'jaw_width',
    widthRatio: 1.05,
    aspectRatio: 0.72,
    offsetYRatio: 0,
    rotationOffsetDeg: 0,
    maxYawDeg: 44,
    maxPitchDeg: 32,
    jawReactive: true,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    anatomicalRenderer: 'short_beard_stubble',
    blendMode: 'multiply',
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 172">
      <path d="M22 24 C20 96, 62 158, 120 160 C178 158, 220 96, 218 24 C204 72, 178 110, 148 118 C134 122, 106 122, 92 118 C62 110, 36 72, 22 24 Z" fill="#27272A" opacity="0.55"/>
    </svg>`,
  },
  {
    id: 'beard-marx',
    nameVi: 'Râu muối tiêu rậm (Marx)',
    nameEn: 'Full Philosopher Beard (Marx)',
    category: 'beards',
    dnaTrait: 'beard',
    anchor: 'chin_jaw',
    layerOrder: 46,
    pivotX: 0.5,
    pivotY: 0.217,
    mouthApertureY: 0.217,
    fitMode: 'jaw_width',
    widthRatio: 1.34,
    aspectRatio: 1.113,
    offsetYRatio: 0.0,
    rotationOffsetDeg: 0,
    maxYawDeg: 44,
    maxPitchDeg: 32,
    jawReactive: true,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    sliceWarp: true,
    imageUrl: '/ar-assets/marx-beard.webp',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 240">
      <path d="M24 24 C16 114, 46 218, 130 230 C214 218, 244 114, 236 24 C212 68, 184 88, 156 92 C138 94, 122 94, 104 92 C76 88, 48 68, 24 24 Z" fill="#9CA3AF"/>
    </svg>`,
  },
  {
    id: 'beard-lenin',
    nameVi: 'Râu cằm nhọn & ria (Lenin)',
    nameEn: 'Pointed Goatee & Mustache',
    category: 'beards',
    dnaTrait: 'beard',
    anchor: 'chin_jaw',
    layerOrder: 48,
    pivotX: 0.5,
    pivotY: 0.45,
    widthRatio: 1.35,
    aspectRatio: 0.85,
    offsetYRatio: -0.1,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 30,
    jawReactive: true,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 136">
      <defs>
        <linearGradient id="lnG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#92400E"/>
          <stop offset="100%" stop-color="#451A03"/>
        </linearGradient>
      </defs>
      <path d="M36 32 C54 18, 106 18, 124 32 C104 42, 56 42, 36 32 Z" fill="url(#lnG)"/>
      <path d="M50 62 C68 72, 92 72, 110 62 L80 128 Z" fill="url(#lnG)"/>
      <path d="M66 72 L76 118 M80 72 L80 122 M94 72 L84 118" stroke="#D97706" stroke-width="1.8" stroke-linecap="round" opacity="0.48"/>
    </svg>`,
  },
  {
    id: 'beard-lincoln',
    nameVi: 'Râu quai nón không ria (Lincoln)',
    nameEn: 'Chin Curtain Beard (Lincoln)',
    category: 'beards',
    dnaTrait: 'beard',
    anchor: 'chin_jaw',
    layerOrder: 46,
    pivotX: 0.5,
    pivotY: 0.52,
    widthRatio: 2.32,
    aspectRatio: 0.78,
    offsetYRatio: -0.14,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 30,
    jawReactive: true,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 186">
      <defs>
        <linearGradient id="lcG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#374151" stop-opacity="0.88"/>
          <stop offset="50%" stop-color="#1F2937"/>
          <stop offset="100%" stop-color="#09090B"/>
        </linearGradient>
      </defs>
      <path d="M22 18 C18 110, 62 178, 120 180 C178 178, 222 110, 218 18 L194 22 C194 96, 162 134, 120 134 C78 134, 46 96, 46 22 Z" fill="url(#lcG)"/>
      <path d="M46 112 C68 148, 94 164, 120 166 C146 164, 172 148, 194 112 M78 136 L94 172 M120 138 L120 176 M162 136 L146 172" fill="none" stroke="#6B7280" stroke-width="2" stroke-linecap="round" opacity="0.45"/>
    </svg>`,
  },
  {
    id: 'beard-kratos',
    nameVi: 'Râu chiến binh Bắc Âu (Kratos)',
    nameEn: 'Sculpted Norse Beard (Kratos)',
    category: 'beards',
    dnaTrait: 'beard',
    anchor: 'chin_jaw',
    layerOrder: 46,
    pivotX: 0.5,
    pivotY: 0.44,
    widthRatio: 2.38,
    aspectRatio: 0.88,
    offsetYRatio: -0.1,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 30,
    jawReactive: true,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 220">
      <defs>
        <linearGradient id="krB" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#57534E"/>
          <stop offset="45%" stop-color="#292524"/>
          <stop offset="100%" stop-color="#0C0A09"/>
        </linearGradient>
      </defs>
      <path d="M24 20 C20 108, 60 198, 125 212 C190 198, 230 108, 226 20 C206 66, 178 96, 148 102 C134 106, 116 106, 102 102 C72 96, 44 66, 24 20 Z" fill="url(#krB)"/>
      <path d="M84 78 C104 66, 146 66, 166 78 C146 90, 104 90, 84 78 Z" fill="#1C1917"/>
      <path d="M68 118 L92 194 M102 114 L112 204 M148 114 L138 204 M182 118 L158 194" stroke="#78716C" stroke-width="2.2" stroke-linecap="round" opacity="0.45"/>
    </svg>`,
  },
  {
    id: 'beard-pirate-braids',
    nameVi: 'Râu bện đôi hải tặc (Sparrow)',
    nameEn: 'Twin-Braided Pirate Goatee',
    category: 'beards',
    dnaTrait: 'beard',
    anchor: 'chin_jaw',
    layerOrder: 48,
    pivotX: 0.5,
    pivotY: 0.35,
    widthRatio: 1.5,
    aspectRatio: 1.05,
    offsetYRatio: 0.04,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 30,
    jawReactive: true,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 190">
      <path d="M40 34 C60 22, 120 22, 140 34 C122 44, 58 44, 40 34 Z" fill="#1C1917"/>
      <path d="M62 66 C74 74, 106 74, 118 66 L112 102 L68 102 Z" fill="#1C1917"/>
      <path d="M74 98 L68 176 M106 98 L112 176" stroke="#1C1917" stroke-width="11" stroke-linecap="round"/>
      <path d="M71 114 L76 122 L69 130 L75 138 M109 114 L104 122 L111 130 L105 138" fill="none" stroke="#57534E" stroke-width="2" opacity="0.7"/>
      <circle cx="69" cy="148" r="6" fill="#D97706" stroke="#FEF08A" stroke-width="1.2"/>
      <circle cx="111" cy="154" r="6" fill="#94A3B8" stroke="#F8FAFC" stroke-width="1.2"/>
    </svg>`,
  },

  // ================= GLASSES & EYEWEAR =================
  {
    id: 'glasses-cyberpunk-visor',
    nameVi: 'Kính Neon Cyberpunk',
    nameEn: 'Neon Holographic Cyber Visor',
    category: 'glasses',
    dnaTrait: 'glasses',
    anchor: 'eyes',
    layerOrder: 58,
    pivotX: 0.5,
    pivotY: 0.48,
    widthRatio: 2.65,
    aspectRatio: 0.508,
    offsetYRatio: -0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    imageUrl: '/ar-assets/cyberpunk-visor.webp',
    castShadow: true,
    ambientAdapt: false,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 100">
      <polygon points="16,28 84,16 196,16 264,28 248,74 166,80 140,62 114,80 32,74" fill="#06B6D4" fill-opacity="0.72" stroke="#22D3EE" stroke-width="4"/>
    </svg>`,
  },
  {
    id: 'glasses-gojo-blindfold',
    nameVi: 'Băng bịt mắt đen (Gojo)',
    nameEn: 'Sleek Black Blindfold (Gojo)',
    category: 'glasses',
    dnaTrait: 'glasses',
    anchor: 'eyes',
    layerOrder: 58,
    pivotX: 0.5,
    pivotY: 0.5,
    fitMode: 'temple_width',
    widthRatio: 1.18,
    aspectRatio: 0.381,
    offsetYRatio: -0.05,
    rotationOffsetDeg: 0,
    maxYawDeg: 48,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    qualityTier: 'reference',
    sliceWarp: true,
    imageUrl: '/ar-assets/gojo-blindfold.webp',
    castShadow: true,
    ambientAdapt: false,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 110">
      <path d="M8 24 C86 8, 234 8, 312 24 L306 86 C250 96, 198 92, 160 85 C122 92, 70 96, 14 86 Z" fill="#18181B"/>
    </svg>`,
  },
  {
    id: 'glasses-round-wizard',
    nameVi: 'Kính tròn cổ điển (Wizard)',
    nameEn: 'Classic Round Spectacles',
    category: 'glasses',
    dnaTrait: 'glasses',
    anchor: 'eyes',
    layerOrder: 58,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.18,
    aspectRatio: 0.44,
    offsetYRatio: 0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 114">
      <defs>
        <linearGradient id="glLens" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.28"/>
          <stop offset="40%" stop-color="#E0F2FE" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#0EA5E9" stop-opacity="0.12"/>
        </linearGradient>
        <linearGradient id="glFrame" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#52525B"/>
          <stop offset="50%" stop-color="#18181B"/>
          <stop offset="100%" stop-color="#09090B"/>
        </linearGradient>
      </defs>
      <circle cx="72" cy="58" r="41" fill="url(#glLens)" stroke="url(#glFrame)" stroke-width="4.5"/>
      <circle cx="188" cy="58" r="41" fill="url(#glLens)" stroke="url(#glFrame)" stroke-width="4.5"/>
      <path d="M113 54 C124 44, 136 44, 147 54" fill="none" stroke="#18181B" stroke-width="4" stroke-linecap="round"/>
      <path d="M14 52 L31 56 M229 56 L246 52" stroke="#18181B" stroke-width="4" stroke-linecap="round"/>
      <!-- Curved studio glass reflection -->
      <path d="M46 42 C56 30, 74 26, 88 31" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.58"/>
      <path d="M162 42 C172 30, 190 26, 204 31" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.58"/>
    </svg>`,
  },

  // ================= HATS & HEADBANDS =================
  {
    id: 'hat-luffy-straw',
    nameVi: 'Mũ rơm dải đỏ (Luffy)',
    nameEn: 'Red-Band Straw Hat (Luffy)',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.72,
    widthRatio: 4.55,
    aspectRatio: 0.51,
    offsetYRatio: 0.08,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    imageUrl: '/ar-assets/luffy-hat.webp',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 185">
      <ellipse cx="210" cy="132" rx="196" ry="38" fill="#EAB308" stroke="#854D0E" stroke-width="3"/>
      <path d="M98 124 C102 44, 146 18, 210 18 C274 18, 318 44, 322 124 Z" fill="#FDE047" stroke="#854D0E" stroke-width="2.5"/>
      <path d="M99 102 C144 114, 276 114, 321 102 L323 126 C276 140, 144 140, 97 126 Z" fill="#DC2626"/>
    </svg>`,
  },
  {
    id: 'hat-vn-khandong',
    nameVi: 'Khăn đóng truyền thống Việt Nam',
    nameEn: 'Vietnamese Silk Khan Dong',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.76,
    widthRatio: 3.38,
    aspectRatio: 0.681,
    offsetYRatio: 0.24,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'photoreal_png',
    imageUrl: '/ar-assets/khandong-vn.webp',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 160">
      <path d="M36 128 C28 58, 78 24, 160 22 C242 24, 292 58, 284 128 C246 98, 198 86, 160 98 C122 86, 74 98, 36 128 Z" fill="#991B1B" stroke="#F59E0B" stroke-width="2.5"/>
    </svg>`,
  },
  {
    id: 'hat-samurai-kabuto',
    nameVi: 'Mũ giáp Samurai Kabuto',
    nameEn: 'Samurai Kabuto Helmet',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.58,
    widthRatio: 4.35,
    aspectRatio: 0.779,
    offsetYRatio: 0.30,
    rotationOffsetDeg: 0,
    maxYawDeg: 42,
    maxPitchDeg: 32,
    assetQuality: 'photoreal_png',
    imageUrl: '/ar-assets/samurai-kabuto.webp',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 238">
      <path d="M58 182 C58 92, 108 58, 180 58 C252 58, 302 92, 302 182 C256 154, 104 154, 58 182 Z" fill="#18181B" stroke="#DC2626" stroke-width="4"/>
    </svg>`,
  },
  {
    id: 'headband-naruto',
    nameVi: 'Băng trán Ninja làng Lá',
    nameEn: 'Shinobi Steel-Plate Headband',
    category: 'headbands',
    dnaTrait: 'headwear',
    anchor: 'forehead',
    layerOrder: 62,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.62,
    aspectRatio: 0.29,
    offsetYRatio: -0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 92">
      <defs>
        <linearGradient id="hbCloth" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#0F172A"/>
          <stop offset="25%" stop-color="#1E3A8A"/>
          <stop offset="50%" stop-color="#1D4ED8"/>
          <stop offset="75%" stop-color="#1E3A8A"/>
          <stop offset="100%" stop-color="#0F172A"/>
        </linearGradient>
        <linearGradient id="hbSteel" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0%" stop-color="#94A3B8"/>
          <stop offset="22%" stop-color="#F8FAFC"/>
          <stop offset="48%" stop-color="#CBD5E1"/>
          <stop offset="74%" stop-color="#E2E8F0"/>
          <stop offset="100%" stop-color="#64748B"/>
        </linearGradient>
      </defs>
      <!-- Fabric headband wrapping forehead -->
      <path d="M10 26 C88 10, 232 10, 310 26 L304 70 C232 56, 88 56, 16 70 Z" fill="url(#hbCloth)"/>
      <path d="M18 36 C92 22, 228 22, 302 36" fill="none" stroke="#60A5FA" stroke-width="1.5" opacity="0.32"/>
      <!-- Beveled brushed steel plate -->
      <rect x="92" y="16" width="136" height="50" rx="7" fill="url(#hbSteel)" stroke="#334155" stroke-width="2.2"/>
      <rect x="96" y="20" width="128" height="42" rx="5" fill="none" stroke="#FFFFFF" stroke-width="1" opacity="0.65"/>
      <!-- 6 metallic rivets -->
      <g fill="#475569" stroke="#F8FAFC" stroke-width="0.8">
        <circle cx="104" cy="28" r="2.8"/><circle cx="104" cy="41" r="2.8"/><circle cx="104" cy="54" r="2.8"/>
        <circle cx="216" cy="28" r="2.8"/><circle cx="216" cy="41" r="2.8"/><circle cx="216" cy="54" r="2.8"/>
      </g>
      <!-- Engraved leaf spiral -->
      <path d="M148 48 C148 31, 174 31, 174 44 C174 54, 155 56, 155 44 C155 39, 164 39, 164 44 M138 50 L152 48 M174 44 L182 36" fill="none" stroke="#1E293B" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: 'hat-chaplin-bowler',
    nameVi: 'Mũ quả dưa cổ điển (Chaplin)',
    nameEn: 'Classic Bowler Hat (Chaplin)',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.78,
    widthRatio: 3.15,
    aspectRatio: 0.56,
    offsetYRatio: -0.14,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
      <defs>
        <radialGradient id="bwG" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#52525B"/>
          <stop offset="42%" stop-color="#18181B"/>
          <stop offset="100%" stop-color="#09090B"/>
        </linearGradient>
      </defs>
      <path d="M64 134 C66 44, 108 16, 160 16 C212 16, 254 44, 256 134 Z" fill="url(#bwG)"/>
      <path d="M65 112 C110 120, 210 120, 255 112 L256 130 C210 138, 110 138, 64 130 Z" fill="#27272A"/>
      <path d="M18 128 C78 156, 242 156, 302 128 C294 148, 244 166, 160 166 C76 166, 26 148, 18 128 Z" fill="#09090B" stroke="#3F3F46" stroke-width="2"/>
      <path d="M96 48 C124 28, 168 26, 200 40" fill="none" stroke="#A1A1AA" stroke-width="4" stroke-linecap="round" opacity="0.38"/>
    </svg>`,
  },
  {
    id: 'hat-roman-laurel',
    nameVi: 'Vòng nguyệt quế vàng La Mã',
    nameEn: 'Golden Roman Laurel Wreath',
    category: 'headbands',
    dnaTrait: 'headwear',
    anchor: 'forehead',
    layerOrder: 62,
    pivotX: 0.5,
    pivotY: 0.6,
    widthRatio: 2.95,
    aspectRatio: 0.42,
    offsetYRatio: -0.2,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 135">
      <defs>
        <linearGradient id="rlGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FEF08A"/>
          <stop offset="50%" stop-color="#EAB308"/>
          <stop offset="100%" stop-color="#A16207"/>
        </linearGradient>
      </defs>
      <g fill="url(#rlGold)" stroke="#854D0E" stroke-width="1.4">
        <ellipse cx="44" cy="96" rx="19" ry="7.5" transform="rotate(-48 44 96)"/>
        <ellipse cx="66" cy="70" rx="19" ry="7.5" transform="rotate(-35 66 70)"/>
        <ellipse cx="96" cy="50" rx="19" ry="7.5" transform="rotate(-22 96 50)"/>
        <ellipse cx="130" cy="38" rx="18" ry="7.5" transform="rotate(-10 130 38)"/>
        <ellipse cx="276" cy="96" rx="19" ry="7.5" transform="rotate(48 276 96)"/>
        <ellipse cx="254" cy="70" rx="19" ry="7.5" transform="rotate(35 254 70)"/>
        <ellipse cx="224" cy="50" rx="19" ry="7.5" transform="rotate(22 224 50)"/>
        <ellipse cx="190" cy="38" rx="18" ry="7.5" transform="rotate(10 190 38)"/>
      </g>
      <circle cx="160" cy="34" r="7" fill="#FEF9C3" stroke="#A16207" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'hat-three-kingdoms-crown',
    nameVi: 'Mão Chiến Tướng Tam Quốc',
    nameEn: 'Three Kingdoms Warlord Crown',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.74,
    widthRatio: 3.3,
    aspectRatio: 0.62,
    offsetYRatio: -0.16,
    rotationOffsetDeg: 0,
    maxYawDeg: 42,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 210">
      <defs>
        <linearGradient id="tkGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FEF08A"/>
          <stop offset="50%" stop-color="#D97706"/>
          <stop offset="100%" stop-color="#78350F"/>
        </linearGradient>
      </defs>
      <path d="M148 92 C110 46, 56 26, 18 22 C66 42, 114 68, 140 106" fill="none" stroke="#DC2626" stroke-width="6" stroke-linecap="round"/>
      <path d="M192 92 C230 46, 284 26, 322 22 C274 42, 226 68, 200 106" fill="none" stroke="#DC2626" stroke-width="6" stroke-linecap="round"/>
      <path d="M68 172 C74 118, 114 94, 170 94 C226 94, 266 118, 272 172 C226 150, 114 150, 68 172 Z" fill="url(#tkGold)" stroke="#FDE047" stroke-width="2.5"/>
      <polygon points="170,48 196,112 170,132 144,112" fill="url(#tkGold)" stroke="#FEF08A" stroke-width="2"/>
      <circle cx="170" cy="112" r="10" fill="#B91C1C" stroke="#FEF08A" stroke-width="1.5"/>
    </svg>`,
  },
  {
    id: 'hat-renaissance-beret',
    nameVi: 'Mũ nhung Phục Hưng',
    nameEn: 'Renaissance Velvet Beret',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.74,
    widthRatio: 3.35,
    aspectRatio: 0.5,
    offsetYRatio: -0.14,
    rotationOffsetDeg: -4,
    maxYawDeg: 42,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 170">
      <defs>
        <radialGradient id="rnG" cx="38%" cy="30%" r="72%">
          <stop offset="0%" stop-color="#DC2626"/>
          <stop offset="55%" stop-color="#7F1D1D"/>
          <stop offset="100%" stop-color="#450A0A"/>
        </radialGradient>
      </defs>
      <path d="M26 122 C16 58, 78 20, 172 22 C266 24, 326 62, 312 122 C264 148, 76 148, 26 122 Z" fill="url(#rnG)" stroke="#D97706" stroke-width="2.5"/>
      <path d="M68 128 C126 114, 214 114, 272 128" fill="none" stroke="#FBBF24" stroke-width="4" opacity="0.78"/>
    </svg>`,
  },
  {
    id: 'hat-knight-helm',
    nameVi: 'Mũ giáp Hiệp sĩ Trung cổ',
    nameEn: 'Open-Face Knight Helm',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.58,
    widthRatio: 3.25,
    aspectRatio: 0.72,
    offsetYRatio: 0.04,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 30,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 245">
      <defs>
        <linearGradient id="knG" x1="0" y1="0" x2="1" y2="0.8">
          <stop offset="0%" stop-color="#64748B"/>
          <stop offset="32%" stop-color="#F8FAFC"/>
          <stop offset="65%" stop-color="#94A3B8"/>
          <stop offset="100%" stop-color="#334155"/>
        </linearGradient>
      </defs>
      <path d="M48 214 C36 122, 74 28, 170 20 C266 28, 304 122, 292 214 L256 202 C262 140, 240 94, 170 92 C100 94, 78 140, 84 202 Z" fill="url(#knG)" stroke="#334155" stroke-width="3"/>
      <path d="M170 22 L170 94" stroke="#F59E0B" stroke-width="5"/>
      <path d="M76 112 C124 88, 216 88, 264 112" fill="none" stroke="#F59E0B" stroke-width="4"/>
    </svg>`,
  },
  {
    id: 'hat-ezio-hood',
    nameVi: 'Mũ trùm trắng Phục Hưng (Ezio)',
    nameEn: 'Pointed White Hood (Ezio)',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 3.65,
    aspectRatio: 0.88,
    offsetYRatio: 0.2,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 30,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 316">
      <defs>
        <linearGradient id="ezG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="55%" stop-color="#E2E8F0"/>
          <stop offset="100%" stop-color="#94A3B8"/>
        </linearGradient>
      </defs>
      <path d="M36 300 C24 176, 56 44, 180 18 C304 44, 336 176, 324 300 L276 286 C284 196, 268 124, 224 104 L180 132 L136 104 C92 124, 76 196, 84 286 Z" fill="url(#ezG)" stroke="#CBD5E1" stroke-width="2.5"/>
      <path d="M132 106 L180 138 L228 106" fill="none" stroke="#B91C1C" stroke-width="5" stroke-linejoin="round"/>
      <path d="M96 86 C126 56, 152 38, 180 28 C208 38, 234 56, 264 86" fill="none" stroke="#94A3B8" stroke-width="2" opacity="0.45"/>
    </svg>`,
  },
  {
    id: 'headband-pirate-bandana',
    nameVi: 'Khăn đỏ cướp biển (Sparrow)',
    nameEn: 'Crimson Pirate Bandana',
    category: 'headbands',
    dnaTrait: 'headwear',
    anchor: 'forehead',
    layerOrder: 62,
    pivotX: 0.5,
    pivotY: 0.58,
    widthRatio: 2.95,
    aspectRatio: 0.42,
    offsetYRatio: -0.1,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 135">
      <defs>
        <linearGradient id="pbG" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stop-color="#7F1D1D"/>
          <stop offset="48%" stop-color="#B91C1C"/>
          <stop offset="100%" stop-color="#7F1D1D"/>
        </linearGradient>
      </defs>
      <path d="M22 98 C24 38, 86 18, 160 18 C234 18, 296 38, 298 98 C242 74, 78 74, 22 98 Z" fill="url(#pbG)" stroke="#450A0A" stroke-width="2"/>
      <path d="M36 74 C112 52, 208 52, 284 74" fill="none" stroke="#FCA5A5" stroke-width="2.2" opacity="0.42"/>
      <circle cx="88" cy="86" r="5" fill="#FBBF24"/><circle cx="110" cy="82" r="4" fill="#CBD5E1"/>
    </svg>`,
  },
  {
    id: 'hat-elf-circlet',
    nameVi: 'Vương miện lá bạc Tiên tộc',
    nameEn: 'Silver-Leaf Elven Circlet',
    category: 'headbands',
    dnaTrait: 'headwear',
    anchor: 'forehead',
    layerOrder: 62,
    pivotX: 0.5,
    pivotY: 0.52,
    widthRatio: 2.65,
    aspectRatio: 0.34,
    offsetYRatio: -0.06,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 102">
      <defs>
        <linearGradient id="elSilv" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#94A3B8"/>
          <stop offset="50%" stop-color="#F8FAFC"/>
          <stop offset="100%" stop-color="#94A3B8"/>
        </linearGradient>
      </defs>
      <path d="M18 46 C76 28, 124 44, 150 66 C176 44, 224 28, 282 46" fill="none" stroke="url(#elSilv)" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M46 38 C86 18, 128 24, 150 48 C172 24, 214 18, 254 38" fill="none" stroke="#CBD5E1" stroke-width="2.5"/>
      <polygon points="150,42 162,62 150,82 138,62" fill="#10B981" stroke="#ECFDF5" stroke-width="2"/>
      <polygon points="150,47 156,62 150,62 144,62" fill="#A7F3D0" opacity="0.65"/>
    </svg>`,
  },
  {
    id: 'ears-elf-pointed',
    nameVi: 'Tai nhọn Tiên tộc (Elf)',
    nameEn: 'Pointed Fantasy Elf Ears',
    category: 'effects',
    dnaTrait: 'accessories',
    anchor: 'ears',
    layerOrder: 30,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 3.45,
    aspectRatio: 0.28,
    offsetYRatio: 0.0,
    rotationOffsetDeg: 0,
    maxYawDeg: 32,
    maxPitchDeg: 28,
    assetQuality: 'crafted_vector',
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 106">
      <defs>
        <linearGradient id="earG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F5D0B5"/>
          <stop offset="100%" stop-color="#D49E7A"/>
        </linearGradient>
      </defs>
      <path d="M68 42 L8 16 C22 52, 42 78, 72 80 Z" fill="url(#earG)" stroke="#C28765" stroke-width="2"/>
      <path d="M312 42 L372 16 C358 52, 338 78, 308 80 Z" fill="url(#earG)" stroke="#C28765" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'headband-steampunk-goggles',
    nameVi: 'Kính đồng thau Steampunk',
    nameEn: 'Brass Steampunk Goggles',
    category: 'headbands',
    dnaTrait: 'headwear',
    anchor: 'forehead',
    layerOrder: 62,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.6,
    aspectRatio: 0.42,
    offsetYRatio: -0.08,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 126">
      <defs>
        <radialGradient id="spBrass" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#FDE047"/>
          <stop offset="48%" stop-color="#B45309"/>
          <stop offset="100%" stop-color="#451A03"/>
        </radialGradient>
        <radialGradient id="spGlass" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#E0F2FE" stop-opacity="0.72"/>
          <stop offset="55%" stop-color="#0284C7" stop-opacity="0.48"/>
          <stop offset="100%" stop-color="#0C4A6E" stop-opacity="0.75"/>
        </radialGradient>
      </defs>
      <rect x="12" y="48" width="276" height="28" rx="8" fill="#451A03"/>
      <circle cx="96" cy="62" r="42" fill="url(#spBrass)" stroke="#F59E0B" stroke-width="3.5"/>
      <circle cx="96" cy="62" r="28" fill="url(#spGlass)" stroke="#78350F" stroke-width="4"/>
      <circle cx="204" cy="62" r="42" fill="url(#spBrass)" stroke="#F59E0B" stroke-width="3.5"/>
      <circle cx="204" cy="62" r="28" fill="url(#spGlass)" stroke="#78350F" stroke-width="4"/>
      <rect x="136" y="54" width="28" height="16" rx="4" fill="#78350F" stroke="#F59E0B" stroke-width="1.5"/>
    </svg>`,
  },
  {
    id: 'hat-arcane-wizard',
    nameVi: 'Mũ Pháp sư Chóp Nhọn',
    nameEn: 'Starlit Arcane Wizard Hat',
    category: 'hats',
    dnaTrait: 'headwear',
    anchor: 'crown',
    layerOrder: 64,
    pivotX: 0.5,
    pivotY: 0.82,
    widthRatio: 3.9,
    aspectRatio: 0.72,
    offsetYRatio: -0.2,
    rotationOffsetDeg: 0,
    maxYawDeg: 45,
    maxPitchDeg: 35,
    assetQuality: 'crafted_vector',
    castShadow: true,
    ambientAdapt: true,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 274">
      <defs>
        <linearGradient id="wzG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#5B21B6"/>
          <stop offset="55%" stop-color="#2E1065"/>
          <stop offset="100%" stop-color="#0F172A"/>
        </linearGradient>
      </defs>
      <ellipse cx="190" cy="222" rx="178" ry="34" fill="url(#wzG)" stroke="#F59E0B" stroke-width="2.5"/>
      <path d="M98 214 L182 14 C198 46, 224 58, 256 54 L282 214 Z" fill="url(#wzG)" stroke="#7C3AED" stroke-width="1.8"/>
      <path d="M100 190 C156 204, 224 204, 280 190 L283 212 C224 226, 156 226, 97 212 Z" fill="#D97706"/>
      <circle cx="176" cy="116" r="4.5" fill="#FDE047"/><circle cx="212" cy="148" r="3.5" fill="#FDE047"/><circle cx="152" cy="156" r="3" fill="#FDE047"/>
    </svg>`,
  },

  // ================= SKIN-CONFORMING FACE MARKINGS & MAKEUP (MULTIPLY / SCREEN BLENDING) =================
  {
    id: 'markings-naruto-whiskers',
    nameVi: 'Ba vệt râu má (Naruto)',
    nameEn: 'Shinobi Cheek Whisker Marks',
    category: 'face-markings',
    dnaTrait: 'facial_markings',
    anchor: 'cheeks',
    layerOrder: 54,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.25,
    aspectRatio: 0.34,
    offsetYRatio: 0.06,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 88">
      <defs><filter id="wBlur"><feGaussianBlur stdDeviation="0.9"/></filter></defs>
      <g stroke="#292524" stroke-width="3.2" stroke-linecap="round" opacity="0.65" filter="url(#wBlur)">
        <path d="M26 24 C44 26, 62 30, 78 34"/>
        <path d="M20 44 C40 44, 60 46, 76 48"/>
        <path d="M28 64 C46 62, 62 60, 76 58"/>
        <path d="M234 24 C216 26, 198 30, 182 34"/>
        <path d="M240 44 C220 44, 200 46, 184 48"/>
        <path d="M232 64 C214 62, 198 60, 184 58"/>
      </g>
    </svg>`,
  },
  {
    id: 'markings-luffy-scar',
    nameVi: 'Vết sẹo dưới mắt (Luffy)',
    nameEn: 'Under-Eye Stitched Scar',
    category: 'face-markings',
    dnaTrait: 'facial_markings',
    anchor: 'cheeks',
    layerOrder: 54,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.0,
    aspectRatio: 0.35,
    offsetYRatio: -0.05,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 84">
      <defs><filter id="lsBlur"><feGaussianBlur stdDeviation="0.8"/></filter></defs>
      <g filter="url(#lsBlur)">
        <path d="M150 38 C166 44, 184 44, 198 36" fill="none" stroke="#7F1D1D" stroke-width="2.8" stroke-linecap="round" opacity="0.72"/>
        <path d="M162 34 L160 46 M176 36 L175 48 M189 34 L190 45" stroke="#7F1D1D" stroke-width="2" stroke-linecap="round" opacity="0.68"/>
      </g>
    </svg>`,
  },
  {
    id: 'markings-zoro-scar',
    nameVi: 'Vết sẹo mắt chiến binh',
    nameEn: 'Vertical Warrior Eye Scar',
    category: 'face-markings',
    dnaTrait: 'facial_markings',
    anchor: 'eyes',
    layerOrder: 54,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.0,
    aspectRatio: 0.55,
    offsetYRatio: 0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 132">
      <defs><filter id="zsBlur"><feGaussianBlur stdDeviation="0.9"/></filter></defs>
      <path d="M174 16 L160 116" stroke="#7F1D1D" stroke-width="3.6" stroke-linecap="round" opacity="0.68" filter="url(#zsBlur)"/>
    </svg>`,
  },
  {
    id: 'markings-tanjiro-flame',
    nameVi: 'Dấu ấn ngọn lửa (Tanjiro)',
    nameEn: 'Burgundy Forehead Flame Mark',
    category: 'face-markings',
    dnaTrait: 'facial_markings',
    anchor: 'forehead',
    layerOrder: 54,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.0,
    aspectRatio: 0.42,
    offsetYRatio: -0.04,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 100">
      <defs><filter id="tfBlur"><feGaussianBlur stdDeviation="1.4"/></filter></defs>
      <path d="M46 66 C40 44, 58 22, 74 16 C70 32, 82 32, 92 22 C88 42, 96 52, 82 68 C70 76, 54 74, 46 66 Z" fill="#881337" opacity="0.72" filter="url(#tfBlur)"/>
    </svg>`,
  },
  {
    id: 'markings-kratos-warpaint',
    nameVi: 'Họa tiết chiến binh đỏ (Kratos)',
    nameEn: 'Crimson Warrior Warpaint',
    category: 'face-markings',
    dnaTrait: 'facial_markings',
    anchor: 'eyes',
    layerOrder: 54,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.25,
    aspectRatio: 0.72,
    offsetYRatio: -0.04,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 188">
      <defs><filter id="kwBlur"><feGaussianBlur stdDeviation="1.6"/></filter></defs>
      <path d="M168 10 C192 24, 210 56, 206 94 C202 126, 184 156, 166 178 L146 164 C162 142, 174 114, 174 88 C174 62, 162 36, 146 20 Z" fill="#991B1B" opacity="0.76" filter="url(#kwBlur)"/>
    </svg>`,
  },
  {
    id: 'markings-wizard-scar',
    nameVi: 'Dấu tia chớp trên trán',
    nameEn: 'Forehead Lightning Mark',
    category: 'face-markings',
    dnaTrait: 'facial_markings',
    anchor: 'forehead',
    layerOrder: 55,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 1.6,
    aspectRatio: 0.4,
    offsetYRatio: -0.02,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80">
      <defs><filter id="wsBlur"><feGaussianBlur stdDeviation="0.8"/></filter></defs>
      <polyline points="124,18 114,42 126,42 114,66" fill="none" stroke="#881337" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.72" filter="url(#wsBlur)"/>
    </svg>`,
  },
  {
    id: 'markings-joker-makeup',
    nameVi: 'Hóa trang hề điện ảnh',
    nameEn: 'Theatrical Jester Face Paint',
    category: 'face-markings',
    dnaTrait: 'makeup',
    anchor: 'eyes',
    layerOrder: 53,
    pivotX: 0.5,
    pivotY: 0.42,
    widthRatio: 2.1,
    aspectRatio: 0.82,
    offsetYRatio: 0.24,
    rotationOffsetDeg: 0,
    maxYawDeg: 38,
    maxPitchDeg: 30,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 196">
      <defs><filter id="jmBlur"><feGaussianBlur stdDeviation="2"/></filter></defs>
      <g filter="url(#jmBlur)">
        <polygon points="62,24 84,56 40,56" fill="#0369A1" opacity="0.58"/>
        <polygon points="178,24 200,56 156,56" fill="#0369A1" opacity="0.58"/>
        <polygon points="62,92 78,66 46,66" fill="#0369A1" opacity="0.52"/>
        <polygon points="178,92 194,66 162,66" fill="#0369A1" opacity="0.52"/>
        <path d="M62 140 C86 168, 154 168, 178 140 C154 156, 86 156, 62 140 Z" fill="#B91C1C" opacity="0.72"/>
      </g>
    </svg>`,
  },
  {
    id: 'markings-cyber-lines',
    nameVi: 'Mạch Cybernetic ánh sáng',
    nameEn: 'Cybernetic Cheek Circuit Lines',
    category: 'face-markings',
    dnaTrait: 'facial_markings',
    anchor: 'cheeks',
    layerOrder: 54,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 2.3,
    aspectRatio: 0.42,
    offsetYRatio: 0.08,
    rotationOffsetDeg: 0,
    maxYawDeg: 40,
    maxPitchDeg: 32,
    assetQuality: 'crafted_vector',
    blendMode: 'screen',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 110">
      <defs><filter id="cyGlow"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <g fill="none" stroke="#22D3EE" stroke-width="2.2" stroke-linecap="round" opacity="0.88" filter="url(#cyGlow)">
        <polyline points="24,22 52,36 62,68 42,86"/>
        <polyline points="236,22 208,36 198,68 218,86"/>
      </g>
      <circle cx="52" cy="36" r="3.5" fill="#F472B6" filter="url(#cyGlow)"/>
      <circle cx="208" cy="36" r="3.5" fill="#F472B6" filter="url(#cyGlow)"/>
    </svg>`,
  },
  {
    id: 'markings-vampire-gothic',
    nameVi: 'Hóa trang Gothic quý tộc',
    nameEn: 'Gothic Aristocrat Makeup',
    category: 'face-markings',
    dnaTrait: 'makeup',
    anchor: 'eyes',
    layerOrder: 53,
    pivotX: 0.5,
    pivotY: 0.4,
    widthRatio: 2.1,
    aspectRatio: 0.8,
    offsetYRatio: 0.2,
    rotationOffsetDeg: 0,
    maxYawDeg: 38,
    maxPitchDeg: 30,
    assetQuality: 'crafted_vector',
    blendMode: 'multiply',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 192">
      <defs><filter id="vgBlur"><feGaussianBlur stdDeviation="2.5"/></filter></defs>
      <g filter="url(#vgBlur)">
        <ellipse cx="66" cy="54" rx="28" ry="14" fill="#4C0519" opacity="0.48"/>
        <ellipse cx="174" cy="54" rx="28" ry="14" fill="#4C0519" opacity="0.48"/>
        <path d="M98 148 C110 156, 130 156, 142 148" fill="none" stroke="#881337" stroke-width="5" stroke-linecap="round" opacity="0.72"/>
      </g>
    </svg>`,
  },

  // ================= AMBIENT EFFECTS (SCREEN BLENDED) =================
  {
    id: 'effect-gojo-aura',
    nameVi: 'Hào quang Vô Hạn xanh lam',
    nameEn: 'Azure Infinity Energy Aura',
    category: 'effects',
    dnaTrait: 'visual_effects',
    anchor: 'ambient',
    layerOrder: 15,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 4.5,
    aspectRatio: 0.9,
    offsetYRatio: -0.05,
    rotationOffsetDeg: 0,
    maxYawDeg: 60,
    maxPitchDeg: 50,
    assetQuality: 'crafted_vector',
    blendMode: 'screen',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 396">
      <defs>
        <radialGradient id="auG" cx="50%" cy="50%" r="50%">
          <stop offset="52%" stop-color="#38BDF8" stop-opacity="0"/>
          <stop offset="80%" stop-color="#38BDF8" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#8B5CF6" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="220" cy="198" r="185" fill="url(#auG)"/>
    </svg>`,
  },
  {
    id: 'effect-lightning-aura',
    nameVi: 'Tia sét xanh năng lượng',
    nameEn: 'Electric Lightning Sparks',
    category: 'effects',
    dnaTrait: 'visual_effects',
    anchor: 'ambient',
    layerOrder: 70,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 4.2,
    aspectRatio: 0.85,
    offsetYRatio: 0,
    rotationOffsetDeg: 0,
    maxYawDeg: 60,
    maxPitchDeg: 50,
    assetQuality: 'crafted_vector',
    blendMode: 'screen',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 356">
      <defs><filter id="ltGlow"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <g fill="none" stroke="#93C5FD" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.72" filter="url(#ltGlow)">
        <polyline points="42,74 78,108 58,136 92,168"/>
        <polyline points="376,82 342,118 362,148 326,184"/>
        <polyline points="68,266 96,242 84,218"/>
      </g>
    </svg>`,
  },
  {
    id: 'effect-fairy-sparkles',
    nameVi: 'Ánh sáng rừng Tiên tộc',
    nameEn: 'Enchanted Forest Sparkles',
    category: 'effects',
    dnaTrait: 'visual_effects',
    anchor: 'ambient',
    layerOrder: 70,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 4.2,
    aspectRatio: 0.85,
    offsetYRatio: 0,
    rotationOffsetDeg: 0,
    maxYawDeg: 60,
    maxPitchDeg: 50,
    assetQuality: 'crafted_vector',
    blendMode: 'screen',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 356">
      <defs><filter id="fsGlow"><feGaussianBlur stdDeviation="1.8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <g fill="#A7F3D0" opacity="0.75" filter="url(#fsGlow)">
        <path d="M72 72 L76 86 L90 90 L76 94 L72 108 L68 94 L54 90 L68 86 Z"/>
        <path d="M348 92 L351 102 L361 105 L351 108 L348 118 L345 108 L335 105 L345 102 Z"/>
      </g>
    </svg>`,
  },
  {
    id: 'effect-arcane-sparkles',
    nameVi: 'Tinh tú ma pháp vàng tím',
    nameEn: 'Arcane Constellation Sparkles',
    category: 'effects',
    dnaTrait: 'visual_effects',
    anchor: 'ambient',
    layerOrder: 70,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 4.2,
    aspectRatio: 0.85,
    offsetYRatio: -0.08,
    rotationOffsetDeg: 0,
    maxYawDeg: 60,
    maxPitchDeg: 50,
    assetQuality: 'crafted_vector',
    blendMode: 'screen',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 356">
      <defs><filter id="asGlow"><feGaussianBlur stdDeviation="1.8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <g fill="#FDE047" opacity="0.75" filter="url(#asGlow)">
        <path d="M64 112 L68 124 L80 128 L68 132 L64 144 L60 132 L48 128 L60 124 Z"/>
        <path d="M356 84 L360 96 L372 100 L360 104 L356 116 L352 104 L340 100 L352 96 Z"/>
      </g>
    </svg>`,
  },
  {
    id: 'effect-crimson-mist',
    nameVi: 'Sương đêm đỏ thẫm Gothic',
    nameEn: 'Gothic Crimson Moonlight Glow',
    category: 'effects',
    dnaTrait: 'visual_effects',
    anchor: 'ambient',
    layerOrder: 15,
    pivotX: 0.5,
    pivotY: 0.5,
    widthRatio: 4.6,
    aspectRatio: 0.9,
    offsetYRatio: 0,
    rotationOffsetDeg: 0,
    maxYawDeg: 60,
    maxPitchDeg: 50,
    assetQuality: 'crafted_vector',
    blendMode: 'screen',
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 396">
      <defs>
        <radialGradient id="crG" cx="50%" cy="50%" r="50%">
          <stop offset="55%" stop-color="#9F1239" stop-opacity="0"/>
          <stop offset="84%" stop-color="#9F1239" stop-opacity="0.26"/>
          <stop offset="100%" stop-color="#09090B" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="220" cy="198" r="190" fill="url(#crG)"/>
    </svg>`,
  },
];

const ASSET_MAP = new Map(AR_ASSETS.map((a) => [a.id, a]));

export function getArAssetById(id: string): ARAssetDefinition | undefined {
  return ASSET_MAP.get(id);
}

export function getArAssetsForIds(ids: string[]): ARAssetDefinition[] {
  return ids
    .map((id) => ASSET_MAP.get(id))
    .filter((a): a is ARAssetDefinition => Boolean(a))
    .sort((a, b) => a.layerOrder - b.layerOrder);
}

export function resolveArAssetImageSrc(asset: ARAssetDefinition): string {
  if (asset.imageUrl) {
    return asset.imageUrl;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(asset.svgMarkup)}`;
}

// Browser-side cached HTMLImageElement loader for fast 60fps Canvas drawing
const imageCache = new Map<string, HTMLImageElement>();

export function getOrLoadArAssetImage(asset: ARAssetDefinition): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const cached = imageCache.get(asset.id);
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null;
  }
  const img = new Image();
  if (asset.imageUrl) {
    img.crossOrigin = 'anonymous';
    img.onerror = () => {
      // Seamless fallback to SVG artwork if raster WebP ever fails to load
      img.onerror = null;
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(asset.svgMarkup)}`;
    };
  }
  img.src = resolveArAssetImageSrc(asset);
  imageCache.set(asset.id, img);
  return null;
}

export function preloadArAssets(ids: string[]): void {
  if (typeof Image === 'undefined') return;
  for (const id of ids) {
    const asset = ASSET_MAP.get(id);
    if (asset) {
      getOrLoadArAssetImage(asset);
    }
  }
}
