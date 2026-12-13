import { Vector3, type Matrix4 } from "three";
import { SOLE_CENTER, SOLE_DEPTH } from "./hoofSupport";
import type { JockeySide } from "./jockeyPose";

// The jockey's bones and the posed skin share the horse-body frame.
// Retain references to the joint positions so a cut or a replay cannot
// leave a frame of shading at the previous pose.
export class CoatShade {
  readonly uMounted = { value: false };
  readonly uRider = { value: [] as Vector3[] };
  readonly uReins = { value: Array.from({ length: 12 }, () => new Vector3()) };
  // Each row holds the knee/hock, fetlock and hoof. The skin and instanced
  // shoes both use these body-local matrices before banking on a turn.
  readonly uLegs = { value: Array.from({ length: 12 }, () => new Vector3()) };

  setCannon(index: number, joint: Matrix4, foot: Matrix4) {
    const points = this.uLegs.value;
    points[3 * index].setFromMatrixPosition(joint);
    points[3 * index + 1].setFromMatrixPosition(foot).applyMatrix4(joint);
  }

  setHoof(index: number, shoe: Matrix4) {
    this.uLegs.value[3 * index + 2].set(SOLE_CENTER, -SOLE_DEPTH + 0.048, 0).applyMatrix4(shoe);
  }

  bind(sides: readonly [JockeySide, JockeySide]) {
    this.uRider.value = sides.flatMap(({ hip, knee, ankle, shoulder, elbow, grip }) =>
      [hip.position, knee.position, ankle.position, shoulder.position, elbow.position, grip.position]);
    this.uMounted.value = true;
  }
}

// Project nearby volumes onto the hemisphere seen by each vertex. The
// finite radius softens the horizon as a limb grazes a patch of fur. This
// affects diffuse sky light and environment reflections, never direct sun.
export const COAT_SHADE_VERTEX = /* glsl */ `
  uniform bool uMounted;
  uniform vec3 uRider[12];
  uniform vec3 uLegs[12];
  uniform vec3 uReins[12];
  varying float vOpenSky;
  varying vec3 vReinGap;

  // The 16 mm leather can be smaller than a shadow texel. Interpolate
  // the signed separation, not the occlusion: a rein often falls well
  // between two rows of skin vertices, even on a medium shot.
  vec3 reinGap(vec3 p) {
    vec3 gap = vec3(0.0, 0.0, 0.25);
    if (!uMounted || p.x < 0.43 || p.y < 1.30) return gap;
    int start = p.z < 0.0 ? 0 : 6;
    for (int i = 0; i < 5; ++i) {
      vec3 a = uReins[start + i];
      vec3 axis = uReins[start + i + 1] - a;
      float t = clamp(dot(p - a, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
      vec3 offset = a + axis * t - p;
      if (dot(offset, offset) < dot(gap, gap)) gap = offset;
    }
    gap.z = abs(gap.z);
    return gap;
  }

  float blocked(vec3 p, vec3 n, vec3 a, vec3 b, float radius) {
    vec3 axis = b - a;
    float t = clamp(dot(p - a, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
    vec3 ray = a + axis * t - p;
    float r2 = radius * radius;
    float invDist = inversesqrt(max(dot(ray, ray), r2));
    float projected = clamp((dot(n, ray) + 0.46 * radius) * invDist, 0.0, 1.0);
    return projected * r2 * invDist * invDist;
  }

  float coatSky(vec3 p, vec3 n, vec3 rest) {
    if (p.y < 1.18) {
      // When a hoof folds towards the belly, skylight falls off on the
      // upper side of the cannon. Warm light reflected from the track remains.
      float belly = blocked(p, n, vec3(-0.61,1.37,0.0), vec3(0.63,1.37,0.0), 0.38);
      // When the hind foot passes under a folded foreleg, both inner
      // surfaces lose sky. Identify the legs in the bind pose so their
      // occlusion doesn't flip as the feet cross. Fade near the belly,
      // where the bind-pose sign no longer identifies a single limb.
      float own = step(0.0, rest.z) + 2.0 * step(0.0, rest.x);
      float nearby = 0.0;
      for (int i = 0; i < 4; i++) {
        if (float(i) == own) continue;
        vec3 knee = uLegs[3*i];
        vec3 ankle = uLegs[3*i+1];
        float bone = blocked(p, n, knee, ankle, 0.073);
        float hoof = blocked(p, n, ankle, uLegs[3*i+2], 0.082);
        nearby += max(bone, hoof);
      }
      float leg = smoothstep(0.16, 0.35, abs(rest.x)) * smoothstep(0.04, 0.14, abs(rest.z));
      float occlusion = 0.72 * belly + 0.74 * nearby * leg;
      return 1.0 - min(0.89, occlusion) * (1.0 - smoothstep(0.84, 1.18, p.y));
    }
    if (!uMounted || p.x < -0.71 || p.y < 1.18) return 1.0;
    vec3 hips = 0.5 * (uRider[0] + uRider[6]);
    vec3 chest = 0.5 * (uRider[3] + uRider[9]);
    float torso = blocked(p, n, hips, chest, 0.209);
    float limbs = 0.0;
    for (int side = 0; side < 2; side++) {
      int i = side * 6;
      float thigh = blocked(p, n, uRider[i], uRider[i+1], 0.106);
      float boot = blocked(p, n, uRider[i+1], uRider[i+2], 0.087);
      float arm = blocked(p, n, uRider[i+3], uRider[i+4], 0.079);
      float hand = blocked(p, n, uRider[i+4], uRider[i+5], 0.070);
      limbs += max(thigh, boot) + max(arm, hand);
    }
    float coverage = (0.62 * torso + 0.78 * limbs)
      * smoothstep(-0.71, -0.32, p.x) * smoothstep(1.18, 1.53, p.y);
    return max(0.17, 1.0 - coverage);
  }
`;

export const COAT_INDIRECT = /* glsl */ `
  #include <aomap_fragment>
  // The residual fill beneath a rider comes mostly from the turf or dirt.
  float visibility = vPackSky;
  #ifdef COAT_SKIN
    // Integrate the narrow shadow over a pixel. Keep the unfiltered
    // gap for distance falloff so the band fades as the camera pulls out.
    vec3 footprint = fwidth(vReinGap);
    float r2 = dot(vReinGap, vReinGap) + 0.17 * dot(footprint, footprint);
    float leather = max(0.0, 0.00024 / (0.00024 + r2) - 0.004);
    float localSky = vOpenSky * (1.0 - 0.79 * leather);
    visibility *= localSky;
  #endif
  // The horizon at the track is greener than the sky over the course.
  // Only downward-facing hairs pick up the reflected ground colour,
  // strongest underneath the chest and in the crook of the neck.
  vec3 bounce = vec3(0.058, 0.046, 0.027);
  #if defined(COAT_SKIN) || defined(COAT_MUZZLE)
    vec3 ground = mix(vec3(1.015, 1.0, 0.87), vec3(1.11, 0.94, 0.80), uSand.x);
    float underside = 1.0 - smoothstep(-0.56, 0.41, vCoatUp);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), ground, underside * shortCoat);
    bounce += ground * 0.16 * underside * shortCoat;
  #endif
  reflectedLight.indirectDiffuse *= mix(bounce, vec3(1.0), visibility);
  reflectedLight.indirectSpecular *= visibility;
  #ifdef USE_SHEEN
    sheenSpecularIndirect *= visibility;
  #endif
`;
