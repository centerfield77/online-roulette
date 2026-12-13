// Both sides of the rail use the same world-space cuts, leaf texture and
// growth. Only wear from the runners needs the course's local coordinates.
export const MOWING_GLSL = /* glsl */ `
  uniform float uStripePeriod;
  // Sample this field for the visible leaf tips and the roots beneath.
  vec3 turfPatch(vec2 xz) {
    return noise3(vec3(xz * 0.086, 0.32 + dot(xz, vec2(0.031, 0.017)))).rgb;
  }
  // The first runners often pass a metre off the inside rail. Protect
  // just the verge beneath it, on both the grass mesh and the cut surface.
  float turfMargin(float lateralFraction, float growth) {
    return 1.0 - smoothstep(0.924 + 0.024 * (growth - 0.5), 0.996, abs(lateralFraction));
  }
  float racingTraffic(float lateralMetres, float growth) {
    float lane = lateralMetres + (growth - 0.5) * 0.78;
    return 0.14 + 0.67 * smoothstep(-6.0, 6.5, lane) + 0.19 * smoothstep(7.8, 11.0, lane);
  }
  // Sparse patches show the shorter grass underneath the fresh tips.
  // Evaluate at both the tuft anchor and the underlying cut surface.
  float rootCover(vec3 patchGrowth) {
    return smoothstep(0.24, 0.78, dot(patchGrowth, vec3(0.23, 0.38, 0.39)));
  }
  // At a low angle individual blades merge. Preserve the contrast
  // between taller patches and the shaded stems around them on both layers.
  float tuftLight(vec3 patchGrowth) {
    float rise = 0.78 * patchGrowth.g + 0.22 * patchGrowth.b;
    return 1.0 + (0.44 - 0.17 * uCloudCover) * (rise - 0.5);
  }
  float mowingLight(vec2 xz) {
    float across = xz.x + 0.106 * xz.y + 0.48 * sin(xz.y * 0.039);
    float band = sin(across * 6.283185 / uStripePeriod);
    float nap = 1.0 - 2.0 * smoothstep(-0.27, 0.27, band);
    float overlap = 1.0 - smoothstep(0.0, 0.13, abs(band));
    vec2 eye = cameraPosition.xz - xz + vec2(0.0001, 0.0);
    float fade = 1.0 - 0.85 * smoothstep(145.0, 310.0, length(eye));
    // The roller lays the fibres down in alternating directions. At
    // grazing angles one pass catches more sky and the other more sun.
    float direction = dot(normalize(eye), vec2(0.994, 0.106));
    float sunward = 1.0 - uCloudCover;
    float pass = nap * (0.022 + direction * 0.055 + 0.014 * sunward);
    return 1.0 + (pass - overlap * 0.026) * fade;
  }
`;

export const CUT_PIGMENT_GLSL = /* glsl */ `
  // At a shallow angle each line of sight crosses several leaves.
  // Their waxy surfaces scatter the sky reflection and the green
  // fibres absorb some of the light transmitted through them. A thin
  // film of water brings back the reflection on flattened patches.
  vec3 canopyLight(vec3 light, vec3 specular, vec3 world, float flattened) {
    vec3 eye = normalize(cameraPosition - world);
    float low = 1.0 - smoothstep(0.02, 0.20, eye.y);
    float through = low * (1.0 - uWetness * 0.76) * (1.0 - 0.54 * flattened);
    float backlight = max(0.0, -dot(eye, uSunDir)) * (1.0 - uCloudCover);
    vec3 filtered = light - specular * through * 0.72;
    return filtered * (1.0 - vec3(0.29, 0.22, 0.23) * through * (0.35 + backlight));
  }

  // The pale undersides and cut ends return diffuse sky light. Treat
  // both layers together, including the blades in front of the runners.
  // Avoid adjusting other greens (silks, rails and the starting gate).
  vec3 cutPigment(vec3 leaf) {
    float y = dot(leaf, vec3(0.23, 0.68, 0.09));
    // Fresh cut ends show pale yellow-green flesh. On an overcast
    // course the sky already supplies a cool sheen to each wet blade.
    vec3 tip = y * vec3(0.95, 1.18, 0.52);
    vec3 cut = mix(leaf, tip, 0.34 - 0.10 * uWetness);
    return cut * mix(vec3(0.97, 0.99, 0.90), vec3(1.12, 0.96, 0.72), uWetness);
  }
`;

