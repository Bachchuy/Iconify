# ICONIFY REFORGE — Engineering Handbook

Version: 1.0.0 | 2026-12-03 | Status: Proposed engineering baseline
Scope: D:\code\iconify
Owner: Project maintainer

## Purpose

Transform the existing Iconify prototype into a reliable hybrid character transformation product: local real-time AR for supported traits and explicitly requested still-image AI for transformations that cannot reliably run live. Preserve existing functionality and migrate incrementally. No rewrite.

## Reading order

1. [PRODUCT_SPEC.md](PRODUCT_SPEC.md) — product scope, UX, release criteria.
2. [ARCHITECTURE.md](ARCHITECTURE.md) — target architecture, contracts and migration boundaries.
3. [IMPLEMENTATION_SPEC.md](IMPLEMENTATION_SPEC.md) — coding-agent work packages and implementation invariants.
4. [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md) — audit findings and closure requirements.
5. [ASSET_STANDARD.md](ASSET_STANDARD.md) — character, hair, beard and fitting asset contract.
6. [BENCHMARK_PROTOCOL.md](BENCHMARK_PROTOCOL.md) — evidence-driven measurement.
7. [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md) — independent gates and physical QA.
8. [HAIR_RND_SPEC.md](HAIR_RND_SPEC.md) — hair removal and reconstruction feasibility.
9. [ROADMAP.md](ROADMAP.md) — prioritized delivery and dependency graph.
10. [ENGINEERING_DECISIONS.md](ENGINEERING_DECISIONS.md) — architecture decision records.
11. [PROGRESS.md](PROGRESS.md) — factual initial state and evidence log.
12. [EXTERNAL_RESEARCH.md](EXTERNAL_RESEARCH.md) — external source register and applied lessons.
13. [RESEARCH_INTEGRATION_PLAN.md](RESEARCH_INTEGRATION_PLAN.md) — ER-01–ER-08 execution plan.

## Agent entry point

Read all documents before modifying source. Start P0 in ROADMAP.md; implement only the active checkpoint. Follow existing security_spec.md and firestore.rules. Report changed files, commands, output, limitations and next checkpoint. Never mark a task done because its code exists. No Git push, paid API request, credential change, remote deployment or destructive operation without maintainer authorization. No production visual approval without physical human QA.

## Normative language

MUST = mandatory; SHOULD = default with documented exceptions; MAY = optional. Proposed numerical targets are acceptance design targets, not measurements. Existing claims from AI Studio are not independently verified unless noted in PROGRESS.md.

## Change control

If a requirement conflicts with existing code, document the discrepancy and prefer a small adapter or incremental migration. Record architecture decisions and update acceptance evidence alongside each checkpoint. Do not fabricate telemetry, source provenance, or a successful test result.
