import * as THREE from "three";
import { MAX_HORSES } from "@tainakanchu/roulette-core";
import type { HorseModel } from "./horseModel";

// Pairs in texture order. Keep this pose independent of matrixWorld updates:
// the simulation can advance more than once between rendered frames.
export class UpperBodyPose {
  readonly croup = new THREE.Vector3();
  readonly chest = new THREE.Vector3();
  readonly poll = new THREE.Vector3();
  readonly muzzle = new THREE.Vector3();
  readonly hips = new THREE.Vector3();
  readonly helmet = new THREE.Vector3();
  readonly switchMiddle = new THREE.Vector3();
  readonly switchEnd = new THREE.Vector3();
  readonly points = [this.croup, this.chest, this.poll, this.muzzle,
    this.hips, this.helmet, this.switchMiddle, this.switchEnd];
}

export type MovingHorse = Pick<HorseModel, "root" | "getHoofPosition" | "getUpperBodyPose">;
const UPPER_ROWS = MAX_HORSES * 4;

// Columns hold two points in world axes relative to the runner's root, and
// their displacements since the previous draw. No extra geometry pass.
export class LimbMotion {
  private readonly points = Array.from({ length: MAX_HORSES * 8 }, () => new THREE.Vector3());
  private readonly upper = Array.from({ length: MAX_HORSES }, () => new UpperBodyPose());
  private readonly data = new Float32Array(MAX_HORSES * 8 * 16);
  readonly texture = new THREE.DataTexture(this.data, 4, MAX_HORSES * 8, THREE.RGBAFormat, THREE.FloatType);

  pose(index: number, horse: MovingHorse) {
    for (let foot = 0; foot < 4; foot++) {
      const row = 2 * (4 * index + foot);
      const sole = this.points[row], joint = this.points[row + 1];
      horse.getHoofPosition(foot, sole, joint);
      sole.applyQuaternion(horse.root.quaternion);
      joint.applyQuaternion(horse.root.quaternion);
    }
    const pose = this.upper[index];
    horse.getUpperBodyPose(pose);
    for (const point of pose.points) point.applyQuaternion(horse.root.quaternion);
  }

  private record(p: THREE.Vector3, offset: number, continuous: boolean) {
    const data = this.data;
    data[offset + 8] = continuous ? p.x - data[offset] : 0;
    data[offset + 9] = continuous ? p.y - data[offset + 1] : 0;
    data[offset + 10] = continuous ? p.z - data[offset + 2] : 0;
    p.toArray(data, offset);
  }

  expose(count: number, continuous: boolean) {
    if (!count) return;
    for (let i = 0; i < count * 8; i++) {
      const offset = Math.floor(i / 2) * 16 + (i % 2) * 4;
      this.record(this.points[i], offset, continuous);
      this.record(this.upper[Math.floor(i / 8)].points[i % 8], UPPER_ROWS * 16 + offset, continuous);
    }
    this.texture.needsUpdate = true;
  }
}

export const LIMB_TRAVEL = /* glsl */ `
  uniform highp sampler2D uLimbs;

  vec3 anchor(int row, int column) {
    return texelFetch(uLimbs, ivec2(column, row), 0).xyz;
  }

  float segmentT(vec3 p, vec3 a, vec3 b) {
    vec3 ab = b - a;
    return clamp(dot(p - a, ab) / max(0.001, dot(ab, ab)), 0.0, 1.0);
  }

  // The rider counterbalances the pitch of the back. The poll and muzzle
  // also have distinct velocities as the neck stretches at full gallop.
  vec3 upperTravel(int runner, vec3 p, float along) {
    int row = ${UPPER_ROWS} + 4 * runner;
    vec3 croup = anchor(row, 0), chest = anchor(row, 1);
    vec3 back = mix(anchor(row, 2), anchor(row, 3), segmentT(p, croup, chest));
    if (along < -0.92) {
      vec3 mid = anchor(row + 3, 0);
      vec3 tip = mix(anchor(row + 3, 2), anchor(row + 3, 3),
                     segmentT(p, mid, anchor(row + 3, 1)));
      return mix(back, tip, smoothstep(0.08, 1.0, segmentT(p, croup, mid)));
    }
    if (along > 0.55) {
      vec3 poll = anchor(row + 1, 0);
      vec3 head = mix(anchor(row + 1, 2), anchor(row + 1, 3),
                      segmentT(p, poll, anchor(row + 1, 1)));
      float neck = max(segmentT(p, chest, poll), smoothstep(0.85, 1.51, along));
      back = mix(back, head, neck * smoothstep(0.55, 0.87, along));
    }
    if (p.y > 1.69 && along < 1.09) {
      vec3 hip = anchor(row + 2, 0), helmet = anchor(row + 2, 1);
      float t = segmentT(p, hip, helmet);
      float weight = (1.0 - smoothstep(0.11, 0.42, length(p - mix(hip, helmet, t))))
                   * smoothstep(1.69, 1.96, p.y);
      back = mix(back, mix(anchor(row + 2, 2), anchor(row + 2, 3), t), weight);
    }
    return back;
  }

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
