# Core vision validation and hardware benchmark

Core-only delivery. Shared contract v1 and Claude-owned rendering/world/companion
modules are unchanged. This is a 2D diagnostic, not the integrated Three.js product.

## Actual results

Validated on Apple M3 Pro, arm64 macOS, headless Chrome 159.0.8154.113, ONNX Runtime
Web 1.31.1 WASM with one thread, production static export on localhost. Tests ran
on 2026-12-31. No physical webcam or event kiosk was used for these measurements.

| Fixture | Source size | Measured frames after 5 warmup | Detected faces every frame | Detection FPS | Debug FPS | Mean processing ms | p95 processing ms | p95 capture-to-result ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Single portrait, still image | 512×512 | 30 | 1 | 15.3 | 30.0 | 27.8 | 29.5 | 30.0 |
| Six identical portrait tiles, still image | 960×640 | 30 | 6 | 15.3 | 30.0 | 27.2 | 28.6 | 29.4 |
| Same tiles, 5-second H.264 video at 15 FPS | 960×640 | 70 | 6 | 15.1 | 30.5 | 29.5 | 31.3 | 32.0 |

All completed with 100% expected-count agreement. In each six-tile trial, six tracks
spawned and despawned with zero lost/reacquired events. Default threshold .8,
NMS .3, capacity 6, target detection 15Hz, fixed model input 640×640. Finite-window
FPS may slightly exceed the configured rate because the window starts at the first
measured capture and ends on the last result. These are observed values, not promises.

The fixture derives from the public-domain NASA astronaut image distributed by
[scikit-image](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.astronaut).
The single-portrait run detected one face throughout 30 measured frames. Test media
were temporary files outside the repository, not shipped assets.
Repeated identical tiles are a reproducible pipeline smoke test, not a varied real
crowd or an accuracy dataset. Static video does not validate real-world ID stability.

Automated verification:

- `pnpm check`: ESLint, strict TypeScript, 24 native Node tests passing.
- `pnpm build`: production static export succeeds with local model/WASM assets.
- Real browser worker + model inference: still image batch and prerecorded video;
  zero external runtime HTTP requests and zero browser runtime exceptions.
- Browser lifecycle: synthetic permission denial/retry, actual 1280×720 decoded
  synthetic camera stream, processing, all stream tracks stopped, missing-model 404
  displayed and controls recovered. No physical camera was opened by this test.
- Unit tests: BGR/NCHW conversion, named output schemas, all three strides, scoring,
  landmark labels, NMS, padding inversion, multiple/reordered faces, association
  bounds, position/scale smoothing, lifecycle, stale frames, stalled inference,
  worker cancellation/errors, backpressure, bounded metrics, and in-flight cleanup.

No OpenCV-native numerical parity run, multi-hour memory soak, event-hardware run,
varied-crowd precision/recall, browser portability sweep or 3D frame-rate test was
performed. Those results must not be inferred from this table.

