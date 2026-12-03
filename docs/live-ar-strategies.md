# Live AR strategies — visual recovery

## Active routes
- Gojo: dedicated Canvas2D hybrid, actual bundled `gojo-hair.webp` and `gojo-blindfold.webp`; non-overlapping hair regions, photographed highlights, cached iris texture. No SVG/vector fallback or live GLB.
- Einstein / Marx: `real_person_beard_hair` strategy implemented using dedicated lightweight photoreal 2.5D composition of bundled hair and facial-hair WebPs. This deliberately replaces the previous recolor-only live route. Marx's gray seven-region UV material remains available for Native V2/lab, but cannot represent the full beard silhouette by itself.
- Zelensky / Trump: Native V2 facial hair/recolor, no 3D. Trump remains recolor-only pending visual acceptance.
- Other characters and lab paths retain existing behavior. Native initialization failure selects legacy fallback.

## Stability and budget
- Compositor maximum 35 submissions/s, fixed 640px longest dimension on the dedicated routes to avoid resolution oscillation. Downscaled tracking input, no same-video-frame re-inference.
- Last good pose hold 300ms, fade until 750ms; transient no-face observations do not discard the last valid pose.
- Segmentation runs only where needed: Einstein/Marx do not require it; Gojo optional front-hair mask in high quality only. Native recolor cadence 0/5/7Hz nominal (adaptive lower, slow-inference cooldown).
- Last-good hair mask holds 500ms, fades until 750ms. No lab GPU timer/pixel audit in live.
- Photo volume path skips per-frame ambient tint buffers, shadows, particles and slice warps. Mouth interior remains original camera pixels.

## Validation and limitations
- lint, tests (65/65), production build and Chromium/SwiftShader synthetic pixel smoke pass.
- Smoke confirms Gojo uses decoded raster assets, normal/blindfold/six eyes, split view and missing-iris fallback. Einstein hair and mustache change pixels; Marx beard extends below the synthetic chin.
- These are synthetic geometry and pixel tests, not real-camera FPS or human visual acceptance. No full natural-hair removal, volumetric 3D reconstruction or calibrated scene relighting. Photo overlays may still misalign on large yaw, and protruding real hair can remain visible. Existing human QA flags remain unchanged.
- Build retains large-chunk and DeepAR eval warnings.
