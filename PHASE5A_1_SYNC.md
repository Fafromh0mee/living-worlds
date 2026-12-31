# Phase 5A.1 — Real-time Operator Synchronization

`/operator` and `/experience` now communicate with the typed `living-worlds.operator.v1` protocol. BroadcastChannel is preferred, with a LocalStorage `storage` event fallback for browsers where BroadcastChannel is unavailable. Settings remain persisted in local storage.

Messages include settings snapshots, reset/restart commands, acknowledgements/heartbeat primitives and throttled telemetry. The experience opens one channel for its mounted lifetime and continues to own exactly one VisionSession and one render loop. Operator settings apply to the existing renderer (scale, DPR, shadows, background, environment quality/toggles and manual time) without recreating skeletons or mixers. Camera source selection remains an explicit restart boundary.

The operator receives a 2 Hz telemetry stream containing camera status, active visitors, inference FPS/p95, render FPS and memory when exposed by the browser. Repeated messages are harmless; renderer disposal closes the channel and the existing page lifecycle stops camera and WebGL resources.

Validation: `pnpm check` passes 37 tests and `pnpm build` statically generates all five routes. Cross-window browser verification requires two headed pages; this environment did not expose a browser/CDP endpoint, so that manual result remains pending.
