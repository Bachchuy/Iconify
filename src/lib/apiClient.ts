import { auth } from './firebase';
import { sanitizeDataUrlToJpeg } from '../utils/imageProcessing';
import { DEFAULT_IMAGE_PROVIDER, type ImageProviderId, type ImageProviderStatus } from '../shared/imageProviders';
import type {
  CharacterDNA,
  FusionSource,
  QuotaStatus,
  TransformApiResult,
  TransformComponent,
  TransformIntensity,
  TransformationLevel,
} from '../types/iconify';

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('AUTH_REQUIRED');
  }
  return user.getIdToken();
}

export async function fetchServerHealth(): Promise<{
  ok: boolean;
  version?: string;
  geminiConfigured: boolean;
  dailyQuota: number;
  model: string;
  mediapipeWasmReady?: boolean;
  localGuestGeneration?: boolean;
  defaultImageProvider?: ImageProviderId;
  imageProviders?: ImageProviderStatus[];
}> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('HEALTH_FAILED');
  }
  return res.json();
}

export async function fetchUserQuota(allowLocalGuest = false): Promise<QuotaStatus> {
  const token = allowLocalGuest && !auth.currentUser ? null : await getBearerToken();
  const res = await fetch('/api/quota', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error('QUOTA_FETCH_FAILED');
  }
  return res.json();
}

export class ApiTransformError extends Error {
  constructor(
    public readonly errorCode: string,
    message: string,
    public readonly quota?: QuotaStatus,
    public readonly retryAfterSec?: number
  ) {
    super(message);
    this.name = 'ApiTransformError';
  }
}

export async function requestAiTransformation(payload: {
  imageBase64: string;
  mimeType: string;
  characterId: string;
  components: TransformComponent[];
  intensity: TransformIntensity;
  transformationLevel?: TransformationLevel;
  dnaConfig?: CharacterDNA;
  fusionSources?: FusionSource[];
  arPreviewBase64?: string;
  provider?: ImageProviderId;
}, allowLocalGuest = false): Promise<TransformApiResult> {
  const token = allowLocalGuest && !auth.currentUser ? null : await getBearerToken();
  const provider=payload.provider??DEFAULT_IMAGE_PROVIDER;
  let body={...payload,provider};
  if(provider==='cloudflare') {
    const original=await sanitizeDataUrlToJpeg('data:'+payload.mimeType+';base64,'+payload.imageBase64,504,.93);
    const guidance=payload.arPreviewBase64?await sanitizeDataUrlToJpeg('data:image/jpeg;base64,'+payload.arPreviewBase64,504,.9):undefined;
    body={...body,mimeType:'image/jpeg',imageBase64:original.split(',')[1],arPreviewBase64:guidance?.split(',')[1]};
  }
  const res = await fetch('/api/transform', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiTransformError(
      data.errorCode || 'GENERATION_FAILED',
      data.message || 'Image generation failed.',
      data.quota,
      data.retryAfterSec
    );
  }

  return data as TransformApiResult;
}

export async function uploadPublicMedia(dataUrl: string): Promise<string> {
  const token = await getBearerToken();
  const res = await fetch('/api/media/public', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.url !== 'string') {
    throw new Error(data.errorCode || 'UPLOAD_FAILED');
  }
  return data.url;
}

export async function uploadPrivateMedia(dataUrl: string): Promise<string> {
  const token = await getBearerToken();
  const res = await fetch('/api/media/private', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.url !== 'string') {
    throw new Error(data.errorCode || 'UPLOAD_FAILED');
  }
  return data.url;
}

export async function fetchPrivateMediaBlobUrl(privateUrl: string): Promise<string> {
  const token = await getBearerToken();
  const res = await fetch(privateUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('PRIVATE_MEDIA_FORBIDDEN');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function deletePrivateMedia(privateUrl: string): Promise<void> {
  const token = await getBearerToken();
  await fetch(privateUrl, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function deletePublicMedia(publicUrl: string): Promise<void> {
  if (!publicUrl.startsWith('/api/media/public/')) return;
  const token = await getBearerToken();
  await fetch(publicUrl, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}
