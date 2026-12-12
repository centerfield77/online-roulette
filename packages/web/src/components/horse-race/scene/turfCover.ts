// Both sides of the rail use the same world-space cuts, leaf texture and
// growth. Only wear from the runners needs the course's local coordinates.
export const MOWING_GLSL = /* glsl */ `
  uniform float uStripePeriod;
  float mowingLight(vec2 xz) {
    float across = xz.x + 0.106 * xz.y + 0.78 * sin(xz.y * 0.039);
    float band = sin(across * 6.283185 / uStripePeriod);
    float nap = 1.0 - 2.0 * smoothstep(-0.135, 0.135, band);
    float overlap = 1.0 - smoothstep(0.0, 0.078, abs(band));
    vec2 eye = cameraPosition.xz - xz + vec2(0.0001, 0.0);
    float fade = 1.0 - 0.85 * smoothstep(145.0, 310.0, length(eye));
    // The roller lays the fibres down in alternating directions. At
    // grazing angles one pass catches more sky and the other more sun.
    float direction = dot(normalize(eye), vec2(0.994, 0.106));
    float sunward = 1.0 - uCloudCover;
    float pass = nap * (0.073 + direction * 0.131 + 0.067 * sunward);
    return 1.0 + (pass - overlap * 0.053) * fade;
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
    // Different plant densities create islands of deeper colour.
    // Retain the coarse patches at broadcast distances. Mip filtering
    // progressively replaces individual leaf edges with the mean tint.
    vec3 blades = mix(fine, coarse, 0.28 + patchiness.r * 0.14);
    float density = smoothstep(0.24, 0.79, dot(patchiness, vec2(0.32, 0.32)) + growth.r * 0.36);
    float grain = dot(blades, vec3(0.26, 0.59, 0.15));
    blades *= mix(vec3(0.49, 0.77, 0.49), vec3(0.63, 0.87, 0.75), density);
    blades = mix(blades, grain * vec3(0.56, 1.23, 0.23), 0.17);
    float dry = smoothstep(0.38, 0.79, 0.64 * growth.r + 0.36 * patchiness.g);
    float height = grain * 0.013 + 0.012 * stubble.g;
    vec3 base = blades * mix(vec3(0.86, 0.91, 0.89), vec3(1.16, 1.16, 1.05), density);
    base *= 0.52 + 0.32 * patchiness.r + 0.28 * patchiness.g + 0.34 * stubble.r;
    base *= mix(vec3(0.83, 0.96, 1.01), vec3(1.31, 1.11, 0.89), dry);
    base *= (0.77 + 0.46 * growth.g) * mowingLight(xz);
    // Short cut fibres catch the sun when viewed against the nap. Scatter
    // light along the local lay of the grass on both sides of the rail.
    vec2 lay = (stubble - 0.5) + 0.57 * (patchiness - 0.5);
    vec2 eye = normalize(cameraPosition.xz - xz + vec2(0.0001, 0.0));
    float sheen = max(0.0, dot(eye - uSunDir.xz, lay));
    float rim = max(0.0, -dot(eye, uSunDir.xz));
    base *= 1.0 + 0.32 * (stubble.g - 0.5) + 0.31 * dot(lay, uSunDir.xz);
    base += vec3(0.046, 0.053, 0.018) * (0.28 + dry) * (sheen + 0.44 * rim) * (1.0 - uCloudCover);
    return TurfCover(base, growth, patchiness, dry, height);
  }

  vec3 wetTurf(vec3 color, float moisture) {
    return color * mix(vec3(1.0), vec3(0.67, 0.78, 0.57), moisture);
  }
`;
