# Phase 2.1 — Performance & Production Asset Readiness

## Completed

- Vision publishes the newest `TrackingFrame`; it never calls Three.js. `IndependentRenderLoop` owns one `requestAnimationFrame`, caps production rendering at 30 FPS, interpolates with delta time, and stops before renderer/session disposal.
- Telemetry now separates measured values from estimates: rAF interval p50/p95, render-call FPS, renderer CPU work p50/p95, inference FPS, estimated dropped frames, active avatars, source/canvas dimensions, WebGL draw calls/triangles, and optional `performance.memory` JS heap.
- `src/modules/rendering/browser-benchmark.ts` and `pnpm render:browser` run a real browser WebGL placeholder benchmark. The old `pnpm render:benchmark` remains a CPU traversal benchmark and is labelled as such.
- `character-manifest.ts` is the typed local registration point. Track IDs select entries deterministically; missing GLBs fall back to placeholders. `pnpm validate:characters` validates local GLBs and `--strict` is suitable for release CI.
- Provisional defaults: confidence `0.6`, capacity `6`, detection `15 Hz`, camera `1280x720`, render DPR `1.0`. YuNet preprocessing and tracking association are unchanged.

## Measured results

`pnpm check`: passed (lint, typecheck, 26 tests). `pnpm build`: passed. `pnpm validate:characters`: command passed with the expected warning/error record that `/public/characters/companion.glb` is not present. No production assets were downloaded.

Browser WebGL benchmark (headless Chrome, 679×338 canvas, DPR 1, 1.5 s per case):

| placeholders | render FPS | rAF p50/p95 | CPU render p95 | draw calls | triangles |
|---:|---:|---:|---:|---:|---:|
| 1 | 33.74 | 16.7/16.8 ms | 0.9 ms | 8 | 1,414 |
| 5 | 18.14 | 16.7/16.8 ms | 0.9 ms | 32 | 6,742 |
| 10 | 12.27 | 16.7/16.8 ms | 0.9 ms | 61 | 13,322 |
| 20 | 9.49 | 16.7/16.7 ms | 1.1 ms | 123 | 26,802 |
| 30 | 8.03 | 16.7/16.7 ms | 2.5 ms | 185 | 40,282 |
| 50 | 6.42 | 16.7/16.7 ms | 3.3 ms | 311 | 67,402 |

These are browser/WebGL measurements on the test host, not a hardware guarantee. The rAF interval is healthy while render-call FPS is lower because the benchmark intentionally measures actual WebGL work. Dropped-frame counts are estimates derived from render intervals over the configured frame budget. JS heap is measured only when Chromium exposes `performance.memory`.

The prior integrated Vision smoke result (15.3 detection FPS, 26.5 integrated render FPS, renderer CPU p95 0.6 ms) remains valid audit evidence. The 26.5 FPS value was caused by the old Vision-callback-driven render cadence; Phase 2.1 removes that coupling. Re-run the smoke harness on the new build for a direct before/after comparison.

## Asset integration

Place local files at `/public/characters/<id>.glb` and register each in `CHARACTER_MANIFEST` with a stable `id`, scale, Euler orientation, idle/walk clip names, root-motion policy, and license/attribution metadata. The current placeholder registration is `/characters/companion.glb` and intentionally has no file.

Meshy files must be GLB v2 with an embedded buffer, at least one skin, a consistent armature/root, and named clips matching the manifest (for example `Idle` and `Walk`). Missing clips use the first available action or placeholder bobbing. Root-motion channels must be baked out, or the manifest must explicitly select the strip policy before production approval. `SkeletonUtils.clone` and a separate `AnimationMixer` are used for every avatar.

## Remaining limitations and next steps

1. Add approved, locally packaged Meshy GLBs and run `pnpm validate:characters --strict`.
2. Repeat `pnpm render:browser` on the target kiosk GPU at the production canvas size; set a tested avatar budget based on render FPS, not CPU-only numbers.
3. Re-run the Vision browser smoke test with the same source video and compare detection/render telemetry. Keep camera, confidence, capacity, and DPR in the exported configuration.
4. Environment art, day/night, NPC behavior, MoveNet, and tracking algorithm changes remain out of scope for this phase.
