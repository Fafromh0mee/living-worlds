# Architecture and collaboration contract

Contract v1 lives in `src/shared/contracts.ts`; it is the source of truth for types.
Core Engineer owns contracts and integration. Claude Code owns rendering, world,
and companion implementation and can build them against synthetic snapshots now.

## Directory structure and ownership

```text
app/                         Core — routes, layout, global styles
src/
  shared/                    Core — dependency-free contracts, coordinates
  config/                    Core — kiosk defaults and local asset URLs
  runtime/                   Core — lifecycle, scheduling, module composition
  ui/                        Core — operator controls, canvas mount, status
  modules/
    camera/                  Core — browser camera, ephemeral ImageBitmap frames
    detection/               Core — YuNet/ONNX adapter and inference worker
    tracking/                Core — association, smoothing, expiry, normalization
    rendering/               Claude — Three.js scene, GLBs, animation, disposal
    world/                   Claude — one garden, lighting and day/night clock
    companions/              Claude — adaptive NPC state machine
public/
  models/                    Core — approved YuNet weights, model provenance
  runtime/                   Core — version-matched local ORT WASM/JS assets
  characters/                Claude — approved GLBs and animation mappings
  worlds/                    Claude — local garden textures/environment assets
tests/                       Core root tests; each owner adds tests inside own module
scripts/                     Core — local hosting and future packaging checks
PROJECT_SPEC.md               Core — behavior and acceptance
ARCHITECTURE.md               Core — contracts and integration rules
TASKS.md                      Core — priorities, ownership, handoff
```

Claude-owned reserved folders have READMEs, not fake implementations. Core vision
modules are implemented; src/runtime/vision-session.ts composes their debug pipeline.
App imports use
`@/src/...`; shared native Node tests use explicit `.ts` imports.

## Data flow

```mermaid
flowchart LR
  C[Camera: transient ImageBitmap] --> D[YuNet: source pixel detections]
  D --> T[Tracker: mirror once, temporary IDs]
  T --> S[Latest immutable tracking snapshot]
  S --> N[Companion behavior]
  W[World clock: local wall time] --> N
  S --> R[Three.js renderer]
  N --> R
  W --> R
```

Core vision runtime owns one requestAnimationFrame loop and an asynchronous,
bounded detection cadence. One detection in flight, no frame queue; skip captures
while busy. Inference preferably runs in a worker so rendering stays responsive.
Core closes each ImageBitmap in a finally path; worker transfer transfers close
responsibility as well. Workers receive frameId and capture time from the main
thread instead of assigning their own performance.now() timestamp origin.

Runtime drops out-of-order results before tracking, and calls tracker.advance(now)
even with no fresh detections so stalled inference cannot keep visitors forever.
Tracker IDs increment for the page session, never recycle on reset, and have no
cross-reload meaning. A 750 ms coast retains a spatial track briefly; expiry removes
it. Association can swap IDs during crossings; these IDs are not biometric identity.

Runtime renders at most every 1000/30 ms from requestAnimationFrame, retaining
fractional timing remainder. It reads the latest snapshot without React state updates
per frame, advances companions, and calls renderer.render. Clamp deltaSeconds to
.1 after stalls. World reads Date.now() local wall time independently of animation
delta. Visibility pause/resume and stop/restart belong to Core.

## Coordinates and timing

- Detector outputs unmirrored original-camera pixels, not model tensor coordinates.
- Tracker alone calls `toMirroredBox`: x=1-(x+width)/sourceWidth after clipping;
  y stays down. Center is the resulting box center. Zero-area boxes are discarded.
- Normalized values use the full source camera rectangle. Renderer fits that rectangle
  inside the canvas, preserves aspect, and maps into world space using its camera.
  If projecting to NDC: x=2u-1, y=1-2v. This is not an additional mirror.
- Renderer never sees pixels, ONNX tensors, camera APIs, or raw detection boxes.
- Capture and observation timestamps are main-thread performance.now() milliseconds;
  animation deltas are seconds; world clock inputs are epoch milliseconds.
- Confidence is [0,1]. Frame IDs increase monotonically within the page session.
  Snapshots are immutable and structured-clone-compatible plain objects/arrays.

## Claude Code entry points (to implement)

