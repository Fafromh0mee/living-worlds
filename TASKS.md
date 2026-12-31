# Tasks and ownership

P0 = implementation prerequisite; P1 = event readiness; P2 = optional improvement.
Checkboxes indicate delivered work, not merely architectural decisions.

| Priority | Owner | Task | Acceptance / dependencies |
| --- | --- | --- | --- |
| P0 | Core | [x] Scaffold and docs | Next.js shell, static export, no added dependencies |
| P0 | Core | [x] Shared contract v1 | Typed camera/detector/tracker/world/companion/renderer ports |
| P0 | Core | [x] Coordinate boundary | Mirroring, clipping, invalid-input tests |
| P0 | Core | [x] Commands and preview | Lint, typecheck, native tests, build, loopback static host |
| P0 | Core | [x] Pin implementation dependencies | three 0.188.0, @types/three 0.188.0 (dev), onnxruntime-web 1.31.1 with bundled types; adapters pending |
| P0 | Core | [x] Acquire and validate YuNet | Pinned MIT model/checksum, schema/codec tests, browser WASM fixture inference; real-crowd validation pending |
| P0 | Core | [x] Camera and inference worker | Configurable capture, abort/retry, local WASM, one frame in flight; synthetic camera browser tests |
| P0 | Core | [x] Multi-person tracker | Spatial association, temporary IDs, position/scale smoothing, lifecycle/stall/expiry tests; ambiguous crossings remain a limitation |
| P0 | Core | [x] Local media crowd benchmark | Image batches + realtime prerecorded video, bounded aggregate metrics, optional dependency-free Chrome harness |
| P0 | Core | [x] Three.js character renderer | createRenderer contract, orthographic mirrored stage, placeholder fallback, GLB/SkeletonUtils path, independent mixers, smoothing/lifecycle/shadows |
| P0 | Claude Code | [ ] Single living garden | createWorld contract, continuous real-time dayPhase, injected-clock tests |
| P0 | Claude Code | [ ] Adaptive companions | createCompanions contract, proximity/motion/dwell transitions, cooldowns, expired-target cleanup |
| P0 | Core | [x] Vision-to-renderer composition | Live YuNet snapshots drive renderer; render FPS/frame percentiles/memory telemetry; world/companions remain empty |
| P1 | Core | [x] Vision operator lifecycle UI | Start/stop, resolution, confidence, denied camera, missing model, hidden/pagehide cleanup; WebGL belongs to future renderer integration |
| P1 | Core | [x] Renderer mock budget | 1/5/10/20/50 avatar benchmark command and bounded renderer telemetry |
| P1 | Core + Claude Code | [ ] Integration acceptance | Core owns harness; Claude fixes owned modules; mirror/aspect/occlusion/cleanup checks |
| P1 | Core | [ ] Offline release package | All assets local, checksums/licenses, cold restart with internet disconnected |
| P1 | Core + Claude Code | [ ] Hardware soak and tuning | Core captures aggregate timing only; Claude tunes visuals; 30-min FPS/latency/memory evidence |
| P2 | Core | [ ] Evaluate optional MoveNet | Only if body-pose interactions justify dependency/model costs; new contract proposal first |
| P2 | Core | [ ] Evaluate GPU inference / PWA | Only after WASM performance and loopback deployment measurements |

## Parallel starting points

Claude can implement its three factories immediately against synthetic contract-v1
snapshots, without touching the shell or tracker. Core can implement camera/detection
and tracking independently. Integrate once each factory's lifecycle and synthetic
fixtures pass. No other agents are launched by this scaffold task.

## Definition of done for the product

All P0 and P1 gates satisfy PROJECT_SPEC.md on the actual kiosk. Record hardware,
browser, camera resolution, participant count, FPS/latency, offline results and known
tracking limitations. The scaffold alone does not satisfy this definition.
