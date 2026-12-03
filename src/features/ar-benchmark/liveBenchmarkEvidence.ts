/** P0: strict B2 acceptance boundary. Diagnostic timings never certify a physical session. */
export interface LiveBenchmarkScope {
  commit: string;
  assetHash: string;
  deviceId: string;
  profile: string;
  characterId: string;
}
export interface LiveBenchmarkEvidence extends LiveBenchmarkScope {
  suite: 'B0' | 'B1' | 'B2';
  gpuClass: 'hardware-verified' | 'software' | 'unknown';
  physicalCamera: boolean;
  runId: string;
  repeatIndex: number;
  durationMs: number;
  sourceFrames: number;
  presentedFrames: number;
  sourceFps: number;
  presentationFps: number;
  processingP95Ms: number | null;
  trackingAgeP95Ms: number | null;
  missedSourceFraction: number | null;
  stabilityPassed: boolean;
}
type Verdict = { status: 'pass' | 'fail' | 'pending'; reason: string };
const keys = ['commit','assetHash','deviceId','profile','characterId'] as const;
const validNumber = (n: number | null): n is number => n !== null && Number.isFinite(n) && n >= 0;
export function evaluateLiveEvidence(rows?: LiveBenchmarkEvidence[], scope?: LiveBenchmarkScope): Verdict {
  const pending = (reason: string): Verdict => ({status:'pending',reason});
  if (!scope || keys.some(k => !scope[k]?.trim()) || !rows || rows.length < 3)
    return pending('Missing scoped B2 evidence (three independent repeats required)');
  if (rows.some(r => r.suite !== 'B2' || !r.physicalCamera || r.gpuClass !== 'hardware-verified' || keys.some(k => r[k] !== scope[k])))
    return pending('Mixed, stale, synthetic or unverified hardware evidence');
  if (new Set(rows.map(r => r.runId)).size !== rows.length || rows.some(r => !r.runId?.trim()) ||
      new Set(rows.map(r => r.repeatIndex)).size !== rows.length || rows.some(r => !Number.isInteger(r.repeatIndex) || r.repeatIndex < 1))
    return pending('Repeat IDs must be unique');
  if (rows.some(r => !Number.isInteger(r.sourceFrames) || r.sourceFrames < 300 || !Number.isInteger(r.presentedFrames) || r.presentedFrames < 0 || r.presentedFrames > r.sourceFrames ||
    !validNumber(r.durationMs) || r.durationMs <= 0 || !validNumber(r.sourceFps) || !validNumber(r.presentationFps) ||
    !validNumber(r.processingP95Ms) || r.processingP95Ms <= 0 || !validNumber(r.trackingAgeP95Ms) || !validNumber(r.missedSourceFraction) || r.missedSourceFraction > 1 ||
    Math.abs(r.sourceFps - r.sourceFrames * 1000 / r.durationMs) > 0.5 ||
    Math.abs(r.presentationFps - r.presentedFrames * 1000 / r.durationMs) > 0.5 ||
    Math.abs(r.missedSourceFraction - (1 - r.presentedFrames / r.sourceFrames)) > 0.01))
    return pending('Incomplete or inconsistent measurements');
  if (!rows.some(r => r.durationMs >= 300000 && r.stabilityPassed))
    return pending('Missing five-minute stability evidence');
  if (rows.some(r => r.sourceFps < 29 || r.presentationFps < 29 || r.processingP95Ms! > 33.3 || r.trackingAgeP95Ms! > 100 || r.missedSourceFraction! > 0.05 || !r.stabilityPassed))
    return {status:'fail',reason:'At least one B2 repeat exceeds acceptance limits'};
  return {status:'pass',reason:'All matching B2 repeats meet proposed thresholds'};
}
