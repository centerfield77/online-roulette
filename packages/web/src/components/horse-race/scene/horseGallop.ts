import { MathUtils, Vector3 } from "three";
import { SOLE_DEPTH, TOE } from "./hoofSupport";

// High-speed Thoroughbreds at 17 m/s spend about 19% (fore) and 21%
// (hind) of the stride in stance. https://sicb.org/abstracts/kinematics-of-high-speed-locomotion-in-the-horse/
export function gallopStance(front: boolean, speed: number) {
  return (front ? 0.19 : 0.21) + 0.092 * (1 - MathUtils.smoothstep(speed, 5, 17));
}

// Fractions of the free swing. Horizontal excursion is in half-stance
// lengths, vertical clearance in metres. The trailing forefoot folds under
// the chest while the hind foot sweeps forward in a lower, flatter arc.
type SwingKey = [time: number, reach: number, velocity: number, height: number, rise: number, angle: number, spin: number];
const fore: SwingKey[] = [
  [0, -1, 0, 0, 0, -0.34, 0],
  [0.105, -1.34, 0, 0.145, 2.0, -1.16, -6],
  [0.31, -0.64, 4.75, 0.516, 1.24, -2.12, 0],
  [0.46, 0.12, 5.5, 0.615, 0, -1.92, 3.6],
  [0.67, 1.27, 4.6, 0.49, -0.82, -0.41, 6],
  [0.816, 1.65, 0, 0.322, -1.68, 0.14, 0],
  [1, 1, 0, 0, 0, 0, 0],
];
const hind: SwingKey[] = [
  [0, -1, 0, 0, 0, -0.34, 0],
  [0.205, -1.65, 0, 0.328, 1.49, -1.01, -1.5],
  [0.347, -1.38, 4.3, 0.454, 0, -1.02, 2.36],
  [0.51, -0.37, 7.5, 0.388, -0.67, -0.24, 4.65],
  [0.658, 0.72, 5.85, 0.285, -0.62, 0.232, 1.61],
  [0.815, 1.35, 0, 0.173, -0.91, 0.178, -1.16],
  [1, 1, 0, 0, 0, 0, 0],
];

function hermite(t: number, dt: number, a: number, b: number, va: number, vb: number) {
  return MathUtils.lerp(a, b, t * t * (3 - 2 * t)) + dt * t * (1 - t) * ((1 - t) * va - t * vb);
}

/** A horse reuses one target for all four legs. All outputs are determined
 * by the current stride, including when a replay starts in mid-suspension. */
export class GallopLeg {
  readonly target = new Vector3();
  flexion = 0;
  load = 0;
  swing = 0;

  sample(front: boolean, leading: boolean, cycle: number, speed: number, cadence: number, grade: number) {
    const stance = gallopStance(front, speed);
    const half = speed * stance / (2 * cadence);
    const effort = MathUtils.smoothstep(speed, 3, 15);
    const bias = ((leading ? 0.055 : -0.055) + (front ? 0.04 : -0.024)) * effort;
    const t = this.swing = Math.max(0, (cycle - stance) / (1 - stance));
    let x: number, lift: number, pitch: number;
    if (cycle <= stance) {
      const contact = cycle / stance;
      this.load = Math.sin(Math.PI * contact) ** 2;
      // Lock the toe to the course as the heel peels away. Include slope
      // in the rolling radius so the contact point stays fixed downhill.
      pitch = -0.34 * MathUtils.smoothstep(contact, 0.72, 1);
      x = half * (1 - 2 * contact);
      lift = 0;
    } else {
      this.load = 0;
      const keys = front ? fore : hind;
      let i = 1;
      while (i < keys.length - 1 && t > keys[i][0]) i++;
      const a = keys[i - 1], b = keys[i], dt = b[0] - a[0], u = (t - a[0]) / dt;
      // Match ground velocity at both ends, even as the duty factor changes.
      const v = -2 * (1 - stance) / stance;
      x = half * hermite(u, dt, a[1], b[1], i === 1 ? v : a[2], i === keys.length - 1 ? v : b[2]);
      lift = (0.62 + 0.38 * effort) * hermite(u, dt, a[3], b[3], a[4], b[4]);
      pitch = hermite(u, dt, a[5], b[5], a[6], b[6]);
    }
    const tilt = Math.atan(grade);
    const roll = TOE * (Math.cos(tilt) - Math.cos(tilt + pitch)) + SOLE_DEPTH * (Math.sin(tilt) - Math.sin(tilt + pitch));
    this.target.set(x + bias + roll * (1 - MathUtils.smoothstep(t, 0, 0.24)), lift, pitch);
    this.flexion = this.load * (front ? 0.77 : 0.67) * (0.6 + 0.4 * effort);
    return stance;
  }
}

// The coronet is shared by the skin of the pastern and the rigid hoof.
// Rotating the hoof back around that point lets the fetlock sink under
// load without tilting the sole, stretching the cannon or moving the toe.
export function articulateHoof(flexion: number, offset: Vector3) {
  const x = 0.041, y = -0.087;
  const c = Math.cos(flexion), s = Math.sin(flexion);
  return offset.set(x * (1 - c) - y * s, y * (1 - c) + x * s, 0);
}
