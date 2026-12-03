# Product specification — Iconify 3.0

Status: proposed | Version 1.0.0

## 1. Product thesis

Iconify is a camera-first character transformation experience, not a benchmarking application. The user sees their own face, recognizable character traits and a stable transformation with minimal setup. Realistic full hair replacement is not promised live until proven on target hardware. The product must distinguish an AR preview from an AI-generated final portrait.

Primary persona: casual creator with an ordinary laptop or phone, webcam and no dedicated GPU. Initial engineering target: the maintainer's 8 GB RAM laptop; actual GPU and camera specifications remain to be recorded.

## 2. User journeys

| ID | Journey | Success |
|---|---|---|
| UX-01 | Open Studio, grant camera permission | Clear preview and actionable permission error |
| UX-02 | Choose character or customize DNA | Preview changes without camera restart |
| UX-03 | Compare before/after | Mirroring, crop and orientation remain consistent |
| UX-04 | Capture photo or record clip | Export matches visible AR result; no stale overlay |
| UX-05 | Opt into AI Cosplay | Explicit consent, quota/cost visibility, error/retry and result comparison |
| UX-06 | Save/share | Explicit confirmation; original private by default |
| UX-07 | Unsupported hair/device | Honest explanation and supported alternative, never silent paid generation |

## 3. Release scope

**Live Cosplay:** local face tracking, beard/mustache, accessories, recoloring and approved compatible 3D hair. Native path only becomes default after evidence; otherwise retain validated fallback. No network upload of camera frames for local AR. Asset/model fetching is allowed with transparent provenance and loading state.

**AI Cosplay:** user-triggered still-image request; existing Gemini backend, identity-preserving prompt, explicit upload/consent, quota enforcement. No claim of perfect identity preservation. Failure leaves original and live result intact.

**Reference character slices:** Zelensky (beard), Einstein (mustache/recolor), Gojo-inspired (3D hair + blindfold). These are candidate slices, not production-approved presets. Trump comb-over is experimental until separate visual sign-off. Short02 is a neutral reference, not an MVP persona. Character names/IP and assets require rights review before public commercialization.

**Non-goals:** real-time photorealistic unrestricted hair replacement, per-strand physics, social-network growth, new paid AR providers, mandatory WebGPU, replacing Firebase or rewriting React. Preserve existing social features without expanding them.

## 4. Product states

Camera: idle → requesting → streaming → paused/stopped; permission denied, device missing, interrupted and error are explicit.
Effect: loading → ready → active → degraded/unsupported/error; active requires actual runtime readiness. Tracking lost hides/fades tracked content, not camera.
Capture: preview → captured/recording → export/save; explicit post-capture AI path is independent.
Quality tiers: Performance, Balanced, High; only expose simple settings in consumer UX. Labs are developer-only and lazily loaded.

## 5. Acceptance and privacy

720p / 30 FPS is a proposed baseline when source camera and hardware support it. A 480p fallback is acceptable if identified. No silent 30 FPS claim for lower-rate source. Camera tracks released when session ends; private originals not included in public posts by default; no raw frames or sensitive identifiers in benchmark exports. Remote AI requests must respect existing auth, quota and security policies; avoid claiming they are free.

MVP release requires the release checklist in ACCEPTANCE_CRITERIA.md, repeatable build/test and human QA of each enabled production effect. P4 neural R&D is not on MVP critical path.
