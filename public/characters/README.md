# Local character assets

Production GLBs are intentionally not included. Add approved files here and register them in `src/modules/rendering/character-manifest.ts`.

Requirements: GLB v2, embedded buffers (no network dependencies), at least one skin, a stable armature/root, named `Idle` and `Walk` clips (or explicit manifest mappings), and license/attribution metadata. Run `pnpm validate:characters --strict` before kiosk packaging.
