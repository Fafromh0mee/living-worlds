# Phase 2.2 — Benchmark Correction & Manual Testing

## Changes

- `RenderMetrics` now initializes its interval at the first recorded render, reports p50/p95/p99 CPU frame time, and resets all timing state deterministically.
- `IndependentRenderLoop` reports render FPS and rAF FPS separately, plus rAF interval p50/p95/p99. Warm-up can be discarded with `resetTelemetry()`.
- Avatar contact-shadow geometry and material are disposed on despawn.
- Renderer telemetry now includes WebGL vendor/renderer, drawing-buffer dimensions, geometries, textures, calls, triangles, and optional JS heap.
- `/benchmark` is a static/offline manual test route. It runs 0/1/5/6/10/20/30/50 sequentially with configurable 5 s warm-up, 30 s measurement, DPR 0.5/0.75/1.0/1.5, shadows, 30/60/uncapped FPS, and manifest character selection. Results export as JSON or CSV.

## Verification

- `pnpm check`: passed, 29 tests.
- `pnpm build`: passed; static routes include `/` and `/benchmark`.
- Corrected browser benchmark: headless Chrome, 1 s warm-up + 3 s measurement, DPR 1, shadows on, 30 FPS cap, 679×338 drawing buffer.

| avatars | render FPS | rAF FPS | rAF p50/p95/p99 | CPU p50/p95 | calls | triangles | geometries | textures | heap MB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 22.59 | 60.00 | 16.7/16.8/16.8 ms | 0.20/0.30 ms | 1 | 2 | 1 | 3 | 5.80 |
| 1 | 22.37 | 60.00 | 16.7/16.7/16.8 ms | 0.50/0.80 ms | 8 | 1,414 | 6 | 3 | 7.57 |
| 5 | 21.91 | 60.00 | 16.7/16.8/16.8 ms | 0.50/0.80 ms | 34 | 6,902 | 10 | 3 | 8.25 |
| 6 | 22.79 | 60.00 | 16.7/16.8/16.8 ms | 0.40/0.70 ms | 39 | 8,154 | 11 | 3 | 9.98 |
| 10 | 22.33 | 60.00 | 16.7/16.8/16.8 ms | 0.40/0.60 ms | 65 | 13,642 | 15 | 3 | 8.01 |
| 20 | 22.80 | 60.00 | 16.7/16.7/16.8 ms | 0.60/0.80 ms | 133 | 27,602 | 25 | 3 | 10.27 |
| 30 | 22.46 | 60.00 | 16.7/16.7/16.8 ms | 1.00/1.70 ms | 189 | 40,602 | 35 | 3 | 10.47 |
| 50 | 22.92 | 60.00 | 16.7/16.7/16.8 ms | 1.20/2.20 ms | 327 | 68,682 | 55 | 3 | 8.28 |

The current browser exposes JS heap (`memoryMeasured=true`) but heap readings are sampled values rather than GPU memory. The browser-reported WebGL strings are captured in exported JSON; the benchmark host was hardware-backed ANGLE Metal on Apple M3 Pro.

## Invalidated results

All Phase 2.1 benchmark FPS values (including 33.74 FPS at one avatar and 6.42 FPS at 50) are invalidated for decision-making. They were produced before first-sample interval initialization and used a different benchmark target (60 FPS). The corrected run above is the baseline for future comparisons.

## Manual Chrome procedure

1. Build and serve offline: `pnpm build && pnpm start`.
2. Open `http://localhost:3000/benchmark` in Chrome.
3. Keep warm-up at `5000 ms` and measurement at `30000 ms` for production evidence.
4. Run one configuration at a time; do not interact with the page during the sequence.
5. Export JSON and CSV after completion. Record browser version, GPU/backend, display power state, canvas dimensions, and whether JS heap was available.
6. Repeat the matrix for shadows on/off, DPR 0.5/0.75/1.0/1.5, and FPS 30/60/uncapped. A registered GLB appears automatically when added to the manifest and local `/public/characters` directory.

Repeated spawn/despawn now disposes contact-shadow resources in the renderer lifecycle. A long-run browser churn test is still recommended on the target kiosk to verify GPU allocation stability; this automated benchmark uses one stable crowd per case and cannot prove driver-level GPU memory reclamation.
