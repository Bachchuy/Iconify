# Hair R&D — Beyond Wigs

Status: experimental; isolated from MVP. Goal: determine whether selective removal of real hair outside a virtual silhouette is feasible on target hardware and acceptable visually.

## 1. Problem

A 3D hair overlay cannot remove pixels already captured by a camera. A depth-only skull proxy hides virtual geometry, not real hair. Hidden ears, scalp and background are not observable in a single frame; reconstruction is an estimate. No promise of faithful recovery or full real-time replacement.

## 2. Candidate pipeline

Input: frame + hair confidence mask + virtual hair coverage mask + protected face/eye/lip mask + pose/timestamp.
Compute soft overhang ROI = real hair confidence × (1 - virtual coverage) × (1 - protected region), with calibrated morphology and feathering. Split background-adjacent and skin/scalp-adjacent regions; uncertain boundary remains unmodified or degraded. Track mask confidence and version.
Background clean plate only for verified static camera/background, registration confidence and scene change detection; invalidate on movement/light shift.
Neural ROI inpaint only on consented offline frames first; use actual model preprocessing and output verification. Distinguish background reconstruction from inferred anatomy; never invent assurance of identity.
Temporal cache: align reconstructed ROI by head/scene motion as appropriate, blend confidence-weighted, reject stale/occluded samples and reset on scene cut. Composition must protect face and not smear old content. If input incompatible, use approved overlay/recolor or explicit still AI.

## 3. Experiments

| ID | Test | Success evidence |
|---|---|---|
| R0 | Real mask overlap on recorded fixtures | correct spatial coordinates, low protected-region violations |
| R1 | Static background clean plate | scene-change invalidation, no visible seams in supported scenario |
| R2 | Real MI-GAN ONNX offline | verified model/license/hash, actual nonempty ROI, output + measured latency |
| R3 | Recorded video sequence | temporal seams/flicker/ghosting judged and measured |
| R4 | Live multi-rate integration | bounded queue, cache age, safe fallback, B2 target if claiming real-time |

MI-GAN code/weights license and expected IO must be verified from upstream before dependency/model acquisition. Existing miganOnnxBenchmark.ts uses opt-in file inspection and synthetic inputs; does not prove real neural hair removal. If approved, add isolated onnxruntime-web loader, explicit user-supplied/downloaded weights, validate input names/shapes/dtypes, EP selection, warmup, memory and repeated inference. Report actual execution provider; capability flag not evidence. No automatic model download or paid service. Avoid copying incompatible licensed code.

## 4. Stop criteria

Stop and document if model cannot execute on target, memory is unacceptable, reconstruction compromises identity, temporal artifacts persist or B2 performance cannot meet agreed target. Do not keep spending resources without measurable improvement. R&D results may support still-image AI path instead. Full live hair replacement remains UNSOLVED until independent visual and performance criteria pass.