export const TURF_COVER_GLSL = MOWING_GLSL + CUT_PIGMENT_GLSL + /* glsl */ `
  struct TurfCover {
    vec3 color;
    vec2 growth;
    vec2 patchiness;
    float dry;
    float height;
    float rootDensity;
    float crown;
    vec2 lay;
  };

  TurfCover cutTurf(sampler2D grassMap, vec2 xz) {
    // Keep both sides of each rail continuous. The third coordinates
    // drift across the 3D texture, so the meadow does not repeat every
    // 11.6 m even in a long tracking shot.
    vec2 growth = noise3(vec3(xz * 0.017, 0.58 + dot(xz, vec2(0.003, -0.006)))).rg;
    vec3 patchGrowth = turfPatch(xz);
    float cover = rootCover(patchGrowth);
    vec2 patchiness = patchGrowth.rg;
    vec3 stubble = noise3(vec3(xz * 0.53 + 0.047 * (patchiness - 0.5),
      0.74 + dot(xz, vec2(-0.157, 0.228)))).rgb;
    // Tangle two scales of real blade detail with the local direction
    // of growth. Offset slowly to preserve the fine mip gradients.
    vec2 warp = 0.37 * (growth - 0.5) + 0.058 * (patchiness - 0.5);
    vec3 fine = texture2D(grassMap, mat2(0.8, 0.6, -0.6, 0.8) * xz / 1.72 + warp).rgb;
    vec3 coarse = texture2D(grassMap, xz.yx * vec2(-0.22, 0.22) - warp.yx + vec2(2.13, 3.48)).rgb;
    vec3 blades = mix(fine, coarse, 0.24 + patchiness.r * 0.20);
    float grain = dot(blades, vec3(0.26, 0.59, 0.15));
    float density = 0.29 * patchiness.r + 0.16 * patchiness.g + 0.55 * growth.r;
    // Vary the cut inside each patch. The same irregular fine growth
    // breaks up its edge as on the standing stems above.
    float crown = smoothstep(0.28, 0.72, dot(stubble, vec3(0.37, 0.49, 0.14)));
    // Sparse roots expose the straw between tufts. Keep the larger,
    // greener stands legible through the mip chain during a fast pan.
    float dry = 1.0 - smoothstep(0.21, 0.62, 0.35 * growth.r + 0.19 * patchiness.r
      + 0.30 * cover + 0.16 * crown);
    float height = grain * 0.014 + 0.006 * stubble.g;
    // Dense, closely cut grass has a shared root colour. Preserve the
    // photographed fibres without amplifying every island of noise.
    vec3 base = blades * vec3(0.58, 0.76, 0.67) + grain * vec3(0.040, 0.046, 0.048);
    // Once several blades share a pixel the mip chain has already
    // averaged their colour. Keep the larger cool/dry patches distinct.
    float broad = smoothstep(0.008, 0.12, length(fwidth(xz)));
    vec3 roots = mix(vec3(0.051, 0.116, 0.035), vec3(0.134, 0.150, 0.045), dry);
    base = mix(base, roots, 0.09 + 0.18 * broad);
    base *= 1.0 + 0.42 * (density - 0.5) + 0.21 * (cover - 0.5)
      + (0.24 + 0.28 * broad) * (crown - 0.5);
    // Dense growth reads cooler than the sparse, faded cut ends. Keep
    // the colour change on the scale of the roots, not individual leaves.
    float straw = smoothstep(0.08, 0.94, dry * 0.68 + 0.32 * (1.0 - growth.g));
    base *= mix(vec3(0.76, 0.93, 1.08), vec3(1.11, 1.03, 0.86), straw);
    // A long lens averages away the individual tips. Keep larger
    // areas with different root coverage legible across the whole bend.
    float stand = smoothstep(0.29, 0.72, growth.g * 0.78 + cover * 0.22);
    // Broad changes in root density remain visible when individual
    // scuffs merge into a single pixel. Let dry patches warm towards
    // straw without turning every small thin tuft yellow.
    float fading = smoothstep(0.33, 0.74, 1.0 - growth.r * 0.71 - patchiness.r * 0.29);
    base *= mix(vec3(0.92, 0.96, 1.04), vec3(1.08, 1.04, 0.94), fading);
    base *= (0.85 + 0.25 * stand) * mowingLight(xz) * tuftLight(patchGrowth);
    // Short cut fibres catch the sun when viewed against the nap. Scatter
    // light along the local lay of the grass on both sides of the rail.
    vec2 lay = (stubble.rg - 0.5) + 0.46 * (patchGrowth.gr - 0.5);
    vec2 eye = normalize(cameraPosition.xz - xz + vec2(0.0001, 0.0));
    float sheen = max(0.0, dot(eye - uSunDir.xz, lay));
    float rim = max(0.0, -dot(eye, uSunDir.xz));
    base *= 1.0 + 0.14 * (stubble.g - 0.5) + 0.09 * dot(lay, uSunDir.xz);
    base += vec3(0.026, 0.036, 0.018) * (0.32 + dry) * (sheen + 0.21 * rim) * (1.0 - uCloudCover);
    return TurfCover(cutPigment(base), growth, patchiness, dry, height, cover, crown, lay);
  }

  vec3 wetTurf(vec3 color, float moisture) {
    return color * mix(vec3(1.0), vec3(0.67, 0.78, 0.57), moisture);
  }
`;
