import * as THREE from "three";
import { MAX_HORSES } from "@tainakanchu/roulette-core";
import type { HorseModel } from "./horseModel";

// Each row describes a leg in the world axes, relative to the runner's root.
// A lookup texture keeps 18 × 4 joints out of the fragment uniform budget.
// Columns hold hoof, carpus/hock and their motion since the previous *draw*.
export class LimbMotion {
  private readonly points = Array.from({ length: MAX_HORSES * 8 }, () => new THREE.Vector3());
  private readonly data = new Float32Array(MAX_HORSES * 4 * 16);
  readonly texture = new THREE.DataTexture(this.data, 4, MAX_HORSES * 4, THREE.RGBAFormat, THREE.FloatType);

  pose(index: number, horse: Pick<HorseModel, "root" | "getHoofPosition">) {
    for (let foot = 0; foot < 4; foot++) {
      const row = 2 * (4 * index + foot);
      const sole = this.points[row], joint = this.points[row + 1];
      horse.getHoofPosition(foot, sole, joint);
      sole.applyQuaternion(horse.root.quaternion);
      joint.applyQuaternion(horse.root.quaternion);
    }
  }

  expose(count: number, continuous: boolean) {
    if (!count) return;
    const data = this.data;
    for (let i = 0; i < count * 8; i++) {
      const p = this.points[i];
      const offset = Math.floor(i / 2) * 16 + (i % 2) * 4;
      data[offset + 8] = continuous ? p.x - data[offset] : 0;
      data[offset + 9] = continuous ? p.y - data[offset + 1] : 0;
      data[offset + 10] = continuous ? p.z - data[offset + 2] : 0;
      p.toArray(data, offset);
    }
    this.texture.needsUpdate = true;
  }
}

export const LIMB_TRAVEL = /* glsl */ `
  uniform highp sampler2D uLimbs;

  // Project onto the articulated cannon instead of using distance to the
  // hoof alone. When the leg folds, the knee can move opposite to the toe.
  vec3 limbTravel(int runner, vec3 p) {
    int row = -1;
    float nearest = 0.043;
    float along = 0.0;
    float upper = 0.0;
    for (int foot = 0; foot < 4; ++foot) {
      int index = 4 * runner + foot;
      vec3 sole = texelFetch(uLimbs, ivec2(0, index), 0).xyz;
      vec3 joint = texelFetch(uLimbs, ivec2(1, index), 0).xyz;
      vec3 bone = joint - sole;
      float t = clamp(dot(p - sole, bone) / max(0.001, dot(bone, bone)), 0.0, 1.0);
      vec3 d = p - (sole + t * bone);
      float distanceSq = dot(d,d);
      if (distanceSq < nearest) {
        nearest = distanceSq;
        along = t;
        row = index;
        upper = p.y - joint.y;
      }
    }
    if (row < 0) return vec3(0.0);
    vec3 toeMotion = texelFetch(uLimbs, ivec2(2, row), 0).xyz;
    vec3 kneeMotion = texelFetch(uLimbs, ivec2(3, row), 0).xyz;
    float influence = (1.0 - smoothstep(0.011, 0.043, nearest))
                    * (1.0 - smoothstep(0.08, 0.21, upper));
    return mix(toeMotion, kneeMotion, along) * influence;
  }
`;
