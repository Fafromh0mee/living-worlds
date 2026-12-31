# Renderer Performance Audit (read-only)

Date: 2026-12-31  
Scope: Phase 2.1 placeholder renderer and browser benchmark. No implementation or dependency changes were made.

## Executive findings

The benchmark browser is using hardware-backed ANGLE Metal on an Apple M3 Pro, not SwiftShader: Chrome reports `ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro)`, `displayType=ANGLE_METAL`, `webgl=enabled`, `gpu_compositing=enabled`, and `skiaBackendType=GraphiteDawnMetal`. The benchmark is headless Chrome, but it is not software rendering.

The benchmark does **not** use the production 30 FPS cap. `runWebGLPlaceholderBenchmark()` constructs `IndependentRenderLoop(..., 60)`, so the 33.1–33.7 FPS one-avatar result does not exceed its configured cap. It is below the benchmark's 60 FPS target. The production kiosk uses `KIOSK_CONFIG.targetRenderFps = 30`.

There is also a telemetry correctness issue: `RenderMetrics.begin()` is never called by the renderer, so its elapsed interval starts at zero/performance-time-origin rather than the first render. On a fresh benchmark page this happens to approximate the run window, but it is not a reliable FPS denominator. The telemetry field is labelled as render-calls-over-rAF-time, while the renderer report currently uses this separate `RenderMetrics` denominator. Treat the reported render FPS as directional until the interval is explicitly initialized at the first sample.

The dominant measured scaling signal is render-call/GPU submission pressure, not JavaScript scene-update work: at 50 avatars there are 311 draw calls and 67,402 triangles while CPU renderer p95 is only 1.4 ms and rAF remains ~16.7 ms. The exact GPU wait versus shadow-pass contribution is not isolated by the current telemetry; timer queries or controlled renderer flags are required for proof.

## Browser/backend evidence

Collected through Chrome DevTools `SystemInfo.getInfo` from the benchmark browser:

- Chrome 159.0.8154.113, `--headless=new`.
- GPU: Apple M3 Pro; ANGLE Metal renderer; Apple driver 26.2.
- `glImplementationParts`: `(gl=egl-angle,angle=metal)`.
- `webgl`: enabled; `gpu_compositing`: enabled; `rasterization`: enabled.
- No SwiftShader, `llvmpipe`, or software-only backend was reported.
- Host GPU inventory also reports Apple M3 Pro with Metal 4 support.

This is not evidence for GTX 1660 Ti performance and should not be generalized to kiosk hardware.

## Current benchmark measurements

Latest run: headless Chrome, 1.5 seconds per case, canvas CSS/pixel size 679×338, DPR 1.0, shadows enabled, benchmark loop target 60 FPS. Values are measured unless marked estimated.

| avatars | render FPS | rAF p50/p95 | CPU render p95 | draw calls | triangles | canvas pixels | memory |
|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 33.12 | 16.7/16.8 ms | 0.8 ms | 8 | 1,414 | 679×338 | n/a |
| 5 | 17.27 | 16.7/16.8 ms | 0.7 ms | 32 | 6,742 | 679×338 | n/a |
| 10 | 12.14 | 16.7/16.7 ms | 0.8 ms | 61 | 13,322 | 679×338 | n/a |
| 20 | 10.04 | 16.7/16.7 ms | 1.1 ms | 123 | 26,802 | 679×338 | n/a |
| 30 | 7.38 | 16.7/16.8 ms | 1.1 ms | 187 | 40,442 | 679×338 | n/a |
| 50 | 6.41 | 16.7/16.7 ms | 1.4 ms | 311 | 67,402 | 679×338 | n/a |

`performance.memory` is unavailable in this browser, so per-count JS heap is not measured. GPU memory is not exposed by the current benchmark. Draw calls and triangle counts are Three.js `renderer.info.render` values from the last rendered frame.

## Geometry, materials, and shadows

Static inspection of the placeholder path shows, per avatar:

- 5 meshes: capsule body, sphere head, two eye spheres, and contact-shadow circle.
- 5 newly allocated geometries per avatar.
- 4 materials per avatar: body, head, one shared eye material for the two eyes, and contact shadow.
- The ground adds one mesh/material and is shared.
- The directional light has a 1024×1024 shadow map; the ground receives shadows and avatar meshes cast/receive shadows.
- `renderer.info` draw calls include the normal scene and shadow work, but the current telemetry does not expose shadow-pass calls separately. The extra calls above the expected ground + five avatar meshes are consistent with shadow work, but that attribution is an inference, not a direct measurement.

Templates are cloned with `SkeletonUtils.clone`; template geometry/materials are shared by clones. Placeholder avatars do not use mixers. There is no second renderer loop: Vision has its own capture/debug scheduler and `IndependentRenderLoop` is the only loop that calls `renderer.render`.

## Controlled comparison status

| comparison | result | limitation |
|---|---|---|
| Headless hardware-backed browser | measured above | ANGLE Metal, not software |
| Hardware-accelerated headed browser | not available through the active CDP harness | no headed remote-debugging target exposed |
| Shadows enabled vs disabled | not run | current browser hook has no shadow flag and code was not modified for audit |
| DPR 1.0 vs 0.75 | not run | current hook hardcodes pixel ratio 1.0 |
| 0/1/6/10/20/30/50 | 1/10/20/30/50 measured | hook exposes only 1/5/10/20/30/50; 0 and 6 require a configurable audit harness |

Therefore no shadows-off, DPR-.75, headed, zero-avatar, or six-avatar performance claims are made here. The prior 1/5/10/20/30/50 run and this run are the only comparable measurements available from the existing hook.

## Lifecycle and allocation audit

Positive findings:

- Vision `onPaint` publishes snapshots; it does not render.
- The independent loop is stopped before session/renderer disposal.
- Renderer disposal is idempotent and releases template geometry/materials, ground resources, render lists, and WebGLRenderer resources.
- React state updates are tied to Vision stats (~15 Hz), not every render frame.

Issue found:

- `disposeAvatar()` stops the mixer and removes the root but does not dispose that avatar's unique contact-shadow geometry/material. Repeated spawn/despawn can therefore retain GPU resources. This is a concrete leak risk, even though the benchmark creates each renderer once per count and cannot expose long-run churn.

## Recommendations, ranked

1. **High impact / low effort:** add explicit contact-shadow resource disposal on avatar despawn; verify with repeated spawn/despawn and GPU-resource snapshots.
2. **High impact / medium effort:** disable or simplify per-avatar casting shadows for the crowd, or use one shared/contact-shadow technique. Measure shadows-on/off at the target canvas size.
3. **High impact / medium effort:** share placeholder geometries/materials across avatars rather than allocating five geometries and four materials per avatar; preserve independent transforms.
4. **High impact / medium effort:** add a configurable audit harness for counts, DPR, shadows, duration, and 0-avatar baseline; add WebGL timer-query GPU duration when available.
5. **Medium impact / medium effort:** consider instancing for placeholder crowd meshes and batch contact shadows.
6. **Medium impact / low effort:** use DPR 0.75 or a tested dynamic DPR policy on kiosk hardware if visual quality permits.

Until the shadows/DPR/timer-query comparisons are measured on the target kiosk GPU, the primary bottleneck should be described as **render-call and GPU pipeline pressure correlated with avatar count**, with shadow passes a leading candidate—not as a proven single-pass bottleneck.
