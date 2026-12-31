# Phase 4A — First Production Character Integration

## GLB audit

Audited the preserved file `public/models/momo.glb` before registration.

- File: 13,115,156 bytes; GLB 2.0; generator `Khronos glTF Blender I/O v4.5.51`.
- One mesh and one triangle-list primitive; 10,000 indexed triangles.
- One material, three textures/images, all embedded in the single 12,681,592-byte buffer. No external buffer or image URI dependencies.
- One skin named `SmartRigArmature`, 28 joints, with `mixamorig:Hips`, `Spine`, `Spine1/2`, `Neck`, `Head`, limbs, hands and toes. Mesh attributes include `JOINTS_0` and `WEIGHTS_0`.
- Bind-pose position bounds: X −0.666… to 0.666…, Y 0 to 1.9, Z −0.589… to 0.589. The asset is upright, Y-up, with no file-level rotation or translation requiring correction; manifest orientation is `{x:0,y:0,z:0}` and scale `1`.
- Actual clips and durations: `Running` 0.633 s, `Walking` 1.033 s, `Arm_Circle_Shuffle` 9.667 s, `Finger_Wag_No` 5.0 s, `FunnyDancing_01` 7.733 s, `Hop_with_Arms_Raised` 2.333 s, `Pod_Baby_Groove` 13.333 s, `Shrug` 2.0 s, `Stand_and_Chat` 5.167 s, `Wave_One_Hand` 4.1 s, `Wave_for_Help_1` 0.533 s, `Wave_for_Help_2` 1.5 s, `Wave_for_Help_3` 3.167 s, and `walking_2` 1.167 s.
- All clips include `mixamorig:Hips` translation channels. The manifest uses `strip-root-position`; the loader clones clips and removes Hips/root position tracks so tracking controls world position without animation root drift.
- SHA-256: `d5ebb846c3457e9f207e3a2e842602f39cb578a29e61b8bb0359475e5100624e`.

`pnpm validate:characters` reports Momo valid with one skin and all mapped clips present. The missing placeholder GLB remains a deliberate fallback condition.

## Integration

Momo is registered at `/models/momo.glb` and is the manifest default. `Stand_and_Chat` is the idle clip; `Walking` is the walk clip. Required bones are recorded in the manifest. Each avatar still receives its own `SkeletonUtils.clone` and `AnimationMixer`; template geometry/materials/textures remain shared where Three.js cloning permits. Track assignment is stable and production entries are preferred over the placeholder; placeholder fallback remains available when a local asset cannot load.

The existing mirrored normalized coordinates, smoothing, crossfades, spawn scale-in, lost/despawn fade-out, and 15 Hz YuNet production default are unchanged. No tracking algorithm changes were made.

## Background video mode

The kiosk expects `/backgrounds/enchanted-forest.mp4` (file path `public/backgrounds/enchanted-forest.mp4`). The video element is muted, autoplay, looping, `playsInline`, and `object-fit: cover`, behind a transparent Three.js canvas. Video playback is independent from Vision input: the local prerecorded-video Vision source continues through `FileVideoSource` while this background element plays separately. Missing video triggers procedural-environment restoration.

Interactive procedural environment mode remains the default. Video mode disables opaque environment layers and preserves avatar contact shadows.

## Benchmark and preview

`/benchmark` now offers Momo or placeholder selection, `Stand_and_Chat` idle or `Walking` walk preview, and sequential 1/6/10/20/30/50 Momo-capable tests (the existing full matrix also retains 0/5). Use 1920×1080, 5 s warm-up and 30 s measurement for production evidence. JSON/CSV exports include character, animation mode, stage size, environment flags, FPS, intervals, CPU work, draw calls, triangles, geometries, textures, WebGL backend, and memory availability.

The corrected browser smoke used Momo at 1920×1080, 100 ms warm-up and 300 ms measurement on the available headless ANGLE Metal backend. It loaded the production mesh successfully and reported:

| avatars | render FPS | rAF FPS | draw calls | triangles |
|---:|---:|---:|---:|---:|
| 1 | 30.00 | 60.00 | 10 | 21,066 |
| 6 | 28.24 | 60.01 | 25 | 121,166 |
| 10 | 28.24 | 60.01 | 37 | 201,246 |
| 20 | 28.25 | 60.03 | 67 | 401,446 |
| 30 | 30.00 | 59.99 | 97 | 601,646 |
| 50 | 30.00 | 60.00 | 157 | 1,002,046 |

The short smoke repeatedly created and disposed renderers for all eight counts, exercising template, mixer, environment, and WebGL cleanup paths. A 30-second target-kiosk run remains required for final capacity approval. Production asset replacement remains offline-only; no external downloads were made.

## Verification

- `pnpm check`: passed, 31 tests.
- `pnpm build`: passed; static `/` and `/benchmark` routes generated.
- `pnpm validate:characters`: Momo valid; placeholder missing fallback reported as expected.
- Browser smoke: passed with Momo at 1920×1080 and ANGLE Metal / Apple M3 Pro.
