# Architecture decision records

All ADRs below are proposed for maintainer review; no implementation claim.

| ADR | Decision | Rationale / tradeoff |
|---|---|---|
| 001 | Incremental migration; keep React/TS/Vite/Express/Firebase | Avoid rewrite and existing feature regressions; adapters introduce temporary complexity |
| 002 | Hybrid local AR + explicit still AI | Live overlay cannot reconstruct arbitrary occluded hair; still AI may incur quota/cost and needs consent |
| 003 | WebGL2 production baseline, WebGPU optional research | Preserve existing pipeline and compatibility; actual device support must be measured |
| 004 | Single session and multi-rate scheduling | Bound inference queue, avoid duplicate work; interpolation may introduce lag, require QA |
| 005 | Evidence-first gates, unknown != ready | Prevent misleading benchmark/asset statuses; stricter validation may leave more pending |
| 006 | Preserve Legacy fallback until Native verified | Safe rollback; maintain two render adapters temporarily |
| 007 | Character DNA and data-driven asset manifests | Reuse renderer per trait; enforce schema and version compatibility |
| 008 | P4 optional R&D, no paid SDK dependency | Protect MVP schedule and budget; full hair replacement may remain unsupported |
| 009 | Freeze social feature expansion | Keep existing behavior but prioritize camera; no destructive removal |
| 010 | Private local AR, explicit remote AI and sharing | Protect camera data; remote inference subject to provider/privacy/quota boundaries |

For each accepted/revised decision append date, owner, alternatives, evidence, consequences and superseded ADR. Numerical budgets are proposed until measurements. Existing security_spec.md remains authoritative for current security requirements; reconcile any conflict before implementation.
