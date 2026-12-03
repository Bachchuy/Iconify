# Operation ICONIFY Reforge — Delivery roadmap

Version 1.0.0. Order is dependency-driven, not a time estimate.

| Phase | Work packages | Exit criterion | Dependency |
|---|---|---|---|
| P0 Foundation Recovery | P0.1 repository; P0.2 reproducibility; P0.3 truth gates; P0.4 evidence; P0.5 baseline | Build/test actual output, false-pass regression tests, evidence schema, honest pending hardware status | none |
| P1 Unified AR Runtime | P1.1 adapters; P1.2 scheduler; P1.3 capability; P1.4 transforms; P1.5 lifecycle/capture; P1.6 quality | One session, bounded queue, true capabilities, no regressions | P0 software gates |
| P2 Facial Surface | Zelensky → Einstein | per-effect physical QA + performance for production claim | P1 |
| P3 Adaptive Hair | Short02 → Gojo | rig/fitting, actual compatibility, independent QA | P1; P2 reference practices |
| P4 Beyond Wigs R&D | R0–R4 | feasibility report, not assumed success | P3; explicit model/license approval |
| P5 Product Release | consumer UX, security, capture, release | ACCEPTANCE_CRITERIA release checklist | P0–P3 production gates; P4 optional |

A blocked hardware/QA test must remain visible. P0/P1 software work may proceed with pending physical evidence, but no production approval until required gates pass. Do not bypass a critical software defect. If Gojo remains unapproved, maintainer may explicitly approve reduced MVP scope rather than ship misleading effect.

## Immediate next checkpoint

P0.1/P0.2: inspect .gitignore and lockfile; establish safe local baseline and reproduce install/build/test. Do not publish or push. P0.3 is next after reproducibility. No new hair styles or social features.

## Work report template

Checkpoint / status:
Scope and changed paths:
Commands + exit codes:
Evidence (commit, asset, device):
Tests passed/failed/not run:
Remaining blockers:
Rollback:
Next recommended checkpoint:

Only mark DONE after its exit criteria. Use BLOCKED for required external input; PARTIAL for incomplete implementation. No deadlines inferred without capacity information.
