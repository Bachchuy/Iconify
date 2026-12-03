# Progress and evidence ledger

Initial audit: 2026-12-03. Status: specifications drafted; implementation not started.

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
| P0.1–P0.2 | NOT_STARTED | dependencies and Git baseline |
| P0.3–P0.5 | NOT_STARTED | false-pass fixes and real measurement |
| P1 | NOT_STARTED | P0 software baseline |
| P2 | NOT_STARTED | physical QA needed |
| P3 | NOT_STARTED | physical QA and target GPU |
| P4 | NOT_STARTED | optional research, actual model/runtime approval |
| P5 | NOT_STARTED | release gates |

## Evidence record template

Date UTC; checkpoint; commit hash; asset IDs/hashes; device/browser/profile; command or test protocol; exit code; actual metric distribution; artifact references; reviewer (if human QA); verdict; blockers; next action.

Do not record raw camera data, secrets or unconsented personal details. Keep evidence references relative and versioned. Update after each checkpoint with observed results; pending evidence must stay pending.
