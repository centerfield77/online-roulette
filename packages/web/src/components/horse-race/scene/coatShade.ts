import type { Vector3 } from "three";
import type { JockeySide } from "./jockeyPose";

// The jockey's bones and the posed skin share the horse-body frame.
// Retain references to the joint positions so a cut or a replay cannot
// leave a frame of shading at the previous pose.
export class CoatShade {
  readonly uMounted = { value: false };
  readonly uRider = { value: [] as Vector3[] };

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
  varying float vOpenSky;

  float blocked(vec3 p, vec3 n, vec3 a, vec3 b, float radius) {
    vec3 axis = b - a;
    float t = clamp(dot(p - a, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
    vec3 ray = a + axis * t - p;
    float r2 = radius * radius;
    float invDist = inversesqrt(max(dot(ray, ray), r2));
    float projected = clamp((dot(n, ray) + 0.46 * radius) * invDist, 0.0, 1.0);
    return projected * r2 * invDist * invDist;
  }

  float coatSky(vec3 p, vec3 n) {
    if (p.y < 1.1) {
      // When a hoof folds towards the belly, skylight falls off on the
      // upper side of the cannon. Warm light reflected from the track remains.
      float belly = blocked(p, n, vec3(-0.61,1.37,0.0), vec3(0.63,1.37,0.0), 0.38);
      return 1.0 - 0.72 * belly * (1.0 - smoothstep(0.82,1.1,p.y));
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
  reflectedLight.indirectDiffuse *= mix(vec3(0.058,0.046,0.027), vec3(1.0), vOpenSky);
  reflectedLight.indirectSpecular *= vOpenSky;
  #ifdef USE_SHEEN
    sheenSpecularIndirect *= vOpenSky;
  #endif
`;
