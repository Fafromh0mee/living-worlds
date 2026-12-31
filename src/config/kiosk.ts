import type { WorldConfig } from '@/src/shared/contracts';

/** Starting budgets; validate on the actual event hardware before promising capacity. */
export const KIOSK_CONFIG = {
  targetRenderFps: 30,
  targetDetectionFps: 15,
  maxPeople: 6,
  trackCoastMs: 750,
  maxPixelRatio: 1.5,
  detector: 'yunet',
  detectorModelUrl: '/models/yunet.onnx',
  ortAssetBaseUrl: '/runtime/',
  characterUrl: '/characters/companion.glb',
  world: { id: 'living-garden', dayLengthHours: 24 } satisfies WorldConfig,
} as const;
