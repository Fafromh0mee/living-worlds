# Tracking module — Core

`SpatialTracker` implements unchanged Tracker contract v1. It alone mirrors clipped
source boxes using the shared coordinate helper. It produces normalized face boxes,
centers and temporary IDs; smoothed box width/height provide character scale input.

Association is deterministic greedy one-to-one matching over gated center-distance,
IoU and size costs with bounded velocity prediction. Defaults: six tracks, maximum
normalized displacement .25, size-ratio gate 3, 750ms coast, 200ms stale-visible grace.
Position EMA time constant 80ms; scale EMA 160ms. All are constructor options.
No face embeddings, identity recognition, or cross-session persistence are used.

Optional Core-local `onLifecycle` callback emits spawn, lost, reacquired and despawn.
Renderer consumers continue using contract-v1 snapshots: a new ID means spawn,
coasting means lost, and removal means despawn. No shared interface changes needed.
The session advances the tracker even during inference stalls. Resolution changes
clear previous tracks. IDs never recycle across tracker instances/reset in a page.

Before the first observation, advance returns an empty snapshot with frameId -1
and configured/default dimensions. Capture time remains the last observation time;
advance does not fabricate a new observed frame. Duplicate/out-of-order frame IDs,
backward observation time and backward advance time are rejected. Readonly snapshots
are copied so prior snapshots remain stable.

Tests cover multiple/reordered faces, one-to-one assignment, lifecycle/reacquisition,
stalls/expiry, reset, smoothing, bounds, stale frames and resolution changes.
Occlusion/crossings can swap spatial IDs. Real crowd association accuracy and
smoothing comfort require event-hardware/participant validation.
