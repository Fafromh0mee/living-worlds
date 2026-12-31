# Runtime — Core

VisionSession composes camera, detector and tracker without importing any renderer,
world or companion modules. LatestFrameScheduler launches at most one asynchronous
capture/inference operation and retains cadence remainder without queuing old ticks.
A separate 30Hz paint budget and 250ms React stats budget share one rAF loop; the
worker keeps inference off the main thread. Fresh completed source pixels and boxes
are handed to the debug surface together. All original bitmaps close in finally.

VisionMetrics excludes five warmup results by default. Counts/means use the full
measured run; p50/p95 use at most the latest 4096 numeric samples. No frame pixels,
face boxes, filenames or IDs are retained in metrics. Skipped busy ticks are scheduler
slots, not a precise count of unsampled camera/video frames. Debug FPS counts paint
callbacks, not Three.js frames or GPU presentation.

Stop aborts requests, terminates the worker/WASM session, stops the source, resets
tracks, cancels rAF and waits for the single active task. It is idempotent. UI clears
its diagnostic pixel buffers. Hidden tabs/pagehide stop processing and require an
operator restart. No background captures continue. Benchmark video end/image frame
limit uses this same shutdown path.

Unit tests cover backpressure/cadence, bounded aggregate metrics and in-flight stop.
Full SceneSnapshot/world/companion composition remains a separate Core integration
step after Claude's factories are available. See ARCHITECTURE.md.
