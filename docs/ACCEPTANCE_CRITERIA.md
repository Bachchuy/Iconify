# Acceptance criteria and QA matrix

Status: proposed. Evidence is required for each independent gate.

## 1. Gate model

States: NOT_RUN, PENDING_EVIDENCE, PASS, FAIL, NOT_APPLICABLE (reason required). PASS is scoped to commit, asset revision, device, mode and test protocol version. Changes invalidate affected evidence. Failure must not be hidden by unrelated gate successes.

| ID | Requirement | Evidence |
|---|---|---|
| F0 | reproducible install and build | locked dependency install, exact test/typecheck/build output |
| A0 | legal asset provenance | source URL, license, attribution, rights scope review |
| A1 | valid asset binary | hash match, structural validation, geometry/UV/material report |
| A2 | real renderer loaded | observed correct asset and actual draw; no simulated status |
| A3 | geometric fitting | measured anchor checks across pose/mirror and reviewed alignment |
| A4 | compositing/occlusion | rendered depth/alpha and protected-region evidence |
| A5 | multi-angle coverage | captured required views; separate visual reviewer judgment |
| A6 | target performance | B2 protocol 3 repeats, plus stability test; B0 separate |
| A7 | 3D physical visual acceptance | explicit reviewer sign-off per asset/profile |
| G1 | runtime lifecycle | stream/worker/GPU disposal, permission and context-loss tests |
| G2 | identity/protected lips | canonical + screen-space audit and actual expressions |
| G3 | tracking stability | pose jitter/reacquisition/stale result and loss tests |
| G4 | fallback/capabilities | actual failure and unsupported input cases, no false ready |
| G5 | capture parity | preview/photo/video same crop/mirror/overlay under test |
| G6 | sustained app performance | B2, per character/profile; no best-of pooling |
| G7 | physical overall QA | explicit per-scenario human review |
| S1 | security/privacy | existing rules, authentication, quotas, consent, no automatic paid requests |

P0 fixes existing gates; IDs above are target semantic contracts, migrate aliases explicitly to avoid confusing current G1–G7 definitions.

## 2. Physical QA matrix

Run candidate production character on at least the actual target laptop and representative users/hair styles; initial goal >=3 consented participants if available, otherwise limit compatibility claim to tested subject. Record lighting, camera configuration and hair characteristics without storing unnecessary identity data.

| Scenario | Expected |
|---|---|
| Neutral front | natural placement, no obvious seams |
| Yaw ±30/±60 | tracks head, no visible floating/clipping outside supported range |
| Pitch ±20, roll ±15 | stable scale, no transform flip |
| Speak / smile / open mouth | lips and mouth interior unaltered by beard |
| Glasses / partial occlusion | appropriate layering or explicit conditional fallback |
| Low light / backlight | no aggressive jitter, graceful degradation |
| Short / long / thick hair | truthful compatibility warning, no false removal claim |
| No face / exit / re-enter | hide overlay; recover without stale pose |
| Change filter / mirror | same camera session; matching preview/capture |
| 5-minute run | no crash, runaway queue, unreleased resources or sustained freeze |

For subjective visual assessment use 1–5 ratings for realism, character recognizability, fitting, blending and temporal stability. Proposed production criterion: >=4/5 each by reviewer and no critical clipping, lip artifact or misleading availability. Subjective ratings cannot replace measured performance. Reviewer may reject even if scores pass. Record reviewer role, date, scenario, evidence ID and notes; never auto-generate approval.

## 3. Release checklist

- [ ] F0, G1–G6 and S1 passed for production configuration.
- [ ] Each enabled character has relevant A0–A7/G7 evidence, or a documented limited fallback.
- [ ] Physical webcam approval recorded for the production slices.
- [ ] All failed/unknown effects disabled or explicitly experimental.
- [ ] No automatic AI invocation and no secret exposure; save/share explicit.
- [ ] Rollback path verified and docs current.
- [ ] Maintainer explicitly authorizes release.

R&D hair removal, external provider keys and perfect unrestricted hairstyle replacement are not MVP blockers. Never release experimental capability as supported without evidence.
