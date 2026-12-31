# Camera module — Core

`WebcamSource` implements the unchanged CameraSource contract. Configure ideal
width/height/frameRate and optional deviceId in its constructor; start returns the
actual decoded dimensions. The debug UI offers 640×480, 1280×720 and 1920×1080.
The browser may negotiate a different resolution. Audio is never requested.

`FileVideoSource` plays selected local files muted once at real-time speed using a
revoked-on-stop blob URL. `ImageFrameSource` repeats a selected image for benchmarks.
Neither uploads or writes media. Video capture skips unchanged media times and has
one bitmap creation in flight. The consumer closes returned bitmaps; late frames
are closed internally after cancellation. Frame IDs increase across source instances.

Stop/abort releases streams, video source references, and image bitmaps. A late
getUserMedia resolution after stop also stops all returned tracks. A browser camera
permission prompt itself cannot be dismissed programmatically; stop invalidates
that request so a later grant cannot restart the cancelled session.

Tests: camera.test.ts covers late permission, bounded capture, duplicate media time,
late bitmap cleanup, and stream release. Physical camera behavior remains a hardware gate.
