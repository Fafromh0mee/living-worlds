export type LocomotionState = 'idle' | 'walk';

/** Visitor avatars always face the viewer; manifest orientation stays on the character clone. */
export const VISITOR_FACING_YAW = 0;
export interface LocomotionDecision { readonly state: LocomotionState; readonly candidate: LocomotionState; readonly candidateSinceMs: number; readonly transitioned: boolean }

/** Horizontal-only hysteresis: idle→walk is harder than walk→idle. */
export function decideLocomotion(current: LocomotionState, candidate: LocomotionState, candidateSinceMs: number, stateSinceMs: number, speed: number, nowMs: number): LocomotionDecision {
  const desired: LocomotionState = (current === 'walk' ? speed >= .08 : speed >= .18) ? 'walk' : 'idle';
  const nextCandidate = desired === candidate ? candidate : desired;
  const nextCandidateSince = desired === candidate ? candidateSinceMs : nowMs;
  const transitioned = desired !== current && nowMs - nextCandidateSince >= 120 && nowMs - stateSinceMs >= 240;
  return { state: transitioned ? desired : current, candidate: nextCandidate, candidateSinceMs: nextCandidateSince, transitioned };
}
