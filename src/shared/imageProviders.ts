export type ImageProviderId = 'cloudflare' | 'gemini';
export interface ImageProviderStatus { id: ImageProviderId; model: string; configured: boolean }
export const DEFAULT_IMAGE_PROVIDER: ImageProviderId = 'cloudflare';
export const IMAGE_MODELS = {cloudflare:'@cf/black-forest-labs/flux-2-klein-4b',gemini:'gemini-3.1-flash-lite-image'} as const;
export function isImageProviderId(value: unknown): value is ImageProviderId { return value==='cloudflare'||value==='gemini'; }
