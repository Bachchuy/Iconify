import { validateUploadMeta } from './iconifyLogic';

export interface SanitizedImageResult {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  byteSize: number;
}

/**
 * Strips all EXIF / GPS / camera metadata by drawing onto a fresh HTMLCanvasElement
 * and re-encoding as a clean, size-bounded JPEG image.
 */
export async function sanitizeAndStripImage(
  source: File | Blob,
  maxDimension = 1024,
  quality = 0.86
): Promise<SanitizedImageResult> {
  const mimeType = source.type || 'image/jpeg';
  const validation = validateUploadMeta(mimeType, source.size);
  if (!validation.valid) {
    throw new Error(validation.code);
  }

  const objectUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('EMPTY_FILE'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('GENERATION_FAILED');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.split(',')[1] ?? '';
    const byteSize = Math.floor((base64.length * 3) / 4);

    return {
      dataUrl,
      base64,
      mimeType: 'image/jpeg',
      width,
      height,
      byteSize,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function sanitizeDataUrlToJpeg(
  dataUrl: string,
  maxDimension = 1024,
  quality = 0.86
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('EMPTY_FILE'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

export function triggerImageDownload(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
