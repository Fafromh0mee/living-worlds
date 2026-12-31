import type { CameraFrame, DetectionFrame } from '../../shared/contracts.ts';
import type { YuNetOptions } from './engine.ts';
export type VisionRequest =
  | { id: number; type: 'initialize'; options: YuNetOptions }
  | { id: number; type: 'detect'; frame: CameraFrame };
export type VisionResponse = { id: number; result?: DetectionFrame; error?: string };
