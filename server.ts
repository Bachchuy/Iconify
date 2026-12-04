import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_IMAGE_PROVIDER, IMAGE_MODELS, isImageProviderId, type ImageProviderId } from './src/shared/imageProviders';
import { classifyProviderError, generateCloudflareImage, ImageProviderError, detectImageMime } from './src/server/ai/imageProviders';
import { buildMultiversePrompt, getCharacterById } from './src/utils/characters';
import { sanitizeCharacterDna, sanitizeFusionSources } from './src/features/character-dna/dnaLogic';
import { allowsLocalGuestGeneration, LOCAL_GUEST_QUOTA_ID } from './src/utils/localGuestGeneration';
import { RateLimitAndQuotaTracker, validateUploadMeta } from './src/utils/iconifyLogic';
import type {
  TransformComponent,
  TransformIntensity,
  TransformationLevel,
} from './src/types/iconify';

const PORT = Math.max(1, Math.min(65535, Number.parseInt(process.env.PORT ?? '3000', 10) || 3000));
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase project ID from provisioned config
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));
    firebaseProjectId = typeof parsed.projectId === 'string' ? parsed.projectId : '';
  } catch {
    firebaseProjectId = '';
  }
}

const DAILY_QUOTA = Math.max(
  1,
  Math.min(100, Number.parseInt(process.env.DAILY_GENERATION_QUOTA ?? '10', 10) || 10)
);
const MAX_PER_MINUTE = 3;
const quotaTracker = new RateLimitAndQuotaTracker(DAILY_QUOTA, MAX_PER_MINUTE);
const DAILY_MEDIA_UPLOAD_QUOTA = Math.max(
  10,
  Math.min(500, Number.parseInt(process.env.DAILY_MEDIA_UPLOAD_QUOTA ?? '60', 10) || 60)
);
const mediaUploadLimiter = new RateLimitAndQuotaTracker(DAILY_MEDIA_UPLOAD_QUOTA, 10);
const modelDownloadsInFlight = new Map<string, Promise<void>>();

// Secure object storage directories on disk
const DATA_ROOT = path.resolve(process.cwd(), 'data', 'media');
const PUBLIC_MEDIA_DIR = path.resolve(DATA_ROOT, 'public');
const PRIVATE_MEDIA_DIR = path.resolve(DATA_ROOT, 'private');
const MODEL_CACHE_DIR = path.resolve(process.cwd(), 'data', 'models');
fs.mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_MEDIA_DIR, { recursive: true });
fs.mkdirSync(MODEL_CACHE_DIR, { recursive: true });

const MEDIAPIPE_WASM_DIR = path.resolve(
  process.cwd(),
  'node_modules',
  '@mediapipe',
  'tasks-vision',
  'wasm'
);
const MEDIAPIPE_MODEL_UPSTREAM =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Google Firebase Auth public JWKS (zero IAM needed)
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface AuthedRequest extends Request {
  generationQuotaId?: string;
  authUser?: {
    uid: string;
    email?: string;
    emailVerified: boolean;
  };
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      errorCode: 'AUTH_REQUIRED',
      message: 'Authentication required. Please sign in with Google.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || !firebaseProjectId) {
    res.status(401).json({
      errorCode: 'AUTH_INVALID',
      message: 'Invalid authentication configuration or token.',
    });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });

    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email : undefined;
    const emailVerified = payload.email_verified === true;

    if (!uid || !emailVerified) {
      res.status(403).json({
        errorCode: 'EMAIL_NOT_VERIFIED',
        message: 'A verified Google account is required.',
      });
      return;
    }

    req.authUser = { uid, email, emailVerified };
    next();
  } catch {
    res.status(401).json({
      errorCode: 'AUTH_EXPIRED',
      message: 'Session expired or invalid token. Please sign in again.',
    });
  }
}

function localGuestAllowed(req: Request): boolean {
  return allowsLocalGuestGeneration({production: IS_PROD, flag: process.env.ICONIFY_LOCAL_GUEST_GENERATION,
    remoteAddress: req.socket.remoteAddress, host: req.headers.host, origin: req.headers.origin,
    fetchSite: req.get('Sec-Fetch-Site'), forwarded: Boolean(req.get('Forwarded') || req.get('X-Forwarded-For') || req.get('X-Forwarded-Host')), port: PORT});
}

