import type { ARQualityMode } from '../../types/iconify';

export const MASK_HOLD_MS = 500;
export const MASK_EXPIRE_MS = 750;
export const LIVE_FRAME_INTERVAL_MS = 1000 / 35;

export function maskFreshness(capturedAtMs: number | undefined, nowMs: number): number {
  if (capturedAtMs === undefined || !Number.isFinite(capturedAtMs) || !Number.isFinite(nowMs)) return 0;
  const age = Math.max(0, nowMs - capturedAtMs);
  return Math.max(0, Math.min(1, (MASK_EXPIRE_MS - age) / (MASK_EXPIRE_MS - MASK_HOLD_MS)));
}

export function segmentationIntervalMs(mode: ARQualityMode, adaptive = false): number {
  // Performance deliberately uses 0 Hz; balanced 5/4 Hz, quality 7/6 Hz.
  if (mode === 'performance') return Infinity;
  return 1000 / (mode === 'high' ? (adaptive ? 6 : 7) : (adaptive ? 4 : 5));
}

/** No catch-up bursts, no re-stamping a cached mask on missing/failed inference. */
export class HairMaskCadence {
  private lastAttempt = -Infinity;
  private lastVideoTime = -1;
  private reduced = false;
  private cooldownUntil = -Infinity;
  reset() { this.lastAttempt = -Infinity; this.lastVideoTime = -1; this.reduced = false; this.cooldownUntil = -Infinity; }
  shouldAttempt(now: number, videoTime: number, mode: ARQualityMode) {
    if (mode === 'performance' || !Number.isFinite(now) || !Number.isFinite(videoTime) ||
        now < this.cooldownUntil || videoTime === this.lastVideoTime ||
        now - this.lastAttempt < segmentationIntervalMs(mode, this.reduced)) return false;
    this.lastAttempt = now;
    this.lastVideoTime = videoTime;
    return true;
  }
  observeCost(ms: number, now: number) {
    this.reduced = ms > 16;
    // A slow CPU inference may exceed the live frame budget by itself. Skip
    // further inference briefly rather than repeatedly stalling the camera.
    if (ms > 35) this.cooldownUntil = now + Math.min(900, Math.max(250, ms * 4));
  }
}

export class LiveFrameBudget {
  private slowFrames = 0;
  private reducedUntil = -Infinity;
  observe(ms: number, now: number) {
    if (ms > LIVE_FRAME_INTERVAL_MS) {
      this.slowFrames++;
      if (this.slowFrames >= 3) this.reducedUntil = now + 2500;
    } else {
      this.slowFrames = Math.max(0, this.slowFrames - 1);
    }
  }
  reduced(now: number) { return now < this.reducedUntil; }
  quality(mode: ARQualityMode, now: number): ARQualityMode {
    if (!this.reduced(now)) return mode;
    return mode === 'high' ? 'balanced' : 'performance';
  }
  reset() { this.slowFrames = 0; this.reducedUntil = -Infinity; }
}
