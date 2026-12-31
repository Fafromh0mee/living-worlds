/** Single slot, no queue. Tick only launches new work when idle and cadence allows. */
export class LatestFrameScheduler {
  private busy = false;
  private stopped = false;
  private lastStart = -Infinity;
  private running: Promise<void> = Promise.resolve();
  private readonly intervalMs: number;
  skippedBusyTicks = 0;
  constructor(targetFps: number) {
    if (!Number.isFinite(targetFps) || targetFps <= 0) throw new RangeError('Invalid inference cadence');
    this.intervalMs = 1000 / targetFps;
  }
  tick(nowMs: number, work: () => Promise<void>): boolean {
    if (this.stopped || nowMs - this.lastStart < this.intervalMs) return false;
    if (this.busy) { this.skippedBusyTicks++; return false; }
    this.busy = true;
    // Retain fractional cadence remainder so rAF jitter does not accumulate drift.
    this.lastStart = Number.isFinite(this.lastStart)
      ? nowMs - ((nowMs - this.lastStart) % this.intervalMs) : nowMs;
    this.running = Promise.resolve().then(work).finally(() => { this.busy = false; });
    // Keep rejection observed until drain() propagates it to the owner.
    void this.running.catch(() => {});
    return true;
  }
  stop() { this.stopped = true; }
  async drain() { await this.running; }
  get inFlight() { return this.busy; }
}
