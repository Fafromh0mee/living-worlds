# Phase 5A — Production Presentation Mode and Operator Controls

## Routes

- `/experience` is the public 16:9 presentation surface. It renders the Three.js stage, visitor avatars, adaptive Bloom NPCs and either the interactive forest or `/backgrounds/enchanted-forest.mp4`. Camera/debug canvases and benchmark diagnostics are hidden. A low-opacity attract invitation appears while idle and disappears once visitors are present.
- `/operator` is the private local control surface. It configures camera resolution/device, YuNet cadence/confidence/capacity, character scale, NPCs, background, graphics preset and DPR. Settings persist under `living-worlds.operator.v1` in local storage. Launching experience uses the saved settings.
- `/` and `/benchmark` remain available for diagnostics and WebGL measurement.

## Runtime and failure handling

The experience owns one `VisionSession` and one `IndependentRenderLoop`; operator controls do not start a second pipeline. Local image/video files can be selected directly on `/experience` for prerecorded testing. Camera stream termination is surfaced as a restartable session error, missing video falls back to the interactive background, and WebGL context loss stops the session with a restart prompt. Renderer and detector disposal follows the existing lifecycle.

The current implementation keeps visitor front-facing behavior, smoothed locomotion, mixed character assignment, NPC policy, YuNet cadence and offline asset loading unchanged. Stage sizing remains responsive with the existing orthographic renderer and 16:9 CSS presentation frame.

## Verification and limitations

`pnpm check` passes 37 tests and `pnpm build` statically generates `/`, `/benchmark`, `/experience`, and `/operator`. Browser smoke and hardware telemetry require a headed browser session; no browser/CDP endpoint was available during this pass, so no hardware FPS or memory claims are made here. Camera labels may remain generic until permission is granted, as required by browser privacy behavior.
