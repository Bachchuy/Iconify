import { auth } from './firebase';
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
}, allowLocalGuest = false): Promise<TransformApiResult> {
  const token = allowLocalGuest && !auth.currentUser ? null : await getBearerToken();
  const res = await fetch('/api/transform', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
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
