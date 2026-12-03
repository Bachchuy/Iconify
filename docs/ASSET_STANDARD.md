# Character asset specification

Version 1.0.0 — proposed schema and workflow.

## 1. Canonical asset package

Keep existing public/ar-assets and 3d/manifest.json until migration. One canonical manifest, versioned IDs and immutable content hashes. Avoid silent overwrite of approved assets; new revision invalidates matching QA.

```json
{
  "schemaVersion": "2.0",
  "id": "example-hair",
  "revision": 1,
  "trait": "hair_style",
  "characterIds": ["example"],
  "file": "example.glb",
  "sha256": "REQUIRED_ACTUAL_HASH",
  "source": {"url": "REQUIRED", "author": "REQUIRED", "license": "REQUIRED", "attribution": "REQUIRED"},
  "rig": {"version": "cranial-v1", "units": "m", "up": "+Y", "forward": "+Z",
    "anchors": {"crown": [0,0,0], "hairline": [0,0,0], "leftTemple": [0,0,0], "rightTemple": [0,0,0], "occipital": [0,0,0]},
    "scaleRange": {"width": [0.9,1.1], "height": [0.9,1.1], "depth": [0.9,1.1]}},
  "lods": [{"level": 0, "file": "example.glb", "triangles": 5000}],
  "qa": {"state": "unverified"}
}
```

Example only; placeholder anchors/hashes cannot be accepted. Actual anchor data must be calibrated to asset coordinates. Existing pivot config can be adapted, not blindly replaced.

## 2. Geometry and materials

GLB 2.0, valid accessor ranges, finite positions, indexed triangles where appropriate, normals and UVs, consistent axes and origin. Initial geometry target 3k–15k tris; use measured LOD benefits, not polygon count as art-quality proxy. Texture 512–1024 for initial profiles, base color sRGB, normal maps linear, alpha cutout/appropriate blending with tested edge behavior. Avoid halos, backface holes, harsh plastic sheen, inconsistent lighting and oversized silhouettes. Document material count, draw calls, memory and texture sizes.

Hair fit: reference skull dimensions, crown/hairline/temple anchors, bounded deformation, ear/forehead occlusion; no guarantee of hidden scalp geometry. Use depth-only proxy to prevent virtual hair clipping, not to erase natural pixels. Compatibility rule based on measured overhang + confidence; unknown mask is not compatible by default.

Facial hair: canonical UV registration; region density, color, strand direction, alpha and lighting metadata; protect lip and mouth pixels across expressions. Accessories: attachment anchors, depth order, pivot, mirror policy; avoid stretching rigid objects. 2.5D art: transparent assets, clean fringe, consistent views, stable anatomical scale.

## 3. Asset workflow

Acquire permitted source → record source checksum/license → reproducible conversion → inspect binary and textures → fit neutral rig → multi-angle captures → webcam review → performance profiling → publish approved revision. Current script scripts/build-hair-glbs.py is existing conversion basis. Verify licenses upstream before distribution; mesh license does not imply rights to fictional character, names, logos, likeness or trademarks.

## 4. QA sheet

Minimum views: front, yaw ±30°, ±60°, pitch ±20°, mirror, neutral/smile/talk; back view in turntable only. Inspect wireframe and UV separately from final visual. Test short, long/thick and textured natural hair; glasses and lighting variants. Record clipping, floating edges, hairline alignment, temporal jitter and overhang with screenshot/video identifiers. No automatic visual pass from generated screenshots. Physical webcam QA is independent.

## 5. Initial reference assets

- makehuman_short02_cc0.glb — 3344 tris reported; hash independently matches manifest.
- gojo_stylized_white_v1.glb — 14688 tris reported; hash independently matches manifest.
- Trump 2.5D layers — failed prior human QA as reported; experimental.
- Source rights and metadata accuracy beyond checksums not independently verified.
