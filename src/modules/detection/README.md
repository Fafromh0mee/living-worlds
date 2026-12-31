# Detection module — Core

`WorkerFaceDetector` implements the unchanged FaceDetector contract. It creates a
bundled module worker; YuNetEngine loads the checksum-pinned local model and local
ORT WASM files. Initialization fails on missing assets, checksum/schema mismatch or
worker errors. Abort/dispose terminates the worker, rejecting pending operations and
reclaiming its session/WASM heap. No automatic remote fallback exists.

Supported model: unmodified OpenCV Zoo YuNet 2023mar, float32 [1,3,640,640].
Preprocessing uses fit-to-640 resize, black padding on right/bottom, RGBA->BGR NCHW,
raw 0..255 values. Each rounded resized axis is inverted separately on output.
The twelve named heads are validated as [1,anchors,channels] at strides 8/16/32.
Class/object probabilities are clamped and combined with sqrt(cls*obj), not sigmoid.
Centers use grid offsets, sizes use exp regression, landmarks retain anatomical
labels, and NMS uses integer-truncated model-space boxes to match OpenCV's approach.
NMS defaults: threshold .3, pre-NMS topK 5000, output cap 100; confidence .8.

`inferenceMs` measures worker preprocessing + session.run + decoding; it excludes
worker startup/model loading and transport/capture. Debug UI labels it processing
latency. Capture-to-result latency includes capture and worker transport as well.

At most one request is supported. The proxy clones the borrowed caller bitmap
before transferring it; the worker closes that clone. The caller closes its own
bitmap after resolution/failure. Init timeout 30s, inference timeout 15s. This extra
clone preserves contract v1 ownership and contributes to capture-to-result cost.

Pure codec tests validate channel order, all strides, landmark labels, probability
scoring, NMS, padding and malformed schemas. Worker-port tests cover cancellation,
concurrency and error propagation. Real model/worker/WASM smoke tests run against the
static export; see VISION_BENCHMARK.md. No alternate YuNet exports are accepted.

Reference decoder: https://github.com/opencv/opencv/blob/4.x/modules/objdetect/src/face_detect.cpp
Pinned weights/provenance/license: public/models/manifest.json and YUNET_LICENSE.txt.
