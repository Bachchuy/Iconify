# Progress and evidence ledger

Initial audit: 2026-12-03. Status: P0 implementation in progress; baseline pushed.

## Independently observed

- Project root D:\code\iconify accessed via EasyMCP.
- Node v24.19.0; npm 11.17.0.
- Local folder was not a Git repository; node_modules missing at audit.
- bun.lock present; package.json lacks test script. Existing test source files found.
- Native facial renderer, worker client, classic worker, Three.js hair renderer, labs, providers and Smart Filter source exist.
- certutil SHA256:
  - gojo_stylized_white_v1.glb: 8d0d5367cdef9250928ffdbfbe07c81c7985c78559d0fcac57351d35e756eba1
  - makehuman_short02_cc0.glb: 591fe27c6200251427f6a3e7c784cfd0046a91733ea0fcc09f8ded596a049ad7
  Both match manifest. This verifies integrity relative to manifest, not upstream rights.
- Audit defects documented in TECHNICAL_DEBT.md.

## Reported by AI Studio, not independently reproduced

47/47 tests, clean build/typecheck, SwiftShader Gojo ~162 ms/frame, Short02 ~19.8 ms, prior Trump visual failure, physical QA and hardware GPU pending. Snap/DeepAR real effects unverified. No real MI-GAN webcam pipeline confirmed.

## Checkpoint ledger

| Checkpoint | Status | Evidence / blocker |
|---|---|---|
| Documentation baseline | DRAFT | proposed specs; maintainer review |
| P0.1–P0.2 | DONE | 45beedb baseline; frozen Bun install; build/typecheck; 47 baseline tests |
| P0.3–P0.5 | PARTIAL | fail-closed gate changes and B2 validator; live capture evidence, scoped human QA and remaining runtime validation pending |
| P1 | NOT_STARTED | P0 software baseline |
| P2 | NOT_STARTED | physical QA needed |
| P3 | NOT_STARTED | physical QA and target GPU |
| P4 | NOT_STARTED | optional research, actual model/runtime approval |
| P5 | NOT_STARTED | release gates |

## Evidence record template

Date UTC; checkpoint; commit hash; asset IDs/hashes; device/browser/profile; command or test protocol; exit code; actual metric distribution; artifact references; reviewer (if human QA); verdict; blockers; next action.

Do not record raw camera data, secrets or unconsented personal details. Keep evidence references relative and versioned. Update after each checkpoint with observed results; pending evidence must stay pending.

## P0 implementation checkpoint
- Baseline pushed to origin/main: 45beedb; .aistudio temporary screenshots excluded, local env/key exclusions added. No private evidence uploaded. Firebase browser config retained for existing application; production rules and upstream asset rights still need review.
- Bun 1.4.5 via npm exec --yes --package=bun -- bun install --frozen-lockfile; existing bun.lock unchanged. Node test runner uses tsx.
- Baseline: 47/47 tests; lint/typecheck and production build exit 0. Post-change first regression: 50/50 tests; lint/build exit 0.
- A3/A4 fail closed when only a loaded model/material is present. A5 describes coverage only. A6/G6 require scoped B2 evidence, no synthetic certification. G2 requires lip screen-space audit. B2 validator tests mixed scope, unknown GPU, duplicate runs and invalid measurements.
- Studio capabilities use observed native renderer and asset status; classic Worker is not active in the current Studio main-thread tracking path. Default capabilities are conservative. Existing renderer remains opt-in.
- Remaining: actual B2 collector and physical evidence, scoped A7/G7 sign-off, independent geometry/compositing validation, asset validation details, lab isolation and full runtime migration. No physical webcam or target GPU certification. Build still reports large chunks and DeepAR eval warnings.

## Research integration checkpoint — 2026-12-03

Plan: RESEARCH_INTEGRATION_PLAN.md; reference register: EXTERNAL_RESEARCH.md.

- ER-01 PARTIAL: integrated live observed-source/composite CPU-submission diagnostics in Native V2 (rVFC mediaTime dedup; fallback video.currentTime), pose age and worker round-trip distributions. These are proxies, not presentation or certified B2. Full export, physical repeats, actual presentation instrumentation and stability evidence remain pending.
- ER-02 SOFTWARE IMPLEMENTED: hardened Classic Worker client with cancellation, timeout/error cleanup, one in-flight bitmap acquisition/inference, no stale request queue, transferable ownership and main-thread fallback. Native V2 selects CPU worker by default; Legacy renderer still application default; ?renderer=v2&tracking=main disables worker for A/B. Stale pose cutoff 150ms; validate visual responsiveness on slow CPUs.
- ER-03 EXPERIMENTAL: matrix requested and returned by Worker, validated rotation adapter available with ?renderer=v2&pose=matrix; translation/scale remain landmark-driven. Actual axis/rig calibration not approved.
- ER-04 EXPERIMENTAL: original One Euro scalar filter applied to 3D head center/scale with ?renderer=v2&smooth=euro; baseline filter remains default. A/B jitter/latency on same physical input pending.
- ER-07 PARTIAL: nonempty synthetic MI-GAN ROI fixture (0=hole, 255=known), output shape, known-region preservation and changed-hole checks. No ORT or weights downloaded or executed; no real hair replacement claim.
- ER-05/06/08 NOT_STARTED. Full P0/P1 acceptance remains partial (asset fit, scoped human QA, B2, session/fallback physical QA, runtime lifecycle and segmentation integration remain).
- Independently observed: npm run lint exit 0; npm test 57/57 (7 new tests since a366171); npm run build exit 0. Build still warns about main bundle size (~2.38 MB minified) and DeepAR eval. No dependency/lockfile change. .gitignore excludes data/media/ to prevent committing user-generated media.
- Browser integration evidence: node scripts/smoke-worker.mjs exit 0; actual local same-origin server and headless Chrome, classic Worker handshake true, CPU delegate, blank frame returned no face, bundled demo portrait produced 468 landmarks + 16 matrix elements. Single run init 414ms and portrait inference 85ms; not a webcam benchmark or sustained FPS claim. Smoke tests raw worker protocol, not entire Studio UI. No real camera or paid API used. Local browser process and server started for smoke then stopped.
- Sources: MediaPipe sample and XRBlocks Apache-2.0; MindAR MIT; One Euro method independently implemented from publication; MI-GAN upstream mask contract. Existing local client and package reused; no external repositories vendored, no third-party code copied. No new model or dependency; preserve prior licensing audit requirements.
