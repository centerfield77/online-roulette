// Both sides of the rail use the same world-space cuts, leaf texture and
// growth. Only wear from the runners needs the course's local coordinates.
export const MOWING_GLSL = /* glsl */ `
  uniform float uStripePeriod;
  float mowingLight(vec2 xz) {
    float band = sin((xz.x + 0.106 * xz.y + 0.78 * sin(xz.y * 0.039)) * 6.283185 / uStripePeriod);
    float nap = 1.0 - 2.0 * smoothstep(-0.135, 0.135, band);
    float overlap = 1.0 - smoothstep(0.0, 0.078, abs(band));
    vec2 eye = cameraPosition.xz - xz + vec2(0.0001, 0.0);
    float fade = 1.0 - 0.85 * smoothstep(145.0, 310.0, length(eye));
    return 1.0 + (nap * (0.166 + 0.064 * normalize(eye).x) - overlap * 0.056) * fade;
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
    vec3 fine = texture2D(grassMap, mat2(0.8, 0.6, -0.6, 0.8) * xz / 1.72).rgb;
    vec3 coarse = texture2D(grassMap, xz.yx * vec2(-0.22, 0.22) + vec2(2.13, 3.48)).rgb;
    vec2 patchiness = noise3(vec3(xz * 0.086, 0.32)).rg;
    vec2 growth = noise3(vec3(xz * 0.022, 0.58)).rg;
    vec2 stubble = noise3(vec3(xz * 0.286, 0.74)).rg;
    vec3 blades = mix(fine, coarse, 0.25 + patchiness.r * 0.16);
    float dry = smoothstep(0.38, 0.79, 0.64 * growth.r + 0.36 * patchiness.g);
    float height = dot(blades, vec3(0.26, 0.59, 0.15)) * 0.020 + 0.014 * stubble.g;
    vec3 base = blades * vec3(0.56, 0.93, 1.04);
    base *= 0.47 + 0.36 * patchiness.r + 0.33 * patchiness.g + 0.31 * stubble.r;
    base *= mix(vec3(0.82, 0.92, 0.98), vec3(1.36, 1.13, 0.92), dry);
    base *= (0.77 + 0.46 * growth.g) * mowingLight(xz);
    base *= 1.0 + 0.22 * (stubble.g - 0.5);
    return TurfCover(base, growth, patchiness, dry, height);
  }

  vec3 wetTurf(vec3 color, float moisture) {
    return color * mix(vec3(1.0), vec3(0.59, 0.67, 0.62), moisture);
  }
`;