function requireGenerationAccess(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.headers.authorization && localGuestAllowed(req)) {
    req.generationQuotaId = LOCAL_GUEST_QUOTA_ID;
    next(); return;
  }
  return requireFirebaseAuth(req, res, () => { req.generationQuotaId = req.authUser!.uid; next(); });
}

function cloudflareConfig() { return {accountId:process.env.CLOUDFLARE_ACCOUNT_ID?.trim()??'',token:process.env.CLOUDFLARE_API_TOKEN?.trim()??''}; }
function defaultImageProvider(): ImageProviderId { const v=process.env.ICONIFY_AI_PROVIDER; return isImageProviderId(v)?v:DEFAULT_IMAGE_PROVIDER; }
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isValidImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function safeResolveInDir(baseDir: string, filename: string): string | null {
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fsPromises.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function ensureCachedModel(cachedFile: string, upstreamUrl: string): Promise<void> {
  if (await fileExists(cachedFile)) return;
  const existing = modelDownloadsInFlight.get(cachedFile);
  if (existing) {
    await existing;
    return;
  }

  const downloadPromise = (async () => {
    const upstream = await fetch(upstreamUrl, { signal: AbortSignal.timeout(60_000) });
    if (!upstream.ok) {
      throw new Error(`Upstream model fetch failed (${upstream.status})`);
    }
    const arrayBuf = await upstream.arrayBuffer();
    const tmpPath = `${cachedFile}.${crypto.randomUUID()}.tmp`;
    try {
      await fsPromises.writeFile(tmpPath, Buffer.from(arrayBuf));
      await fsPromises.rename(tmpPath, cachedFile);
    } catch (err) {
      await fsPromises.unlink(tmpPath).catch(() => {});
      throw err;
    }
  })().finally(() => {
    modelDownloadsInFlight.delete(cachedFile);
  });

  modelDownloadsInFlight.set(cachedFile, downloadPromise);
  await downloadPromise;
}

function parseAndValidateMediaDataUrl(
  dataUrl: unknown
): { ok: true; buf: Buffer; ext: 'jpg' | 'png' | 'webp' } | { ok: false; errorCode: string; message: string } {
  if (typeof dataUrl !== 'string') {
    return { ok: false, errorCode: 'EMPTY_FILE', message: 'Missing image data.' };
  }
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    return { ok: false, errorCode: 'INVALID_TYPE', message: 'Invalid image data URL.' };
  }
  const mimeType = match[1];
  const buf = Buffer.from(match[2], 'base64');
  const check = validateUploadMeta(mimeType, buf.length);
  if (!check.valid || !isValidImageMagicBytes(buf, mimeType)) {
    return { ok: false, errorCode: 'INVALID_TYPE', message: 'Image failed validation.' };
  }
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return { ok: true, buf, ext };
}

async function deleteOwnedMediaFile(
  baseDir: string,
  filename: string,
  uid: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const targetPath = safeResolveInDir(baseDir, filename);
  if (!targetPath || !(await fileExists(`${targetPath}.meta.json`))) {
    return { status: 404, body: { error: 'Not found' } };
  }
  try {
    const meta = JSON.parse(await fsPromises.readFile(`${targetPath}.meta.json`, 'utf-8'));
    if (meta.ownerUid !== uid) {
      return { status: 403, body: { error: 'Forbidden' } };
    }
    if (await fileExists(targetPath)) await fsPromises.unlink(targetPath);
    await fsPromises.unlink(`${targetPath}.meta.json`);
    return { status: 200, body: { deleted: true } };
  } catch {
    return { status: 500, body: { error: 'Failed to delete media' } };
  }
}

