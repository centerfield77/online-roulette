import type { RaceField } from "./raceField";

export type RunningLine = Pick<RaceField, "distanceAt" | "lateralAt" | "runningDistance">;

const STEP = 1 / 30;
/** Half the length and half the width of a runner's footprint, in metres. */
const HALF_LENGTH = 1.19;
const HALF_WIDTH = 0.48;
const STEER_SPEED = 2;
const RELAXATION_PASSES = 3;

/**
 * Settle the field onto an inside line and keep the runners' footprints from
 * overlapping, before the start. Only the lateral position changes: the
 * distance each runner has covered (and therefore the finishing order and
 * times decided by the draw) is passed through from `plan` untouched.
 */
export function resolveRaceLanes(plan: RunningLine, meters: number, duration: number,
  gates: number[], halfWidth: number): RunningLine {
  const count = gates.length;
  const limit = Math.max(1, Math.ceil((Math.max(0, duration) * 2 + 30) / STEP));
  const rail = Math.max(0, halfWidth - 0.1 - HALF_WIDTH);
  const clampLane = (z: number) => Math.max(-rail, Math.min(rail, z));
  const lanes: number[][] = gates.map(z => [clampLane(z)]);
  const z = Float64Array.from(lanes, curve => curve[0]);
  const x = new Float64Array(count);
  let end = 0;
  for (let frame = 1; frame <= limit; frame++) {
    end = frame * STEP;
    let finished = 0;
    for (let i = 0; i < count; i++) {
      const covered = plan.distanceAt(i, end);
      if (covered >= meters) finished++;
      x[i] = plan.runningDistance(i, covered);
      // As the pack settles, runners aim for an inside line.
      const converge = Math.min(1, Math.max(0, covered) / 80) * 0.38;
      const target = plan.lateralAt(i, end) * (1 - converge) + (halfWidth - 1.5) * converge;
      const steer = Math.max(-STEER_SPEED * STEP, Math.min(STEER_SPEED * STEP, target - z[i]));
      z[i] = clampLane(z[i] + steer);
    }
    // Push overlapping footprints apart sideways. Neither runner gains or loses ground.
    for (let pass = 0; pass < RELAXATION_PASSES; pass++) {
      for (let a = 0; a < count; a++) {
        for (let b = a + 1; b < count; b++) {
          if (Math.abs(x[a] - x[b]) >= HALF_LENGTH * 2) continue;
          const dz = z[b] - z[a];
          const overlap = HALF_WIDTH * 2 - Math.abs(dz);
          if (overlap <= 0) continue;
          const side = dz !== 0 ? Math.sign(dz) : (a < b ? 1 : -1);
          z[a] = clampLane(z[a] - side * overlap / 2);
          z[b] = clampLane(z[b] + side * overlap / 2);
        }
      }
    }
    for (let i = 0; i < count; i++) {
      const value = z[i];
      lanes[i].push(Number.isFinite(value) ? value : gates[i]);
    }
    if (finished === count) break;
  }
  function sample(curve: number[], seconds: number) {
    const index = Math.max(0, Math.min(curve.length - 1, seconds / STEP));
    const frame = Math.floor(index);
    return curve[frame] + (curve[Math.min(frame + 1, curve.length - 1)] - curve[frame]) * (index - frame);
  }
  return {
    distanceAt: (i, seconds) => plan.distanceAt(i, seconds),
    lateralAt(i, seconds) {
      const lane = sample(lanes[i], seconds);
      const recovery = Math.max(0, Math.min(1, (seconds - end) / 6));
      return lane + recovery * (plan.lateralAt(i, seconds) - lane);
    },
    runningDistance: (i, distance) => plan.runningDistance(i, distance),
  };
}
