# Local detector model — Core

`yunet.onnx` is the unmodified fixed-input OpenCV Zoo YuNet 2023mar model (232589
bytes). Source commit, SHA-256, input/output format and license are recorded in
manifest.json. YUNET_LICENSE.txt contains its upstream MIT license.

Build/dev preparation and worker initialization both verify the pinned checksum.
No model is downloaded by the app. Restore this repository asset if missing rather
than substituting a different YuNet graph under the same filename.

`momo.glb` is the local production visitor character. Its registration, checksum,
clip mappings, and root-motion policy live in
`src/modules/rendering/character-manifest.ts`.
