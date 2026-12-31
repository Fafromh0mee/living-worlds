# Living Worlds — project specification

Status: Core vision implementation, contract v1 unchanged. Camera, local YuNet
worker inference, tracking, debug UI and local-media benchmarks are implemented.
Three.js rendering, world simulation and NPC behaviors remain pending.

## Experience

A children's event kiosk acts as a real-time virtual mirror: multiple visitors
animate rigged GLB characters in one living garden with adaptive NPC companions.
All computation runs on the kiosk. There is no application backend, image upload,
recording, analytics, persistent visitor identity, or image storage.

## Stack and scope

- Existing Next.js App Router, strict TypeScript, React, pnpm; retain installed versions.
- Three.js for rendering, GLTFLoader for rigged GLB assets, AnimationMixer for clips.
- ONNX Runtime Web with YuNet as the primary face detector. Start with local WASM,
  single thread to avoid requiring cross-origin isolation; benchmark WebGPU later.
- MoveNet is optional and deferred. Face position/size drive simple character
  translation, scale, and canned animation; face detection cannot recover body pose.
- No state library, React Three Fiber, physics engine, backend, or database required.
- Shared baseline pins Three.js 0.188.0, matching @types/three 0.188.0, and
  ONNX Runtime Web 1.31.1 (bundled types). The pinned MIT YuNet 2023mar model is
  shipped locally; runtime WASM assets are prepared from the installed package.
  No GLBs have been added.

## Behavioral requirements

1. Explicit operator start requests camera access. Permission denial, missing camera,
   unavailable models, and WebGL failure produce recoverable operator messages.
2. YuNet emits camera-pixel boxes and optional landmarks; detector reverses its own
   preprocessing before publishing. Tracking clips and mirrors once into [0,1].
3. Temporary IDs associate spatial tracks across frames without recognizing people.
   Start with six concurrent tracks and a 750 ms occlusion window. These are tuning
   defaults, not validated capacity guarantees. Expired visitors get new IDs.
4. Preserve the full camera aspect ratio with contain/letterboxing. Character anchors
   use the same content rectangle. No CSS mirror on the rendered world.
5. Each active visitor drives a rigged character; transitions fade in/out. A missing
   optional animation has a documented idle fallback rather than breaking the scene.
6. One garden's lighting/sky follows local wall time: midnight=0, noon=.5 in a
   24-hour cycle. Operator demo mode may shorten the cycle. No scene switching.
7. Companions react to proximity, motion, and dwell time using temporary track state;
   idle with nobody present, approach/follow/wave with cooldowns, release expired
   targets, and rest when appropriate. No personal profiling or emotion inference.
8. Target 30 rendered FPS on event hardware, independently of inference (initial
   target 15 Hz). Skip stale work; never accumulate video frames. Cap DPR at 1.5.
9. Kiosk runs from a local static host with internet disconnected, including cold
   browser restart and reload. Package every asset locally; runtime must not use CDNs.
10. On stop, unmount, or pagehide: stop camera tracks, abort work, close bitmaps,
    release ONNX sessions/GPU resources, and clear all visitor state. Pause when hidden.

## Privacy and operations

Only transient pixels/tensors in memory; never log frames, landmarks, or track
snapshots. Store neither images nor visitor data in localStorage, IndexedDB, caches,
or files. Cache/package only application assets. IDs never encode names or faces.
The event operator handles signage/consent and camera placement before use.

Offline means no upstream internet, not file://. A loopback static host serves the
export at http://localhost and supplies a camera-capable secure context. Do not
expose the preview server to the LAN. A hosted PWA/service worker is outside this pass.

## Acceptance gates (future implementation)

- Six-person provisional target: enter/leave, cross paths, brief occlusion, long
  absence, no visitor: bounded tracks and no permanent IDs; document association limits.
- Left-edge camera movement appears at the right edge of the rendered stage across
  resize/aspect changes. No double mirror, stretching, or offscreen normalized boxes.
- Rig/animations and companion target lifecycle validated with synthetic tracking data.
- Run 30-minute six-person event-hardware soak: median rendered FPS >=30 and p95
  frame interval <=40 ms after warmup; report dropped frames and detection latency.
  Reduce resolution/DPR/effects/inference load before claiming the target is met.
- Cold start/reload without internet; all required assets return locally and no
  external runtime requests. Permission failure/stop/restart does not leak resources.
- Full day-cycle tested with an injected clock; stop/resume does not drift the sun.

## This delivery

A static-exportable Core vision debug/benchmark app with unchanged shared ports,
local YuNet assets, bounded worker scheduling, smoothed spatial tracking and lifecycle
events. VISION_BENCHMARK.md records automated results and remaining hardware gates.
It is not yet the integrated 3D mirror or an event-hardware-validated product.
