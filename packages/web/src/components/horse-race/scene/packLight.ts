import { MathUtils, Vector3, Vector4, type Object3D } from "three";

// Sample the visible hemisphere at the quarters, shoulder, poll and muzzle.
// Store the direction and solid angle separately for each side: the two
// flanks of a boxed-in runner must not cancel out on the home straight.
// There is no per-pixel loop over the field and no history across cuts.
const stations = [[-0.67, 1.41, 0.36], [0.52, 1.45, 0.36], [0.11, -0.06, 0.18], [0.57, 0, 0.12]];

export class PackLight {
  readonly lobes = Array.from({ length: stations.length * 2 }, () => new Vector4(0, 0, 0, 0));
  private readonly centres = stations.map(() => new Vector3());
  private readonly delta = new Vector3();
  private readonly axis = new Vector3();
  private readonly across = new Vector3();

  place(body: Object3D, head: Object3D) {
    this.across.set(0, 0, 1).transformDirection(body.matrixWorld);
    for (const lobe of this.lobes) lobe.set(0, 0, 0, 0);
    for (let i = 0; i < stations.length; i++) {
      const [x, y] = stations[i];
      this.centres[i].set(x, y, 0).applyMatrix4((i < 2 ? body : head).matrixWorld);
    }
  }

  // A longer, wider capsule covers the barrel and a tapered one the neck.
  // Smooth attenuation through the last metre keeps passes free of pops.
  block(other: PackLight) {
    if (this === other || this.centres[1].distanceToSquared(other.centres[1]) > 36) return;
    const { delta, axis } = this;
    for (let j = 0; j < 3; j++) {
      const start = other.centres[j];
      axis.subVectors(other.centres[j + 1], start);
      const invLengthSq = 1 / Math.max(0.0001, axis.lengthSq());
      for (let i = 0; i < stations.length; i++) {
        delta.subVectors(start, this.centres[i]);
        const t = MathUtils.clamp(-delta.dot(axis) * invLengthSq, 0, 1);
        delta.addScaledVector(axis, t);
        const d = delta.length();
        if (d >= 3.4 || d < 0.001) continue;
        const r = j === 0 ? 0.48 : j === 1 ? 0.26 - 0.056 * t : 0.154;
        const gap = Math.max(d - stations[i][2], r);
        const weight = (1 - MathUtils.smoothstep(d, 2.3, 3.4)) * r * r / (gap * gap + 0.24 * r * r);
        const side = MathUtils.smoothstep(delta.dot(this.across), -0.35, 0.35);
        delta.multiplyScalar(1 / d);
        if (side < 1) this.add(i, weight * (1 - side));
        if (side > 0) this.add(i + stations.length, weight * side);
      }
    }
  }

  private add(index: number, weight: number) {
    const lobe = this.lobes[index];
    lobe.x += this.delta.x * weight;
    lobe.y += this.delta.y * weight;
    lobe.z += this.delta.z * weight;
    lobe.w += weight;
  }
}

export const PACK_LIGHT_VERTEX = /* glsl */ `
  uniform vec4 uPack[8];
  varying float vPackSky;
  float packSide(vec3 p, vec3 n, int side) {
    #ifdef COAT_SKIN
      vec4 blockedSky = mix(uPack[side], uPack[side+1], smoothstep(-0.71, 0.54, p.x));
      blockedSky = mix(blockedSky, uPack[side+2], smoothstep(0.58, 1.36, p.x));
      blockedSky *= smoothstep(0.34, 1.09, p.y);
    #else
      vec4 blockedSky = mix(uPack[side+2], uPack[side+3], smoothstep(0.09, 0.61, p.x));
    #endif
    return max(0.0, dot(n, blockedSky.xyz) + 0.21 * blockedSky.w);
  }
  float packSky(vec3 p, vec3 n) {
    float obscured = packSide(p, n, 0) + packSide(p, n, 4);
    return 1.0 / (1.0 + 0.96 * obscured);
  }
`;
