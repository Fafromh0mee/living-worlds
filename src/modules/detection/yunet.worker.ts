import { YuNetEngine } from './engine.ts';
import type { VisionRequest, VisionResponse } from './protocol.ts';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<VisionRequest>) => void) | null;
  postMessage(message: VisionResponse): void;
};
let engine: YuNetEngine | null = null;
let busy = false;
scope.onmessage = async ({ data }) => {
  if (busy) {
    if (data.type === 'detect') data.frame.bitmap.close();
    scope.postMessage({ id: data.id, error: 'Worker is busy; no frame queue is supported' });
    return;
  }
  busy = true;
  try {
    if (data.type === 'initialize') {
      if (engine) throw new Error('Worker already initialized');
      engine = new YuNetEngine(data.options);
      await engine.initialize(new AbortController().signal);
      scope.postMessage({ id: data.id });
    } else {
      if (!engine) throw new Error('Worker not initialized');
      const result = await engine.detect(data.frame, new AbortController().signal);
      scope.postMessage({ id: data.id, result });
    }
  } catch (error) {
    // Never include frames, tensors or detections in error messages.
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : 'YuNet worker failed' });
  } finally {
    if (data.type === 'detect') data.frame.bitmap.close();
    busy = false;
  }
};
