# Live AR strategies — implementation notes

## Scope
- Gojo uses its own Canvas2D hybrid renderer. Existing authored GLB files remain available to the research/benchmark lab, not the Gojo live route.
- Zelensky, Einstein, Trump and Marx use Native V2 facial hair/recolor when WebGL2 is available. Trump is recolor-only in this route. Other characters retain their existing renderer preference. Native initialization failure selects the existing legacy path rather than a black camera canvas.
- The `real_person_beard` strategy type is reserved for future dedicated beard-only routing; no unrelated presets were migrated.

## Live budgets
- Compositor: no more than 35 submissions/s; actual FPS depends on source, refresh and device.
- Segmentation target: Performance 0 Hz, Balanced 5 Hz (4 when reduced), Quality 7 Hz (6 when reduced). Slow inference cooldown may reduce the effective rate further.
- Last-good mask retains its original capture timestamp, holds fully through 500 ms, fades by 750 ms. Empty or failed results do not refresh it.
- Repeated frame-budget overruns lower segmentation quality and render resolution temporarily. Gojo can drop optional mask occlusion/highlights.
- Live Native V2 uses a bounded 512px CPU atlas cache, no lab pixel audit or GPU timing queries. Lab quality/audit paths are unchanged.

## Visual modes and limitations
- Gojo normal / blindfold / six eyes are mutually exclusive; six eyes requires actual 478-point tracking and eye contours. Unsupported live DNA controls are disabled; AI DNA stays available for still-image generation.
- Gojo assets are original procedural rasterized artwork (seven reusable layers), not a photographic or artist-reviewed final wig. Occlusion is partial and limited to the front layer, not removal of the user's hair.
- Marx's seven-region silver-gray beard is projected onto the existing canonical face mesh; full physical beard volume below the chin is not implemented. Hair recolor changes color, not hairstyle geometry.
- No physical webcam, GPU performance or human visual QA certification is implied by automated tests. Existing QA flags remain intact.

## Validation
`npm run lint`, `npm test` (64/64), `npm run build`, `npm run test:camera-texture -- --existing`.
The synthetic Chromium/SwiftShader smoke validates live camera texture and mask recolor, Gojo hair/eye/accessory pixel changes, front-only mask path, split view, and missing-iris fallback. Build reports existing large chunks and DeepAR eval warnings. Physical webcam acceptance remains pending.
