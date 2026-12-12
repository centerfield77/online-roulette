// Both sides of the rail use the same world-space cuts, leaf texture and
// growth. Only wear from the runners needs the course's local coordinates.
export const MOWING_GLSL = /* glsl */ `
  uniform float uStripePeriod;
  // Sample this field for the visible leaf tips and the roots beneath.
  vec3 turfPatch(vec2 xz) {
    return noise3(vec3(xz * 0.086, 0.32 + dot(xz, vec2(0.031, 0.017)))).rgb;
  }
  float mowingLight(vec2 xz) {
    float across = xz.x + 0.106 * xz.y + 0.78 * sin(xz.y * 0.039);
    float band = sin(across * 6.283185 / uStripePeriod);
    float nap = 1.0 - 2.0 * smoothstep(-0.24, 0.24, band);
    float overlap = 1.0 - smoothstep(0.0, 0.078, abs(band));
    vec2 eye = cameraPosition.xz - xz + vec2(0.0001, 0.0);
    float fade = 1.0 - 0.85 * smoothstep(145.0, 310.0, length(eye));
    // The roller lays the fibres down in alternating directions. At
    // grazing angles one pass catches more sky and the other more sun.
    float direction = dot(normalize(eye), vec2(0.994, 0.106));
    float sunward = 1.0 - uCloudCover;
    float pass = nap * (0.036 + direction * 0.061 + 0.024 * sunward);
    return 1.0 + (pass - overlap * 0.021) * fade;
  }
`;

export const TURF_COVER_GLSL = MOWING_GLSL + /* glsl */ `
  struct TurfCover {
    vec3 color;
    vec2 growth;
    vec2 patchiness;
    float dry;
    float height;
  };

  TurfCover cutTurf(sampler2D grassMap, vec2 xz) {
    // Keep both sides of each rail continuous. The third coordinates
    // drift across the 3D texture, so the meadow does not repeat every
    // 11.6 m even in a long tracking shot.
    vec2 growth = noise3(vec3(xz * 0.017, 0.58 + dot(xz, vec2(0.003, -0.006)))).rg;
    vec2 patchiness = turfPatch(xz).rg;
    vec2 stubble = noise3(vec3(xz * 0.286, 0.74 + dot(xz, vec2(-0.097, 0.134)))).rg;
    // Tangle two scales of real blade detail with the local direction
    // of growth. Offset slowly to preserve the fine mip gradients.
    vec2 warp = 0.37 * (growth - 0.5) + 0.058 * (patchiness - 0.5);
    vec3 fine = texture2D(grassMap, mat2(0.8, 0.6, -0.6, 0.8) * xz / 1.72 + warp).rgb;
    vec3 coarse = texture2D(grassMap, xz.yx * vec2(-0.22, 0.22) - warp.yx + vec2(2.13, 3.48)).rgb;
    vec3 blades = mix(fine, coarse, 0.24 + patchiness.r * 0.20);
    float grain = dot(blades, vec3(0.26, 0.59, 0.15));
    float density = 0.29 * patchiness.r + 0.16 * patchiness.g + 0.55 * growth.r;
    float dry = smoothstep(0.35, 0.82, 0.60 * growth.r + 0.23 * patchiness.r + 0.17 * stubble.g);
    float height = grain * 0.017 + 0.007 * stubble.g;
    // Dense, closely cut grass has a shared root colour. Preserve the
    // photographed fibres without amplifying every island of noise.
    vec3 base = blades * vec3(0.54, 0.78, 0.84) + grain * vec3(0.046, 0.061, 0.083);
    base *= 0.99 + 0.32 * (density - 0.5) + 0.23 * (stubble.r - 0.5);
    base *= mix(vec3(0.96, 0.98, 1.01), vec3(1.18, 1.06, 0.90), dry);
    base *= (0.91 + 0.18 * growth.g) * mowingLight(xz);
    // Short cut fibres catch the sun when viewed against the nap. Scatter
    // light along the local lay of the grass on both sides of the rail.
    vec2 lay = (stubble - 0.5) + 0.57 * (patchiness - 0.5);
    vec2 eye = normalize(cameraPosition.xz - xz + vec2(0.0001, 0.0));
    float sheen = max(0.0, dot(eye - uSunDir.xz, lay));
    float rim = max(0.0, -dot(eye, uSunDir.xz));
    base *= 1.0 + 0.16 * (stubble.g - 0.5) + 0.12 * dot(lay, uSunDir.xz);
    base += vec3(0.035, 0.041, 0.021) * (0.28 + dry) * (sheen + 0.44 * rim) * (1.0 - uCloudCover);
    return TurfCover(base, growth, patchiness, dry, height);
  }

  vec3 wetTurf(vec3 color, float moisture) {
    return color * mix(vec3(1.0), vec3(0.67, 0.78, 0.57), moisture);
  }
`;
