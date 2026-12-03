# Implementation specification — Coding agent directive

Status: proposed. ROADMAP.md defines execution order.

## 0. Work protocol

Before each checkpoint: inspect target files, identify existing contracts, list proposed changes and rollback strategy. Implement minimal vertical slice; run targeted tests, typecheck and build. Record exact commands, exit codes, evidence path, unresolved issues in PROGRESS.md. Do not mark physical QA as pass. Avoid blanket rewrites, dependency upgrades, duplicate frameworks and unnecessary abstractions.

## P0 — Foundation

P0.1 Verify current project root and repository state. Inspect .gitignore, .env*, credentials, large binaries and existing lockfile before initializing a local repository or staging. Never print secrets; no push. If a repository exists, preserve history. Record baseline revision and inventory. Make local baseline commit only under maintainer-approved implementation scope.
P0.2 Detect Bun availability and use existing bun.lock with frozen installation when compatible. Do not create competing lockfiles without a documented decision. Verify actual package-manager and Node versions. Add deterministic test script for existing suites (inspect runner imports first). Run lint/typecheck, tests and production build; record actual counts, never assume 47. Add concise local run instructions. Validate Windows portability.
P0.3 Fix gate logic:
- A3: fitting evidence requires measured anchor/pose/mirror checks, not load state.
- A4: distinguish material features from observed occlusion/compositing results.
- A5: generated angles prove coverage only; no claim of audited visual quality without reviewer evidence.
- A6: isolated GPU/raster microbench is not hardware end-to-end certification. Distinguish 16.6 ms render budget and 33.3 ms 30 FPS application target.
- G6: require per-device, per-profile, per-repeat evidence; do not pool unrelated samples or use best FPS alone.
- A7/G7: signed explicit physical QA tied to asset/session version, never automatic.
- Lip audit: missing screen-space data remains pending.
- Runtime capability flags default unknown; WebGL2 success requires actual init, Worker ready requires handshake, GLB ready requires correct asset loaded. Character selection and renderer selection alone never imply ready.
P0.4 Split telemetry schemas for isolated/synthetic/live; add regression tests for false-pass inputs, missing/invalid data, software/unknown GPU, stale evidence, insufficient sample counts, wrong assets and session.
P0.5 Record actual baseline on webcam and hardware when available. Without physical evidence record PENDING, not FAIL or PASS. Preserve Legacy flag until qualified. Labs excluded from default experience.

## P1 — Unified runtime

P1.1 Add typed session lifecycle, source ownership, frame stamps and adapter interfaces around existing renderer; avoid path moves.
P1.2 Introduce one scheduler. rVFC + dedup fallback, latest-only queue, bounded backpressure, stale-result handling. Test no growing queue, delayed worker, result order, switch/unmount.
P1.3 Wire real runtime capability source into Smart Filter; model availability and asset readiness independently. Test fallback/no paid API, incompatible hair and unknown segmentation.
P1.4 Normalize camera/pose/mask transforms. Tests for mirror, crop, dimensions, resize, rotated/side face and missing pose.
P1.5 Add compositor parity for photo/video/preview and lifecycle disposal. Handle permission denial, device changes, context loss, invalid assets and worker failure.
P1.6 Adaptive quality controller with measurable hysteresis; test synthetic over-budget/recovery windows. Record actual quality changes and reason. Do not auto-promote Native without release gates.

## P2 — Facial surface excellence

Zelensky first: audit canonical UV and 40 protected lip vertices; evaluate screen-space mask with mouth open, speech, smile and yaw. Verify dark/light skin and varying light. Tune color, strand density, jaw coverage and edge blending per profile. Einstein second: isolate mustache, ensure no lip bleed, combine with approved recolor. A/B on identical input frame sequence; preserve identity and avoid forced face shape modifications. No new character until reference slices approved.

## P3 — Adaptive 3D hair

P3.1 Validate manifest schema, hash, actual geometry/UV/material, licenses and calibration; use Short02 neutral reference.
P3.2 Implement estimated cranial rig from face pose and bounded scale/pivot; explicitly represent uncertainty of hidden scalp. Manual calibration available in lab; production uses approved profiles.
P3.3 Validate asset positioning across pose sequence; test wrong pivot, mirror, resize, missing asset, tracking loss. Add LOD only if profiling supports it.
P3.4 Gojo-inspired vertical slice: hair + blindfold, depth compositing, ambient lighting, compatibility warning. No implication that real hair is removed. Physical QA required before production.

## P4 — Research branch only

Implement HAIR_RND_SPEC.md as isolated feature-flagged experiments. Offline fixtures first; real ONNX runtime and weights only when license verified and maintainer approves download. No dependency on P4 for core release. No synthetic inference claim of real hair removal. If quality or budget fails, keep AI still alternative.

## P5 — Release

Polish consumer Studio, accessibility, consent, truthful availability labels, compare/export. Verify existing auth/Firestore/privacy/quota boundaries and remote generation with authorized credentials only. Test permission flows, camera switching, capture, sharing and degraded path. Final evidence and release checklist. No deployment without explicit authorization.

## Coding rules

Use small typed modules; pure functions for resolver/gates; inject time and dependencies in tests; runtime errors have reason codes. Avoid global mutable state unless scoped and disposed. Keep user data and raw camera frames out of telemetry. Preserve existing public APIs where feasible; migrate via adapters. Do not add automatic network/paid AI calls. Document any dependency/license change and verify build in target environment.
