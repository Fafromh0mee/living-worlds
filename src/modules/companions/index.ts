import type { CompanionController, CompanionState, TrackId, TrackingFrame, WorldState } from '../../shared/contracts.ts';

export interface AdaptiveCompanionOptions {
  readonly enabled?: boolean;
  readonly emptyVisitorCount?: number;
  readonly singleCompanionMaxVisitors?: number;
  readonly exitVisitorCount?: number;
  readonly transitionDelayMs?: number;
  readonly characterId?: string;
}

interface Npc {
  readonly id: string;
  position: { x: number; y: number };
  behavior: CompanionState['behavior'];
  targetTrackId: TrackId | null;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Data-only adaptive companion policy. Visitor tracks remain the source of truth and NPC IDs never overlap them. */
export class AdaptiveCompanionController implements CompanionController {
  private readonly options: Required<AdaptiveCompanionOptions>;
  private readonly npcs = new Map<string, Npc>();
  private desiredCount = 0;
  private desiredSince = 0;

  constructor(options: AdaptiveCompanionOptions = {}) {
    this.options = { enabled: true, emptyVisitorCount: 0, singleCompanionMaxVisitors: 3, exitVisitorCount: 4, transitionDelayMs: 700, characterId: 'bloom', ...options };
  }

  update(tracking: TrackingFrame, _world: WorldState, deltaSeconds: number): readonly CompanionState[] {
    const now = tracking.capturedAtMs;
    if (!this.options.enabled) { this.reset(); return []; }
    const visitors = tracking.people; // includes coasting tracks by contract, preventing NPC flicker during brief loss.
    const count = visitors.length;
    const desired = count >= this.options.exitVisitorCount ? 0 : count <= this.options.emptyVisitorCount ? 2 : 1;
    if (desired !== this.desiredCount) {
      if (this.desiredSince === 0) this.desiredSince = now;
      if (now - this.desiredSince >= this.options.transitionDelayMs) { this.desiredCount = desired; this.desiredSince = 0; }
    } else this.desiredSince = 0;
    while (this.npcs.size < this.desiredCount) {
      const index = this.npcs.size + 1;
      this.npcs.set(`npc-${this.options.characterId}-${index}`, { id: `npc-${this.options.characterId}-${index}`, position: { x: index === 1 ? .22 : .78, y: .62 }, behavior: count ? 'companion' : 'wander', targetTrackId: null });
    }
    for (const npc of [...this.npcs.values()]) {
      if (this.npcs.size > this.desiredCount) { npc.behavior = 'exit'; npc.targetTrackId = null; }
      const target = visitors.length ? visitors[0] : null;
      if (npc.behavior !== 'exit' && target) {
        npc.targetTrackId = target.id;
        const side = npc.id.endsWith('-1') ? -.14 : .14;
        const tx = clamp(target.center.x + side, .08, .92);
        const ty = clamp(target.center.y + .18, .38, .86);
        const distance = Math.hypot(tx - npc.position.x, ty - npc.position.y);
        npc.behavior = distance > .09 ? 'approach' : (count <= this.options.singleCompanionMaxVisitors ? 'companion' : 'greet');
        npc.position.x += (tx - npc.position.x) * clamp(deltaSeconds * 3, 0, 1);
        npc.position.y += (ty - npc.position.y) * clamp(deltaSeconds * 3, 0, 1);
      } else if (npc.behavior === 'exit') {
        npc.position.x += (npc.position.x < .5 ? -.6 : .6) * deltaSeconds;
        if (npc.position.x < -.2 || npc.position.x > 1.2) this.npcs.delete(npc.id);
      } else {
        npc.behavior = 'wander';
        npc.position.x += Math.sin(now * .0004 + npc.id.length) * deltaSeconds * .015;
        npc.position.x = clamp(npc.position.x, .1, .9);
      }
    }
    return [...this.npcs.values()].map((npc) => ({ id: npc.id, targetTrackId: npc.targetTrackId, behavior: npc.behavior, position: { ...npc.position }, characterId: this.options.characterId, scale: 1.3 }));
  }

  reset() { this.npcs.clear(); this.desiredCount = 0; this.desiredSince = 0; }
}