const VALID_COMPONENTS = new Set<TransformComponent>([
  'hair',
  'beard',
  'mustache',
  'full_style',
  'bowler_hat',
]);
const VALID_INTENSITIES = new Set<TransformIntensity>(['natural', 'iconic', 'exaggerated']);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '16mb' }));

  // Serve official MediaPipe Tasks Vision IIFE bundle same-origin for classic Web Workers
  const MEDIAPIPE_IIFE_BUNDLE = path.resolve(
    process.cwd(),
    'node_modules',
    '@mediapipe',
    'tasks-vision',
    'vision_bundle.js'
  );
  app.get('/mediapipe-wasm/vision_bundle.js', (_req, res) => {
    if (!fs.existsSync(MEDIAPIPE_IIFE_BUNDLE)) {
      res.status(404).json({ error: 'MediaPipe vision_bundle.js not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.sendFile(MEDIAPIPE_IIFE_BUNDLE);
  });

  // Serve local MediaPipe Tasks Vision WASM binaries same-origin
  if (fs.existsSync(MEDIAPIPE_WASM_DIR)) {
    app.use(
      '/mediapipe-wasm',
      express.static(MEDIAPIPE_WASM_DIR, {
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
        },
      })
    );
  }

  // Same-origin cached proxy for MediaPipe Face Landmarker model
  app.get('/api/mediapipe/face_landmarker.task', async (_req, res) => {
    const cachedFile = path.resolve(MODEL_CACHE_DIR, 'face_landmarker.task');
    try {
      await ensureCachedModel(cachedFile, MEDIAPIPE_MODEL_UPSTREAM);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.sendFile(cachedFile);
    } catch {
      res.status(502).json({ error: 'Face landmarker model unavailable' });
    }
  });

  // Same-origin cached proxy for MediaPipe Multiclass Selfie Segmenter (hair & face-skin masks)
  app.get('/api/mediapipe/selfie_multiclass_256x256.tflite', async (_req, res) => {
    const cachedFile = path.resolve(MODEL_CACHE_DIR, 'selfie_multiclass_256x256.tflite');
    const upstreamUrl =
      'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
    try {
      await ensureCachedModel(cachedFile, upstreamUrl);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.sendFile(cachedFile);
    } catch {
      res.status(502).json({ error: 'Selfie segmenter model unavailable' });
    }
  });

  app.get('/api/health', (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const geminiConfigured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    res.json({
      ok: true,
      version: '2.0',
      geminiConfigured,
      localGuestGeneration: localGuestAllowed(req),
      dailyQuota: DAILY_QUOTA,
      model: IMAGE_MODELS[defaultImageProvider()],
      defaultImageProvider: defaultImageProvider(),
      imageProviders: [{id:'cloudflare',model:IMAGE_MODELS.cloudflare,configured:/^[a-f0-9]{32}$/i.test(cloudflareConfig().accountId)&&Boolean(cloudflareConfig().token)}, {id:'gemini',model:IMAGE_MODELS.gemini,configured:geminiConfigured}],
      mediapipeWasmReady: fs.existsSync(MEDIAPIPE_WASM_DIR),
    });
  });

  app.get('/api/quota', requireGenerationAccess, (req: AuthedRequest, res) => {
    const uid = req.generationQuotaId!;
    res.json(quotaTracker.getQuota(uid));
  });

  app.post('/api/transform', requireGenerationAccess, async (req: AuthedRequest, res) => {
    const uid = req.generationQuotaId!;

    const {
      imageBase64,
      mimeType,
      characterId,
      components,
      intensity,
      transformationLevel,
      dnaConfig,
      fusionSources,
      arPreviewBase64,
      provider: requestedProvider,
    } = req.body ?? {};
    if(requestedProvider!==undefined && !isImageProviderId(requestedProvider)) {res.status(400).json({errorCode:'INVALID_PROVIDER',message:'Unknown image provider.'});return;}
    const provider = requestedProvider ?? defaultImageProvider();

    if (typeof imageBase64 !== 'string' || typeof mimeType !== 'string') {
      res.status(400).json({ errorCode: 'EMPTY_FILE', message: 'Missing image payload.' });
      return;
    }

    const character = typeof characterId === 'string' ? getCharacterById(characterId) : undefined;
    if (!character) {
      res.status(400).json({ errorCode: 'INVALID_CHARACTER', message: 'Unknown character preset.' });
      return;
    }

    const parsedIntensity: TransformIntensity = VALID_INTENSITIES.has(intensity)
      ? intensity
      : 'iconic';

    const parsedLevel: TransformationLevel =
      transformationLevel === 1 || transformationLevel === 2 || transformationLevel === 3
        ? transformationLevel
        : 1;

    const parsedComponents: TransformComponent[] = Array.isArray(components)
      ? components.filter((c): c is TransformComponent => VALID_COMPONENTS.has(c))
      : character.defaultComponents;

    let imageBuffer: Buffer;
    try {
      imageBuffer = Buffer.from(imageBase64, 'base64');
    } catch {
      res.status(400).json({ errorCode: 'EMPTY_FILE', message: 'Invalid base64 image.' });
      return;
    }

    const metaCheck = validateUploadMeta(mimeType, imageBuffer.length);
    if (!metaCheck.valid) {
      res.status(400).json({ errorCode: metaCheck.code, message: 'Image validation failed.' });
      return;
    }

    if (!isValidImageMagicBytes(imageBuffer, mimeType)) {
      res.status(400).json({ errorCode: 'INVALID_TYPE', message: 'Unsupported image binary format.' });
      return;
    }

    // Validate optional AR preview visual guidance image
    let validArGuidanceBase64: string | null = null;
    if (typeof arPreviewBase64 === 'string' && arPreviewBase64.length > 64) {
      try {
        const arBuf = Buffer.from(arPreviewBase64, 'base64');
        const arCheck = validateUploadMeta('image/jpeg', arBuf.length);
        if (arCheck.valid && isValidImageMagicBytes(arBuf, 'image/jpeg')) {
          validArGuidanceBase64 = arPreviewBase64;
        }
      } catch {
        validArGuidanceBase64 = null;
      }
    }

    const ai = provider==='gemini'?getGeminiClient():null;
    if (provider==='gemini' && !ai) {
      res.status(503).json({
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        quota: quotaTracker.getQuota(uid),
        message:
          'Gemini: set GEMINI_API_KEY in .env.',
      });
      return;
    }

    if(provider==='cloudflare' && (!/^[a-f0-9]{32}$/i.test(cloudflareConfig().accountId)||!cloudflareConfig().token)) {res.status(503).json({errorCode:'PROVIDER_NOT_CONFIGURED',message:'Cloudflare: set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in .env.',quota:quotaTracker.getQuota(uid)});return;}

    const gate = quotaTracker.reserveSlot(uid);
    if (!gate.allowed) {
      res.status(429).json({
        errorCode: gate.reason,
        retryAfterSec: gate.retryAfterSec,
        quota: quotaTracker.getQuota(uid),
        message:
          gate.reason === 'QUOTA_EXCEEDED'
            ? 'Daily generation quota reached.'
            : 'Too many requests. Please wait a moment.',
      });
      return;
    }

    let quotaSettled = false;
    const releaseIfPending = () => {
      if (!quotaSettled) {
        quotaSettled = true;
        quotaTracker.releaseReservation(uid);
      }
    };

    const sanitizedDna = dnaConfig ? sanitizeCharacterDna(dnaConfig, character) : undefined;
    const sanitizedFusion = sanitizeFusionSources(fusionSources);

    const prompt = buildMultiversePrompt({
      character,
      level: parsedLevel,
      intensity: parsedIntensity,
      components: parsedComponents,
      dna: sanitizedDna,
      fusionSources: sanitizedFusion.length > 0 ? sanitizedFusion : undefined,
      hasArGuidance: Boolean(validArGuidanceBase64),
    });

    const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [
      {
        inlineData: {
          data: imageBase64,
          mimeType,
        },
      },
    ];

    if (validArGuidanceBase64) {
      parts.push({
        inlineData: {
          data: validArGuidanceBase64,
          mimeType: 'image/jpeg',
        },
      });
    }

    parts.push({ text: prompt });

    try {
      if(provider==='cloudflare') {
        const result=await generateCloudflareImage({original:imageBuffer,mimeType,guidance:validArGuidanceBase64?Buffer.from(validArGuidanceBase64,'base64'):undefined,prompt},cloudflareConfig());
        quotaSettled = true;
        const updatedQuota = quotaTracker.commitReservation(uid);
        res.json({imageDataUrl:'data:'+result.mimeType+';base64,'+result.base64,mimeType:result.mimeType,modelUsed:result.model,provider,transformationLevel:parsedLevel,isAiGenerated:true,disclaimer:'AI-generated entertainment content',quota:updatedQuota});return;
      }
      const response = await ai!.models.generateContent({
        model: IMAGE_MODELS.gemini,
        contents: { parts },
      });

      const candidate = response.candidates?.[0];
      const finishReason = candidate?.finishReason;
      if (
        finishReason === 'SAFETY' ||
        finishReason === 'PROHIBITED_CONTENT' ||
        finishReason === 'IMAGE_SAFETY' ||
        finishReason === 'BLOCKLIST'
      ) {
        releaseIfPending();
        res.status(422).json({
          errorCode: 'MODEL_REFUSAL',
          quota: quotaTracker.getQuota(uid),
          message: 'Model safety policy declined to transform this image.',
        });
        return;
      }

      let outputBase64: string | null = null;
      let outputMime = 'image/png';
      let refusalText = '';

      for (const part of candidate?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          outputBase64 = part.inlineData.data;
          outputMime = part.inlineData.mimeType ?? 'image/png';
          break;
        }
        if (part.text) {
          refusalText += part.text;
        }
      }

      if (!outputBase64) {
        releaseIfPending();
        res.status(422).json({
          errorCode: 'MODEL_REFUSAL',
          quota: quotaTracker.getQuota(uid),
          message:
            refusalText.trim() ||
            'The model did not return an edited image. Please try another clear portrait photo.',
        });
        return;
      }

      if(!detectImageMime(Buffer.from(outputBase64,'base64'))) throw new ImageProviderError('PROVIDER_INVALID_RESPONSE',502,'Gemini: invalid image output.');
      quotaSettled = true;
      const updatedQuota = quotaTracker.commitReservation(uid);
      res.json({
        imageDataUrl: `data:${outputMime};base64,${outputBase64}`,
        mimeType: outputMime,
        modelUsed: IMAGE_MODELS.gemini,
        provider,
        transformationLevel: parsedLevel,
        isAiGenerated: true,
        disclaimer: 'AI-generated entertainment content',
        quota: updatedQuota,
      });
    } catch (err: unknown) {
      releaseIfPending();
      const raw = err as {status?:number;code?:number;message?:string};
      const detail=typeof raw?.message==='string'?raw.message:'';
      const status=Number(raw?.status??raw?.code??0)||Number(detail.match(/(?:\"code\"\s*:\s*|\b)(400|401|402|403|404|422|429|500|503)\b/)?.[1]??502);
      const failure=err instanceof ImageProviderError?err:classifyProviderError(provider,status,detail);
      res.status(failure.status).json({errorCode:failure.code,message:failure.message,quota:quotaTracker.getQuota(uid),provider});
    } finally {
      releaseIfPending();
    }
  });

  // Upload public image ONLY upon explicit user publish confirmation
  app.post('/api/media/public', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    const uid = req.authUser!.uid;
    const gate = mediaUploadLimiter.reserveSlot(uid);
    if (!gate.allowed) {
      res.status(429).json({
        errorCode: gate.reason,
        retryAfterSec: gate.retryAfterSec,
        message:
          gate.reason === 'QUOTA_EXCEEDED'
            ? 'Daily media upload quota reached.'
            : 'Too many uploads. Please wait a moment.',
      });
      return;
    }

    let committed = false;
    let writtenImagePath: string | null = null;
    try {
      const parsed = parseAndValidateMediaDataUrl(req.body?.dataUrl);
      if (!parsed.ok) {
        res.status(400).json({ errorCode: parsed.errorCode, message: parsed.message });
        return;
      }

      const filename = `${crypto.randomUUID()}.${parsed.ext}`;
      const targetPath = safeResolveInDir(PUBLIC_MEDIA_DIR, filename);
      if (!targetPath) {
        res.status(400).json({ errorCode: 'INVALID_PATH', message: 'Invalid media filename.' });
        return;
      }

      await fsPromises.writeFile(targetPath, parsed.buf);
      writtenImagePath = targetPath;
      await fsPromises.writeFile(`${targetPath}.meta.json`, JSON.stringify({ ownerUid: uid }));
      committed = true;
      mediaUploadLimiter.commitReservation(uid);
      res.status(201).json({ url: `/api/media/public/${filename}` });
    } catch {
      if (writtenImagePath) {
        await fsPromises.unlink(writtenImagePath).catch(() => {});
      }
      res.status(500).json({ errorCode: 'UPLOAD_FAILED', message: 'Failed to store public media.' });
    } finally {
      if (!committed) {
        mediaUploadLimiter.releaseReservation(uid);
      }
    }
  });

  app.get('/api/media/public/:filename', async (req, res) => {
    const targetPath = safeResolveInDir(PUBLIC_MEDIA_DIR, req.params.filename);
    if (!targetPath || !(await fileExists(targetPath))) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(targetPath);
  });

  app.delete('/api/media/public/:filename', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    const result = await deleteOwnedMediaFile(PUBLIC_MEDIA_DIR, req.params.filename, req.authUser!.uid);
    res.status(result.status).json(result.body);
  });

  // Upload strictly private generation image (owner-only access)
  app.post('/api/media/private', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    const uid = req.authUser!.uid;
    const gate = mediaUploadLimiter.reserveSlot(uid);
    if (!gate.allowed) {
      res.status(429).json({
        errorCode: gate.reason,
        retryAfterSec: gate.retryAfterSec,
        message:
          gate.reason === 'QUOTA_EXCEEDED'
            ? 'Daily media upload quota reached.'
            : 'Too many uploads. Please wait a moment.',
      });
      return;
    }

    let committed = false;
    let writtenImagePath: string | null = null;
    try {
      const parsed = parseAndValidateMediaDataUrl(req.body?.dataUrl);
      if (!parsed.ok) {
        res.status(400).json({ errorCode: parsed.errorCode, message: parsed.message });
        return;
      }

      const filename = `${crypto.randomUUID()}.${parsed.ext}`;
      const targetPath = safeResolveInDir(PRIVATE_MEDIA_DIR, filename);
      if (!targetPath) {
        res.status(400).json({ errorCode: 'INVALID_PATH', message: 'Invalid filename.' });
        return;
      }

      await fsPromises.writeFile(targetPath, parsed.buf);
      writtenImagePath = targetPath;
      await fsPromises.writeFile(`${targetPath}.meta.json`, JSON.stringify({ ownerUid: uid }));
      committed = true;
      mediaUploadLimiter.commitReservation(uid);
      res.status(201).json({ url: `/api/media/private/${filename}` });
    } catch {
      if (writtenImagePath) {
        await fsPromises.unlink(writtenImagePath).catch(() => {});
      }
      res.status(500).json({ errorCode: 'UPLOAD_FAILED', message: 'Failed to store private media.' });
    } finally {
      if (!committed) {
        mediaUploadLimiter.releaseReservation(uid);
      }
    }
  });

  // Owner-only private image retrieval: rejects guests and non-owners
  app.get('/api/media/private/:filename', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    const uid = req.authUser!.uid;
    const targetPath = safeResolveInDir(PRIVATE_MEDIA_DIR, req.params.filename);
    if (!targetPath || !(await fileExists(targetPath)) || !(await fileExists(`${targetPath}.meta.json`))) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    try {
      const meta = JSON.parse(await fsPromises.readFile(`${targetPath}.meta.json`, 'utf-8'));
      if (meta.ownerUid !== uid) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(targetPath);
  });

  app.delete('/api/media/private/:filename', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    const result = await deleteOwnedMediaFile(PRIVATE_MEDIA_DIR, req.params.filename, req.authUser!.uid);
    res.status(result.status).json(result.body);
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Iconify 2.0 server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
