# Phase 3 — Living Environment & Enchanted Forest

## Delivered

The renderer now owns a disposable `LivingEnvironment` subsystem. It reuses the existing orthographic camera, WebGL context, independent render loop, and mirrored avatar coordinates. Vision contracts and tracking behavior remain unchanged.

Layers are ordered as sky/background, procedural clouds, instanced grass, ground/avatar stage, particles, and a translucent foreground occlusion layer. The fallback scene is entirely procedural and has no runtime network requests.

### Day/night

Automatic time uses `Asia/Bangkok` local time. Smooth transitions are keyed to:

- night: 20:00–05:00
- morning: 05:00–08:00
- daytime: 08:00–17:00
- sunset: 17:00–20:00

Sky, fog, hemisphere light, directional light, and contact-shadow opacity interpolate across each interval. Manual minute overrides are available in `/benchmark`; the scrubber accepts 0–1439 minutes.

### Vegetation and particles

- Grass uses one shared instanced plane geometry and a vertex shader wind field.
- Up to eight avatar ground positions are supplied as bounded shader uniforms; blades bend near them and recover smoothly.
- Quality presets bound grass instances and particle counts: low 180/16, medium 400/32, high 700/60.
- Clouds are three shared-geometry procedural meshes with subtle motion. They are placeholders until local art is registered.
- Fireflies/leaves use one bounded `Points` object and appear at sunset/night.
- A foreground plane provides depth/occlusion at the stage edge.
- No physics engine, per-blade CPU updates, or per-frame React state updates are used.

## Environment manifest and asset replacement

Manifest: `src/modules/environment/manifest.ts`. All paths are local and rooted at `/public`:

| id | path | format | required dimensions |
|---|---|---|---|
| `sky-morning` | `/public/environment/sky-morning.webp` | WebP | 1920×1080 |
| `sky-day` | `/public/environment/sky-day.webp` | WebP | 1920×1080 |
| `sky-sunset` | `/public/environment/sky-sunset.webp` | WebP | 1920×1080 |
| `sky-night` | `/public/environment/sky-night.webp` | WebP | 1920×1080 |

The current files are intentionally absent; procedural gradients are the fallback. Each manifest entry contains `id`, `layer`, `kind`, `path`, `width`, `height`, `format`, and `license { name, source }`. Future GLB vegetation entries may use `kind: 'glb'`, `format: 'glb'`, and must remain embedded/offline. Add artwork, update the manifest metadata/checksum, run the local validation checks, then re-run `/benchmark`; do not add CDN URLs.

## Developer controls

Open `http://localhost:3000/benchmark` after `pnpm build && pnpm start`.

- Environment on/off (environment-only comparison is environment disabled with synthetic avatars still rendered).
- Manual Asia/Bangkok time selection and 0–1439 minute scrubber; automatic mode follows local time.
- Vegetation/particle/wind/shadow controls are available through renderer options; the benchmark UI exposes environment, quality, and shadow toggles.
- Low/medium/high environment quality.
- Synthetic avatar counts: 0, 1, 5, 6, 10, 20, 30, 50.
- Warm-up defaults to 5 s and measurement defaults to 30 s; results export to JSON/CSV.

## Phase 2.2 limiter discrepancy

The discrepancy was confirmed as a finite-window FPS calculation problem, not an rAF cadence problem. The limiter was already scheduling at 30 FPS, but reporting `N / (last-first)` over-counted the first sample interval and could report values above 30. `RenderMetrics` now reports `(N-1) / (last-first)` and the loop uses a deterministic deadline schedule. A deterministic 60 Hz test produces exactly 30 renders in one second.

Corrected smoke benchmark after the fix: rAF ≈60 FPS and render FPS ≈30 FPS for 0–50 placeholder avatars at the 30 FPS cap (final smoke: 100 ms warm-up/300 ms measurement, 1920×1080 drawing buffer). WebGL backend reported ANGLE Metal on Apple M3 Pro. Long production evidence should use the UI defaults (5 s/30 s) on the target kiosk.

## Verification and limitations

- `pnpm check`: passed (30 tests).
- `pnpm build`: passed; `/benchmark` remains static and offline.
- Browser smoke/benchmark completed successfully after environment integration.
- Production artwork is not supplied, so texture blending currently uses smooth procedural color interpolation rather than loaded sky textures. Registered GLB character selection remains supported through the existing character manifest.
- The environment is intentionally lightweight; NPC behavior, MoveNet, live generation, and external downloads remain out of scope.
