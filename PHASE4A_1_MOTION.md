# Phase 4A.1 — Character Motion Polish

## Cause confirmed

The previous controller used `velocity.length() > .025` for locomotion and computed yaw directly from the current frame. Its velocity included vertical face-center movement, so head sway could enter the walk threshold; there was no hysteresis, confirmation interval, minimum state duration, or yaw clamp. `play()` avoided restarting an already active action, but state changes could still occur too readily.

## Changes

- Horizontal ground-plane velocity only; vertical face movement is ignored for locomotion.
- Smoothed velocity with a movement dead zone (`.05` world-units/s).
- Hysteresis: idle→walk at `.18`, walk→idle at `.08`.
- 120 ms transition confirmation and 240 ms minimum state duration.
- 300 ms crossfade; same active action is never restarted each update.
- Walk playback speed smoothly bounded to `0.65x–1.4x`; mixer delta remains clamped to `[0,.1]`.
- Facing remains viewer-forward while idle, clamps to ±0.524 rad (~30°), and damps with delta time.
- Debug render telemetry now includes state, raw/smoothed velocity, active clip, playback speed, and transition count per avatar.
- `/benchmark` exposes all 14 Momo clips for preview, plus idle/walk modes.
- Renderer clears its drawing buffer during disposal so prerecorded-video completion cannot leave stale avatars painted on the canvas.

## Tests

Deterministic tests cover stationary jitter, slow-motion confirmation, hysteresis during reversal, and eventual stop. Existing tracking loss/reacquisition tests remain unchanged and renderer despawn cleanup remains active. The benchmark's repeated per-count create/render/dispose sequence exercises resource disposal.

`pnpm check`: passed (33 tests). `pnpm build`: passed with static `/benchmark`.

The existing measured performance baseline remains the reference: approximately 29.97 render FPS, 15.05 detection FPS, and 0.6 ms CPU render p95. No tracking, YuNet cadence, pose estimation, or dependencies were changed.
