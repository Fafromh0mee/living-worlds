import type { WorldConfig } from '@/src/shared/contracts';

/** Starting budgets; validate on the actual event hardware before promising capacity. */
export const KIOSK_CONFIG = {
  targetRenderFps: 30,
  targetDetectionFps: 15,
  confidenceThreshold: .6,
  maxPeople: 6,
  cameraWidth: 1280,
  cameraHeight: 720,
  renderPixelRatio: 1,
  trackCoastMs: 750,
  maxPixelRatio: 1.5,
  detector: 'yunet',
  detectorModelUrl: '/models/yunet.onnx',
  ortAssetBaseUrl: '/runtime/',
  characterUrl: '/models/momo.glb',
  videoBackgroundUrl: '/backgrounds/enchanted-forest.mp4',
  world: { id: 'living-garden', dayLengthHours: 24 } satisfies WorldConfig,
} as const;
