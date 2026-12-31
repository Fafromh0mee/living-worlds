export interface OperatorSettings {
  cameraResolution: '640x480' | '1280x720' | '1920x1080';
  deviceId: string;
  detectionFps: number;
  confidence: number;
  capacity: number;
  characterScale: number;
  npcEnabled: boolean;
  background: 'interactive' | 'video';
  dpr: number;
  graphics: 'low' | 'medium' | 'high';
  shadows: boolean;
  vegetation: boolean;
  particles: boolean;
  wind: boolean;
  manualTimeMinutes: number | null;
}

export const OPERATOR_STORAGE_KEY = 'living-worlds.operator.v1';
export const DEFAULT_OPERATOR_SETTINGS: OperatorSettings = {
  cameraResolution: '1280x720', deviceId: '', detectionFps: 15, confidence: .6, capacity: 6,
  characterScale: 1, npcEnabled: true, background: 'interactive', dpr: 1, graphics: 'medium', shadows: true, vegetation: true, particles: true, wind: true, manualTimeMinutes: null,
};

export function readOperatorSettings(): OperatorSettings {
  if (typeof window === 'undefined') return DEFAULT_OPERATOR_SETTINGS;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(OPERATOR_STORAGE_KEY) ?? '{}') as Partial<OperatorSettings>;
    return { ...DEFAULT_OPERATOR_SETTINGS, ...parsed };
  } catch { return DEFAULT_OPERATOR_SETTINGS; }
}

export function writeOperatorSettings(settings: OperatorSettings) {
  window.localStorage.setItem(OPERATOR_STORAGE_KEY, JSON.stringify(settings));
}
