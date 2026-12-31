# Phase 4B — Multiple Production Characters

## Local asset audit

Both registered production assets are self-contained GLB2 files with one skinned mesh, one skin, one material, three embedded textures/images, and no external buffer URI:

| Character | Path | Size | Clips | Checksum |
| --- | --- | ---: | --- | --- |
| Momo | `/models/momo.glb` | 13,115,156 bytes | 14 | `d5ebb846c3457e9f207e3a2e842602f39cb578a29e61b8bb0359475e5100624e` |
| Sprout | `/models/sprout.glb` | 11,407,236 bytes | 11 | `270bc0594d20f0f7eef1fdcb63462b13154af63341b16bb0430c7e25f8960c0f` |

Both use the `mixamorig` rig and provide `Stand_and_Chat` and `Walking`. Root-position tracks are stripped by the shared controller. Missing or invalid files fall back to the procedural placeholder without changing tracking behavior.

## Assignment and loading

The renderer preloads every registered local character into a session template cache. Each visitor receives an independent `SkeletonUtils.clone` and `AnimationMixer`; source geometry, materials and textures remain shared through the templates. Mixed mode balances active assignments and avoids assigning the same character to nearby visitors where an alternative is available. The track-to-avatar map preserves the assignment through coasting and reacquisition.

`/benchmark` now supports `mixed (balanced)`, Momo, Sprout and placeholder selection. Use the sequential browser benchmark at 1920×1080 with 6, 20 and 50 avatars for the production crowd checks. The benchmark remains a manual WebGL measurement surface; results depend on the browser GPU/backend.

Validation command:

```sh
pnpm validate:characters
```

Production files remain under `public/models/` and must be replaced only with offline GLB files whose manifest entry records clip names, transforms, root-motion policy, license and checksum.
