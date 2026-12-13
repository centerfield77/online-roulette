import { RAIL_SHADOW_GLSL } from "./railShadow";

// Split the shadow into a tight core at the feet and a broader component
// cast by the body, rider and rails. Evaluate both on the same light-space
// grid. A disc fixed in metres avoids a pulsing penumbra on camera cuts.
const FILTER = /* glsl */ `
  #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF_SOFT) && !defined(USE_REVERSED_DEPTH_BUFFER)
    uniform vec2 uShadowSpan;
    ${RAIL_SHADOW_GLSL}

    // The difference in depth along the light ray gives the distance
    // from the ground to the occluder. Approximate the receiver by its
    // tangent plane to avoid counting the far side of the disc as shade.
    vec2 courseBlocker(sampler2D map, vec3 receiver, vec2 d, float slope) {
      float z = unpackRGBAToDepth(texture2D(map, receiver.xy + d));
      float gap = (receiver.z - z) * uShadowSpan.y + d.y * slope;
      float blocked = step(0.0, gap);
      return vec2(blocked, blocked * smoothstep(0.12, 1.92, gap));
    }

    float courseShadow(sampler2D map, vec2 size, float power, float bias, float radius, vec4 coord) {
      if (uShadowSpan.x <= 0.0) return getShadow(map, size, power, bias, radius, coord);
      vec3 p = coord.xyz / coord.w;
      p.z += bias;
      // Crossfade in light space. Do not add the projected pipe to its
      // own live shadow where the two representations overlap.
      vec2 edge = min(p.xy, 1.0 - p.xy) * uShadowSpan.x;
      float live = smoothstep(0.0, 1.6, min(edge.x, edge.y));
      float overcast = smoothstep(0.20, 0.93, uCloudCover);
      float indirect = 0.025 + 0.27 * overcast;
      float farShade = live < 1.0 ? distantRailShade() * (1.0 - indirect) : 0.0;
      if (live <= 0.0 || p.z < 0.0 || p.z > 1.0) return 1.0 - power * farShade;
      float slope = uShadowSpan.x * length(uSunDir.xz) / max(uSunDir.y, 0.1);
      vec2 f = fract(p.xy * size - 0.5);
      vec2 a = -f / size, b = (1.0 - f) / size;
      vec2 core = mix(
        mix(courseBlocker(map, p, a, slope), courseBlocker(map, p, vec2(b.x, a.y), slope), f.x),
        mix(courseBlocker(map, p, vec2(a.x, b.y), slope), courseBlocker(map, p, b, slope), f.x), f.y);

      // Four inner samples and two offset outer squares. Together with
      // the core this uses the same 16 depth reads as Three's soft PCF.
      float r = max(1.55 / size.x, mix(0.034, 0.104, overcast) / uShadowSpan.x);
      vec2 axis = vec2(0.391, 0.128) * r;
      float disc = 0.0;
      for (int i = 0; i < 4; ++i) {
        disc += courseBlocker(map, p, axis, slope).y;
        disc += courseBlocker(map, p, 2.09 * axis, slope).y;
        disc += courseBlocker(map, p, 1.48 * (axis + vec2(-axis.y, axis.x)), slope).y;
        axis = vec2(-axis.y, axis.x);
      }
      // The hemisphere already supplies blue skylight in full shade.
      // Only let the broader, cloud-scattered sun wrap around a blocker.
      float penumbra = mix(core.y, disc / 12.0, mix(0.65, 0.88, overcast));
      float blocked = core.x - core.y + (1.0 - indirect) * penumbra;
      return 1.0 - power * mix(farShade, min(1.0, blocked), live);
    }
    #define getShadow courseShadow
  #endif
`;

// Only the sun casts a shadow on the course. Scope the substitution to
// the light accumulation of the ribbons, their verges and the grass.
export function surfaceShadow(fragment: string) {
  return fragment.replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\n" + FILTER)
    .replace("#include <lights_fragment_begin>", "#include <lights_fragment_begin>\n#undef getShadow");
}
