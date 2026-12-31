# Phase 5A.2 — Live Operator Program Monitor

The operator preview uses the existing `living-worlds.operator.v1` BroadcastChannel. `/experience` remains the only owner of camera capture, YuNet, Three.js, mixers and simulation. The renderer invokes a post-render callback; when an operator subscribes, the experience composites the local background video (or a procedural-color fallback) and the already-rendered WebGL canvas into a 640×360 canvas and asynchronously encodes one JPEG/WebP Blob at a time.

Preview frames are never written to LocalStorage. Each frame carries a sequence number, timestamp and dimensions. A new frame is dropped while encoding is in flight, and capture stops when the last operator unsubscribes or closes. `/operator` revokes the previous Blob URL before displaying the next frame and reports live/stale status and frame age. Controls support off/5/10/15 FPS.

Live settings and telemetry continue to use the same channel; non-camera changes update the existing renderer without recreating skeletons or mixers. The preview does not enable `preserveDrawingBuffer`; it captures immediately after the renderer’s draw call.

`pnpm check` passes 37 tests and `pnpm build` generates all routes. Two-window visual verification and preview-on/off performance measurements require a headed browser/CDP session, which was unavailable in this environment, so those measurements are explicitly pending.
