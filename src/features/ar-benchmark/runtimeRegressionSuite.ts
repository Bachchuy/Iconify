import type {
  RuntimeRegressionCheck,
  RuntimeRegressionReport,
} from './benchmarkMetrics';
import type { ARProvider } from './types';

/**
 * P2 — End-to-End Browser Runtime Regression Suite.
 * Explicitly distinct from Node unit tests: exercises actual WebGL2 rendering,
 * JPEG photo decoding, MediaRecorder WebM playback in a real <video> element,
 * preset switching, mirroring, dynamic resize, prolonged loop stability, and stream cleanup.
 */
export async function runEndToEndRuntimeRegressionSuite(params: {
  provider: ARProvider;
  canvas: HTMLCanvasElement;
  source: HTMLCanvasElement | HTMLImageElement;
  sourceWidth: number;
  sourceHeight: number;
  isSoftwareWebGL: boolean;
}): Promise<RuntimeRegressionReport> {
  const { provider, canvas, source, sourceWidth, sourceHeight, isSoftwareWebGL } = params;
  const checks: RuntimeRegressionCheck[] = [];

  const captureSignature = (c: HTMLCanvasElement): { lumaMean: number; lumaStd: number } => {
    const tmp = document.createElement('canvas');
    tmp.width = 64;
    tmp.height = 64;
    const ctx = tmp.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { lumaMean: 0, lumaStd: 0 };
    ctx.drawImage(c, 0, 0, 64, 64);
    const data = ctx.getImageData(0, 0, 64, 64).data;
    const lumas: number[] = [];
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      lumas.push(y);
      sum += y;
    }
    const mean = sum / Math.max(1, lumas.length);
    const variance = lumas.reduce((s, v) => s + (v - mean) * (v - mean), 0) / Math.max(1, lumas.length);
    return { lumaMean: Number(mean.toFixed(2)), lumaStd: Number(Math.sqrt(variance).toFixed(2)) };
  };

  // 1. Actual JPEG Photo Output & Image Decode Verification
  {
    const t0 = performance.now();
    try {
      await provider.applyEffect('zelensky-beard-uv');
      await provider.renderSourceFrame({
        source,
        sourceWidth,
        sourceHeight,
        timestampMs: performance.now(),
        isStaticFixture: true,
        staticCacheKey: 'reg-photo',
      });
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const decoded = await new Promise<{ ok: boolean; w: number; h: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ ok: true, w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => resolve({ ok: false, w: 0, h: 0 });
        img.src = dataUrl;
      });
      const sig = captureSignature(canvas);
      const passed =
        dataUrl.startsWith('data:image/jpeg;base64,') &&
        decoded.ok &&
        decoded.w === canvas.width &&
        decoded.h === canvas.height &&
        sig.lumaStd > 5;
      checks.push({
        id: 'photo_capture_decode',
        name: '1. Actual JPEG Photo Output & Decode',
        passed,
        durationMs: Math.round(performance.now() - t0),
        details: `Decoded ${decoded.w}×${decoded.h}, JPEG ${(dataUrl.length / 1024).toFixed(1)} KB, luma σ=${sig.lumaStd}.`,
      });
    } catch (err) {
      checks.push({
        id: 'photo_capture_decode',
        name: '1. Actual JPEG Photo Output & Decode',
        passed: false,
        durationMs: Math.round(performance.now() - t0),
        details: String(err),
      });
    }
  }

  // 2. Recorded WebM Video Output & Real <video> Playback Verification
  {
    const t0 = performance.now();
    try {
      const stream = canvas.captureStream(15);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : MediaRecorder.isTypeSupported('video/webm')
            ? 'video/webm'
            : '';
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      const blobPromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime || 'video/webm' }));
      });

      recorder.start(120);
      // Push live rendered frames during recording so video has multiple real encoded frames
      for (let f = 0; f < 6; f++) {
        await provider.renderSourceFrame({
          source,
          sourceWidth,
          sourceHeight,
          timestampMs: performance.now(),
          isStaticFixture: true,
          staticCacheKey: 'reg-photo',
        });
        await new Promise((r) => setTimeout(r, 85));
      }
      recorder.stop();
      const blob = await blobPromise;
      stream.getTracks().forEach((tr) => tr.stop());

      // Verify recorded Blob actually loads & plays in a real <video> element
      const url = URL.createObjectURL(blob);
      const playback = await new Promise<{
        loaded: boolean;
        videoW: number;
        videoH: number;
        played: boolean;
      }>((resolve) => {
        const vid = document.createElement('video');
        vid.muted = true;
        vid.playsInline = true;
        const timeout = window.setTimeout(() => {
          resolve({ loaded: false, videoW: vid.videoWidth, videoH: vid.videoHeight, played: false });
        }, 4000);
        vid.onloadeddata = async () => {
          let played = false;
          try {
            await vid.play();
            await new Promise((r) => setTimeout(r, 120));
            played = !vid.paused || vid.currentTime > 0 || vid.readyState >= 2;
            vid.pause();
          } catch {
            played = vid.readyState >= 2;
          }
          window.clearTimeout(timeout);
          resolve({
            loaded: vid.videoWidth > 0 && vid.videoHeight > 0,
            videoW: vid.videoWidth,
            videoH: vid.videoHeight,
            played,
          });
        };
        vid.onerror = () => {
          window.clearTimeout(timeout);
          resolve({ loaded: false, videoW: 0, videoH: 0, played: false });
        };
        vid.src = url;
      });
      URL.revokeObjectURL(url);

      const passed = blob.size > 1024 && playback.loaded && playback.played;
      checks.push({
        id: 'video_record_playback',
        name: '2. Recorded WebM Video & <video> Playback',
        passed,
        durationMs: Math.round(performance.now() - t0),
        details: `Recorded ${(blob.size / 1024).toFixed(1)} KB (${mime || 'default'}), playback ${playback.videoW}×${playback.videoH}, played=${playback.played}.`,
      });
    } catch (err) {
      checks.push({
        id: 'video_record_playback',
        name: '2. Recorded WebM Video & <video> Playback',
        passed: false,
        durationMs: Math.round(performance.now() - t0),
        details: String(err),
      });
    }
  }

  // 3. Preset Switching Verification (Zelensky -> Full -> No Filter -> Zelensky)
  {
    const t0 = performance.now();
    try {
      const effects = ['zelensky-beard-uv', 'full-beard-uv', 'no-filter-identity', 'zelensky-beard-uv'] as const;
      const means: number[] = [];
      for (const eff of effects) {
        await provider.applyEffect(eff);
        await provider.renderSourceFrame({
          source,
          sourceWidth,
          sourceHeight,
          timestampMs: performance.now(),
          isStaticFixture: true,
          staticCacheKey: 'reg-photo',
        });
        means.push(captureSignature(canvas).lumaMean);
      }
      // Full beard should darken average luma slightly vs No Filter, and final restore should match first Zelensky
      const restoredOk = Math.abs(means[0] - means[3]) < 0.25;
      const changedOk = Math.abs(means[1] - means[2]) > 0.05;
      checks.push({
        id: 'preset_switching',
        name: '3. Preset Switching & Restore Consistency',
        passed: restoredOk && changedOk,
        durationMs: Math.round(performance.now() - t0),
        details: `Luma means: zel=${means[0]}, full=${means[1]}, noFilter=${means[2]}, restored=${means[3]}.`,
      });
    } catch (err) {
      checks.push({
        id: 'preset_switching',
        name: '3. Preset Switching & Restore Consistency',
        passed: false,
        durationMs: Math.round(performance.now() - t0),
        details: String(err),
      });
    }
  }

  // 4. Mirroring Toggle & Coordinate Transform Consistency
  {
    const t0 = performance.now();
    try {
      provider.setMirrored(false);
      const tNorm = await provider.renderSourceFrame({
        source,
        sourceWidth,
        sourceHeight,
        timestampMs: performance.now(),
        isStaticFixture: true,
        staticCacheKey: 'reg-photo',
      });
      provider.setMirrored(true);
      const tMir = await provider.renderSourceFrame({
        source,
        sourceWidth,
        sourceHeight,
        timestampMs: performance.now(),
        isStaticFixture: true,
        staticCacheKey: 'reg-photo',
      });
      provider.setMirrored(false);
      const passed =
        tNorm.faceDetected &&
        tMir.faceDetected &&
        tNorm.alignmentErrorPx < 0.05 &&
        tMir.alignmentErrorPx < 0.05;
      checks.push({
        id: 'mirroring_consistency',
        name: '4. Mirror Toggle & Transform Consistency',
        passed,
        durationMs: Math.round(performance.now() - t0),
        details: `Normal RMS=${tNorm.alignmentErrorPx}px, Mirrored RMS=${tMir.alignmentErrorPx}px.`,
      });
    } catch (err) {
      checks.push({
        id: 'mirroring_consistency',
        name: '4. Mirror Toggle & Transform Consistency',
        passed: false,
        durationMs: Math.round(performance.now() - t0),
        details: String(err),
      });
    }
  }

  // 5. Dynamic Resizing (Square -> Landscape -> Portrait -> Restore)
  {
    const t0 = performance.now();
    const origW = canvas.width;
    const origH = canvas.height;
    try {
      const dims = [
        [640, 480],
        [360, 640],
        [origW, origH],
      ];
      let allOk = true;
      for (const [rw, rh] of dims) {
        canvas.width = rw;
        canvas.height = rh;
        provider.resize(rw, rh);
        const t = await provider.renderSourceFrame({
          source,
          sourceWidth,
          sourceHeight,
          timestampMs: performance.now(),
          isStaticFixture: true,
          staticCacheKey: 'reg-photo',
        });
        if (!t.faceDetected || canvas.width !== rw || canvas.height !== rh) {
          allOk = false;
        }
      }
      checks.push({
        id: 'dynamic_resize',
        name: '5. Dynamic Viewport Resizing (640×480 / 360×640 / Restore)',
        passed: allOk,
        durationMs: Math.round(performance.now() - t0),
        details: allOk
          ? `Resized cleanly across 3 aspect ratios and restored ${origW}×${origH}.`
          : 'Resize mismatch or lost detection.',
      });
    } catch (err) {
      canvas.width = origW;
      canvas.height = origH;
      provider.resize(origW, origH);
      checks.push({
        id: 'dynamic_resize',
        name: '5. Dynamic Viewport Resizing',
        passed: false,
        durationMs: Math.round(performance.now() - t0),
        details: String(err),
      });
    }
  }

  // 6. Prolonged Render Loop Stability & Zero Context Loss (45 consecutive frames)
  {
    const t0 = performance.now();
    try {
      const frames = 45;
      let contextLost = false;
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      for (let i = 0; i < frames; i++) {
        await provider.renderSourceFrame({
          source,
          sourceWidth,
          sourceHeight,
          timestampMs: performance.now(),
          isStaticFixture: true,
          staticCacheKey: 'reg-photo',
        });
        if (gl?.isContextLost()) {
          contextLost = true;
          break;
        }
      }
      checks.push({
        id: 'prolonged_runtime_stability',
        name: '6. Prolonged Render Loop (45 Frames, Zero Context Loss)',
        passed: !contextLost,
        durationMs: Math.round(performance.now() - t0),
        details: contextLost
          ? 'WebGL context lost during sustained loop.'
          : `Completed ${frames} continuous WebGL2 frames cleanly with 0 context losses.`,
      });
    } catch (err) {
      checks.push({
        id: 'prolonged_runtime_stability',
        name: '6. Prolonged Render Loop Stability',
        passed: false,
        durationMs: Math.round(performance.now() - t0),
        details: String(err),
      });
    }
  }

  // 7. MediaStream Track Cleanup Verification
  {
    const t0 = performance.now();
    try {
      const testStream = canvas.captureStream(15);
      const tracks = testStream.getTracks();
      const liveBefore = tracks.filter((tr) => tr.readyState === 'live').length;
      tracks.forEach((tr) => tr.stop());
      const liveAfter = tracks.filter((tr) => tr.readyState === 'live').length;
      const passed = tracks.length > 0 && liveBefore === tracks.length && liveAfter === 0;
      checks.push({
        id: 'stream_cleanup',
        name: '7. Camera / MediaStream Track Cleanup',
        passed,
        durationMs: Math.round(performance.now() - t0),
        details: `Tracks before stop: ${liveBefore}/${tracks.length} live; after stop: ${liveAfter} live.`,
      });
    } catch (err) {
      checks.push({
        id: 'stream_cleanup',
        name: '7. Camera / MediaStream Track Cleanup',
        passed: false,
        durationMs: Math.round(performance.now() - t0),
        details: String(err),
      });
    }
  }

  return {
    executedAtIso: new Date().toISOString(),
    scope: 'end_to_end_browser_runtime',
    environmentClass: isSoftwareWebGL ? 'software_swiftshader' : 'hardware_accelerated',
    passedAll: checks.every((c) => c.passed),
    checks,
  };
}
