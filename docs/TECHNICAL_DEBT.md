# Technical debt register — independent audit

Date: 2026-12-03. Findings from read-only inspection via EasyMCP. All listed fixes remain open.

| ID | Priority | Evidence / location | Required closure |
|---|---|---|---|
| TD-01 | P0 | authored3dHairRenderer.ts:833–921: 300-frame loop only renders Three.js; tracking/compositing set 0, hardware CPU submit may return before GPU completion, chunked loop not camera cadence | Label microbench; separate real live benchmark, no false certification |
| TD-02 | P0 | BeyondWigsResearchPanel.tsx:582: fittingValidated = isLoaded | Independent anchor/pose/mirror evidence |
| TD-03 | P0 | BeyondWigsResearchPanel.tsx:585–587: material flags imply occlusion verification; A5 angle list implies audit | Separate capability/coverage from observed correctness |
| TD-04 | P0 | BeyondWigsResearchPanel.tsx:593–595: A6 uses fullHairPipelineRenderMs; A7 always false | Separate evidence-driven render/hardware gates; explicit per-asset human result |
| TD-05 | P0 | LiveCameraStudio.tsx:223–227: GLB loaded inferred from renderer + preset; WebGL2 inferred from selected mode; DEFAULT_RUNTIME_CAPABILITIES assumes readiness | Real session events, default unknown, correct asset ID and fallback reason |
| TD-06 | P0 | ArBenchmarkLabModal.tsx:977–1005; qualityGates.ts: aggregates samples, uses best hardware FPS, G6 text 300x3 but threshold only >=300 | Require each repeat of same target profile; reject mixing devices/modes; check cadence and tail latency |
| TD-07 | P0 | qualityGates.ts: absent screen-space lip audit accepted when compositing passes | Pending when required evidence absent |
| TD-08 | P1 | LiveCameraStudio.tsx:131–138: Legacy default; Native opt-in | Preserve until quality and regression release gates; explicit default transition |
| TD-09 | P1 | miganOnnxBenchmark.ts: checks global ort, empty-image synthetic inference; package.json no onnxruntime-web | Label synthetic readiness; explicit real ROI runner and runtime, separate research |
| TD-10 | P0 | Local root not a Git repo, node_modules absent, no test script, README template | Reproducible local baseline; lockfile, real tests, documented commands |
| TD-11 | P1 | GLB manifest stored in JSON and TS | Single source or tested parity, validate bytes and source rights separately |
| TD-12 | P1 | GPU classification via renderer string regex in authored3dHairRenderer.ts | Unknown/masked renderer cannot certify hardware without corroboration |
| TD-13 | P1 | LiveCameraStudio.tsx 2030 lines, multiple runtime/lab concerns | Extract via adapters after baseline; avoid broad rewrite |
| TD-14 | P2 | Snap/DeepAR credentials/effects unavailable; existing providers unverified | Keep experimental, no production availability claims |
| TD-15 | P2 | 2.5D Trump failed human QA; 3D cannot remove real overhang | Compatibility gating, R&D only until evidence |

Priority labels here are defect severity, not roadmap phase. Close with regression tests + evidence; code review alone does not prove visual acceptance. Line references are baseline and may shift.

## Verified positives

Both bundled GLBs exist; independent certutil SHA256 matches manifest. Node v24.19.0 and npm 11.17.0 observed. No independent build, test, GPU, camera or license-source verification has been performed. AI Studio's claimed 47 tests and SwiftShader timings remain reported, not reproduced.
