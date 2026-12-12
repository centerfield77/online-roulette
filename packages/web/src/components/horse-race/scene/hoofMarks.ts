// Course-space hoofprint: compressed soil, horseshoe groove, loose lip.
// Reuse the same outline for fresh strikes and eroded older impressions.
export const SHOE_GLSL = /* glsl */ `
  vec3 shoeProfile(vec2 p, float grit) {
    vec2 q = vec2(max(p.x, p.x * 0.68), p.y);
    float r = length(q) + clamp(grit, -0.65, 0.65) * 0.34;
    float heel = smoothstep(-0.86, -0.29, p.x + grit * 0.37);
    float pit = (1.0 - smoothstep(0.19, 0.99, r)) * (0.34 + 0.66 * heel);
    float shoe = (1.0 - smoothstep(0.05, 0.24, abs(r - 0.69))) * heel;
    float lip = (1.0 - smoothstep(0.0, 0.22, abs(r - 0.94))) * heel;
    return vec3(pit, shoe, lip);
  }
`;

export const HOOF_MARKS_GLSL = SHOE_GLSL + /* glsl */ `
  vec3 hoofMarks(vec2 course, float density, float grit) {
    vec2 uv = course / vec2(0.79, 0.52);
    vec2 cell = floor(uv);
    vec2 seed = vec2(hash21(cell + 1.3), hash21(cell + 43.0));
    float pick = hash21(cell + 87.3);
    vec2 p = (fract(uv) - 0.5 - (seed - 0.5) * 0.56) * vec2(6.6, 6.2);
    p.y += (seed.x - 0.5) * p.x * 0.78;
    p *= 0.94 + 0.46 * seed.y;
    float mask = smoothstep(pick - 0.06, pick + 0.06, density);
    float erosion = smoothstep(0.04, 0.84, seed.x + 0.56 * grit);
    return shoeProfile(p, grit) * mask * mix(vec3(0.38, 0.05, 0.03), vec3(0.98, 0.93, 0.78), erosion);
  }
`;
