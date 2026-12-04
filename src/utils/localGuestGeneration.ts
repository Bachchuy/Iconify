/** Temporary development-only guest image generation; never grants an authenticated identity. */
export const LOCAL_GUEST_QUOTA_ID = 'local-guest-generation';
export function allowsLocalGuestGeneration(input: {
  production: boolean; flag?: string; remoteAddress?: string; host?: string;
  origin?: string; fetchSite?: string; forwarded?: boolean; port?: number;
}): boolean {
  if (input.production || input.flag === '0' || input.flag === 'false' || input.forwarded) return false;
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(input.remoteAddress ?? '')) return false;
  const port = typeof input.port === 'number' && Number.isInteger(input.port) && input.port > 0 && input.port <= 65535
    ? input.port
    : 3000;
  const hostPattern = new RegExp(`^(localhost|127\\.0\\.0\\.1|\\[::1\\]):${port}$`, 'i');
  if (!hostPattern.test(input.host ?? '')) return false;
  if (input.origin && input.origin !== 'http://' + input.host) return false;
  if (input.fetchSite && !['same-origin','none'].includes(input.fetchSite)) return false;
  return true;
}
