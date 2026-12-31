# Rendering module

Claude Code: Three.js, rigged GLB instances, animations, stage projection and GPU cleanup. Export createRenderer: RendererFactory from index.ts.

`createRenderer` owns a WebGLRenderer, orthographic camera, scene lighting, ground
plane, contact shadows, and a map of temporary tracking IDs. It consumes only
SceneSnapshot data. Normalized mirrored x maps left-to-right in world space and
normalized y maps top-to-bottom to world height; no second camera mirror is applied.
The renderer resizes from the canvas viewport and caps pixel ratio at 1.5.

If the configured local GLB is missing or invalid, initialization falls back to a
small placeholder character and reports no remote request. When a GLB is available,
GLTFLoader loads it locally, SkeletonUtils.clone creates one independent scene per
tracking ID, and each clone has its own AnimationMixer. Animation clips containing
`idle` and `walk` are selected by name; absent clips use the first clip as an idle
fallback. Actions crossfade instead of restarting each render.

Each avatar has damped position, scale and rotation, a spawn scale-in, and a 280ms
despawn scale/fall-out after its tracking ID disappears. A lightweight transparent
contact ellipse is attached per avatar. Shared geometries/materials are disposed
once through the template on renderer disposal; avatar removal does not dispose a
shared GLB resource prematurely.

`RenderMetrics` records frame-time percentiles (bounded to 4096 samples), render FPS,
active/peak avatar count, and optional Chromium `performance.memory` usage. Browser
memory is unavailable in most kiosk browsers and reports `n/a`. `runMockAvatarBenchmark`
and `pnpm render:benchmark` cover 1, 5, 10, 20 and 50 avatars with deterministic
tracking snapshots. This is a CPU scheduling smoke test; it is not a GPU or GLB
performance claim.

Tests cover metrics and mock benchmark shape. The browser Vision benchmark exercises
the placeholder renderer live with YuNet; see VISION_BENCHMARK.md and the Phase 2
rendering notes in the repository root. Final world background, day/night, NPCs and
MoveNet are intentionally outside this module.
