# Local ONNX runtime assets — Core

Run `pnpm vision:assets` after installation; dev/build run it automatically. It
copies the single-thread WASM build's ort-wasm-simd-threaded.wasm and .mjs helper
from the pinned onnxruntime-web 1.31.1 package. Despite the binary filename, setting
numThreads=1 avoids a shared-memory/cross-origin-isolation requirement.

Generated binaries/helpers are gitignored; the reproducible manifest records their
sizes and SHA-256. Build copies them into out/runtime for offline distribution.
ORT_LICENSE and ORT_ThirdPartyNotices.txt preserve upstream licensing notices.
There is no runtime CDN fallback. Do not replace these files with another ORT version.