## Run locally

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm preview
```

Open http://localhost:3000. Build/dev automatically run `pnpm vision:assets`, which
verifies the shipped model and copies version-matched WASM/helper files from the
installed package. It uses no network. Deploy the entire out/ directory with the
local static host, including out/models and out/runtime. No application backend,
CDN, service worker, image store or ONNX native dependency is required.

For development use `pnpm dev`; use the production export for performance claims.
System fonts and the pinned model/runtime are local. Camera access requires localhost
or HTTPS; file:// is unsupported.

## Manual hardware procedure

1. Use the actual event kiosk/display/camera. Record CPU/GPU, OS, browser version,
   power mode, viewport, chosen and actual camera resolution, confidence threshold,
   capacity, target detection Hz and lighting. Keep other workloads representative.
2. Start at 640×480 capture, 15Hz inference and six tracks. Click Start webcam and
   grant access. Actual negotiated resolution appears in status. Model input remains
   640×640 independent of capture size. Test 1280×720 and 1920×1080 afterward if useful.
3. Check mirror direction at left/right edges and resizing/letterboxing. Blue dashed
   boxes are raw detections; green boxes are smoothed tracks, amber are coasting.
   Width/height smoothing supplies scale. Confirm stable motion without distracting lag.
4. Test 0/1/2/4/6 visitors: enter, leave, cross, turn faces, cover faces briefly, leave
   longer than 750ms, and return. Coasting retains a spatial ID briefly; expired tracks
   despawn. A returning visitor receives a new ID. Crossings/long occlusions may swap IDs.
5. Run the six-visitor camera case for at least 30 minutes. Watch debug FPS, effective
   inference FPS, worker processing mean/p95 and capture-to-result p95. After Stop,
   use Export aggregate metrics. Record observed counts, lifecycle behavior and memory
   separately; no image/ID/coordinate logs are exported. Check memory reaches a stable
   range across repeated start/stop and source changes using browser tools.
6. Stop/restart, deny permission, unplug the camera, hide/restore the tab, reload and
   close/reopen the browser. Hidden/pagehide stops vision; an operator starts it again.
   Camera-indicator extinguishing and flat resource usage are hardware acceptance checks.
7. Disconnect upstream internet while keeping the loopback host running. Cold reload
   and restart the browser; repeat camera and local-file inference. Verify all assets
   load locally in DevTools. Automated no-external-request checks do not replace this
   physical offline test.

The current debug FPS measures canvas paint callbacks. The product's 30 rendered
FPS and p95 frame interval <=40ms gate must be measured with Claude's actual scene
and characters integrated, under the same crowd load. This delivery cannot certify it.

## Images and prerecorded video benchmark

Choose one or more local files in the UI, then Benchmark selected. Only browser-
decodable image/video formats are supported. No files are uploaded or copied into
the repository; decoded pixels live only in transient memory and clear on stop.
Video is muted and no audio analysis is performed.

Images repeat for 5 warmup + 30 measured frames each. They measure steady-state
processing at the selected detection cadence, not unlimited inference throughput.
Videos play once in real time; the same latest-frame scheduler samples current video
frames and skips work while inference is busy. This measures interactive load; it is
not exhaustive frame-by-frame offline evaluation. Short videos may finish before
warmup completes and show zero measured frames. Use clips longer than five seconds.

An optional Expected faces value applies to every file in that selected batch. Group
files by known count, or leave it empty. Count agreement can conceal a missed face
and a false positive cancelling out; it is not precision/recall or ID-switch accuracy.
Use varied, authorized fixtures: distance/face size, skin tones, lighting, face angles,
occlusions, motion and crowd densities. Model output caps at 100 faces and track
capacity is independently configurable (default 6; UI maximum 100).

Export contains per-run actual source size, requested camera resolution, threshold,
capacity and cadence plus aggregate metrics. Names are Image/Video N rather than
filenames. Export only occurs on the operator's button click. App pixels, boxes and
track IDs are never included. Skipped busy ticks count eligible scheduler slots,
not exact dropped video/camera frames. Means/counts span the whole measured run;
p50/p95 cover at most the latest 4096 samples to keep memory bounded. Warmup is
excluded from timing/count statistics; lifecycle counters include initialization and
normal stop/reset despawns.

## Optional automated browser harness

No new browser dependency is installed. Use an existing Chrome/Chromium executable
and a dedicated temporary profile. macOS example (in a separate terminal):

```sh
VISION_CHROME_PROFILE=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --remote-debugging-port=9223 \
  --user-data-dir="$VISION_CHROME_PROFILE" --no-first-run \
  --autoplay-policy=no-user-gesture-required about:blank
```

With `pnpm preview` running:

```sh
# Per-file metrics, successful completion, no external requests/runtime exceptions:
pnpm vision:browser /absolute/path/crowd-image.png /absolute/path/crowd-video.mp4

# Optional known face count and synthetic camera/error lifecycle checks:
VISION_EXPECTED_FACES=6 VISION_LIFECYCLE=1 pnpm vision:browser \
  /absolute/path/six-faces.png /absolute/path/six-faces.mp4
```

`VISION_APP_URL` defaults to http://localhost:3000 and `VISION_CDP_URL` to
http://127.0.0.1:9223. The harness outputs aggregate JSON, closes its test tab and
leaves Chrome/preview processes to their operator. Stop the dedicated browser when
finished. It intentionally does not open the machine's physical camera.