```ts
// src/modules/rendering/index.ts
export const createRenderer: RendererFactory = async (options) => { /* ... */ };
// src/modules/world/index.ts
export const createWorld: WorldFactory = (config) => { /* ... */ };
// src/modules/companions/index.ts
export const createCompanions: CompanionFactory = () => { /* ... */ };
```

Import the three factory types from `@/src/shared/contracts`. Internal exports may
vary; these public names/signatures remain stable. Renderer initialization loads
local assets asynchronously, honors AbortSignal, and cleans partial initialization
on rejection. It owns the Three.js renderer/scene/camera, resize and GLB lifecycle,
not the DOM canvas or the animation loop. It does not remove the canvas on dispose.
Core creates world, companions and renderer and passes SceneSnapshot each frame.
Core handles ResizeObserver and supplies CSS-pixel dimensions and capped pixelRatio.

Character rig specifics belong in `rendering/`: document required bones/clip aliases,
model scale/forward axis, fallback idle, and licensing in the asset manifest. Use
SkeletonUtils.clone for independently animated skinned instances. World emits
numeric dayPhase; renderer translates it into lights/sky. Companions emit behavior
and normalized positions; renderer translates these into animations/transforms.

## Conflict prevention

- Claude edits only `src/modules/{rendering,world,companions}/`, their colocated
  tests, and `public/{characters,worlds}/`. Core does not implement those modules.
- Core owns app, shared, config, runtime, UI, root docs, scripts, tests, package.json,
  pnpm-lock.yaml and Next.js config. Single lockfile writer: Core.
- Baseline dependencies are pinned: three 0.188.0, @types/three 0.188.0 (dev),
  onnxruntime-web 1.31.1 (bundled types). Claude records additional dependency needs
  in its module README; Core remains the sole installer. Do not add R3F, physics,
  MoveNet, or other libraries as incidental scope. Transitive packages required by
  @types/three are type-package dependencies, not adopted product subsystems.
- Propose contract changes to Core before consuming new fields. Core lands backward
  compatible additions first. Breaking changes require a versioned coordinated handoff.
- Handoff includes synthetic visible/coasting/empty frames, initialization/abort,
  resize and repeated dispose checks, asset manifest, and no external fetches.
- No renderer placeholder index.ts is provided: Claude can create it without
  replacing Core-owned stubs. Core connects these entry points in a later task.

## Offline packaging and dependencies

Next.js uses `output: export`; cacheComponents and partialPrefetching are disabled
as required by the installed static-export guide. Build produces `out/`. System
fonts avoid font downloads. The local static host has no application API, writes,
or image storage. No route handlers, Server Actions, SSR-at-request-time, or CDN assets.

The implemented vision:assets command verifies the pinned model and copies matching
WASM/helper files under public/runtime; the worker configures explicit same-origin
ort.env.wasm.wasmPaths and one WASM thread. YuNet 2023mar uses fixed 640x640 input,
raw BGR float32 NCHW, and named stride heads. Codec tests and browser fixture inference
verify preprocessing, decoding and local asset loading. See VISION_BENCHMARK.md. Do not
assume a generic ONNX output schema. Record checksum, source and license of every
model/GLB/texture and ship them in the export. Missing assets fail visibly; do not
silently download replacements. ORT/WebGL compatibility and performance remain
hardware release gates, not claims established by the synthetic fixture benchmark.

## Core vision handoff

Shared contracts and all Claude-owned modules remain unchanged. SpatialTracker's
optional Core-local lifecycle callback exposes spawn/lost/reacquired/despawn; Claude
continues to consume snapshots with new IDs, visible/coasting states and removals.
Normalized smoothed face width/height convey scale without adding shared fields.

The operator debug canvas is a 2D diagnostic only. It mirrors completed source
pixels and overlays raw detections plus smoothed tracks in a contained camera
rectangle. It does not instantiate or replace Claude's Three.js renderer.
Hidden/pagehide stops vision and clears transient buffers; restart is explicit.
Benchmark output contains aggregate timing/count data and per-run configuration,
never media, filenames, coordinates or IDs. Full world/companion integration remains
pending. The export directory is excluded from TypeScript source discovery because
bundlers may copy raw worker URL assets alongside executable worker chunks.
