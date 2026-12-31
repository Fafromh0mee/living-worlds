# Living Worlds

A local virtual mirror for a children's event. This repository currently contains
Core-owned webcam/file capture, local YuNet worker inference, spatial tracking,
a mirrored debug view and an image/video crowd benchmark. Three.js rendering,
world logic and NPCs remain independent pending Claude modules.

Read [PROJECT_SPEC.md](PROJECT_SPEC.md), [ARCHITECTURE.md](ARCHITECTURE.md), and
[TASKS.md](TASKS.md) before implementation. Claude Code owns rendering, world and
companions; Core owns shared contracts and integration. Exact paths are in the
architecture ownership table.

## Development

Use Node >=22.18 and the pnpm version pinned in package.json (11.20.0).
The pinned dependencies cover this Core vision implementation.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Visit http://localhost:3000. Camera access starts only on “Start webcam”.
Choose local images/videos for benchmarking; these files are never uploaded.
See [VISION_BENCHMARK.md](VISION_BENCHMARK.md) for results and hardware instructions.

```sh
pnpm lint       # ESLint, independently of Next build
pnpm typecheck  # generate Next route types, then strict TypeScript
pnpm test       # Node built-in runner with TypeScript stripping; no test dependency
pnpm check      # lint + typecheck + vision/coordinate tests
pnpm vision:assets # verify model and copy local ORT assets; no network
pnpm build     # prepare assets, then static export to out/
pnpm preview   # serve out/ on 127.0.0.1:3000; PORT can override
```

`pnpm start` is an alias for the static preview, not next start. Rebuild after edits.
Preview requires out/index.html from a successful build. It supplies WASM/GLB MIME
types and no write endpoints. Keep the local host running during kiosk operation;
file:// and a remotely hosted offline PWA are not supported deployment modes.

For deployment, copy the complete out/ to the kiosk and use an approved local static
host, or copy scripts/serve-kiosk.mjs too and run it with Node from the directory
containing out/. No Next.js server is needed. Local model/runtime assets are included.
An internet-disconnected physical kiosk restart
and real camera/crowd soak remain release gates.

## Dependency policy

The shared baseline pins `three@0.188.0`, matching `@types/three@0.188.0`
(development types), and `onnxruntime-web@1.31.1` (bundled types). All
model/runtime/character assets must be local and licensed. Detection uses the local
WASM worker; rendering remains unimplemented. The advisory-only protobufjs postinstall
script is explicitly disabled in pnpm-workspace.yaml; no runtime artifacts are generated
by it. MoveNet is optional and deferred. Avoid incidental
state, physics, or testing frameworks. Root package and pnpm lockfile have one writer.

## Validation

`pnpm check` covers preprocessing/decoding, coordinates, tracking lifecycle/smoothing,
worker cancellation and scheduler cleanup. `pnpm vision:browser /absolute/media/path`
uses a separately started headless Chrome CDP session to test the exported app with
real YuNet WASM; no browser dependency is installed.

See [VISION_BENCHMARK.md](VISION_BENCHMARK.md) for the optional browser harness,
measured results, limits and manual hardware checklist. No 3D FPS claim is made.
