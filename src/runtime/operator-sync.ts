import type { OperatorSettings } from '../config/operator';
export type OperatorCommand = 'reset' | 'restart';
export type OperatorMessage =
  | { type: 'settings'; id: string; at: number; settings: OperatorSettings }
  | { type: 'command'; id: string; at: number; command: OperatorCommand }
  | { type: 'ack'; id: string; at: number; requestId: string; status: 'applied' | 'rejected'; detail?: string }
  | { type: 'heartbeat'; id: string; at: number }
  | { type: 'telemetry'; id: string; at: number; telemetry: Record<string, unknown> };
export type PreviewMessage =
  | { type: 'preview-subscribe'; id: string; at: number; fps: 0 | 5 | 10 | 15; width: number; height: number }
  | { type: 'preview-frame'; id: string; at: number; sequence: number; timestamp: number; width: number; height: number; blob: Blob }
  | { type: 'preview-unsubscribe'; id: string; at: number };

export const OPERATOR_CHANNEL = 'living-worlds.operator.v1';
export function createOperatorId(prefix: string) { return `${prefix}-${Math.random().toString(36).slice(2)}-${Date.now()}`; }
export function openOperatorSync(onMessage: (message: OperatorMessage | PreviewMessage) => void) {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(OPERATOR_CHANNEL) : null;
  const receive = (event: MessageEvent<OperatorMessage | PreviewMessage>) => { if (event.data?.type && event.data.id) onMessage(event.data); };
  channel?.addEventListener('message', receive);
  const storage = (event: StorageEvent) => { if (event.key !== OPERATOR_CHANNEL || !event.newValue) return; try { const message = JSON.parse(event.newValue) as OperatorMessage; if (message.type && message.id) onMessage(message); } catch {} };
  window.addEventListener('storage', storage);
  return { send(message: OperatorMessage | PreviewMessage) { channel?.postMessage(message); if (message.type !== 'preview-frame' && message.type !== 'preview-subscribe' && message.type !== 'preview-unsubscribe') try { localStorage.setItem(OPERATOR_CHANNEL, JSON.stringify(message)); } catch {} }, close() { channel?.removeEventListener('message', receive); channel?.close(); window.removeEventListener('storage', storage); } };
}
