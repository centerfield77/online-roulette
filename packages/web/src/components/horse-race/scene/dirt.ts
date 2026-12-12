import * as THREE from "three";
import { HOOF_MARKS_GLSL } from "./hoofMarks";
import { getNoise3D, NOISE3D_GLSL } from "./noise3d";
import { SURFACE_GLSL, type CourseUniforms } from "./surfaceCommon";

const SAND = /* glsl */ `
  vec2 xz = vWorld.xz;
  vec3 fine = texture2D(map, xz / 1.32).rgb;
  vec3 coarse = texture2D(map, mat2(0.68, -0.73, 0.73, 0.68) * xz / 2.7 + 0.39).rgb;
  vec2 earth = noise3(vec3(xz * 0.042, 0.27)).rg;
  vec2 grit = noise3(vec3(xz * 0.21, 0.72)).rg;
  vec3 sand = mix(fine, coarse, 0.25 + 0.11 * grit.r);
  float grain = dot(sand, vec3(0.30, 0.55, 0.15));
  vec2 track = vRaceCoord.xy;
  vec2 rut = noise3(vec3(track * vec2(0.008, 0.19), 0.61)).rg;
  vec2 rake = noise3(vec3(track * vec2(0.036, 0.28), 0.52)).rg;

  // Alternate shallow teeth between deeper grooves in the harrowed sand.
  // Fade the narrower teeth first as the camera becomes more oblique.
  float phase = track.y * 26.0 + rake.r * 3.6 + 0.34 * sin(track.x * 0.45);
  float footprint = fwidth(phase);
  float furrow = sin(phase);
  float teeth = sin(phase * 2.0 + 0.74 + rake.g);
  float edge = 1.0 - smoothstep(halfWidth - 1.14, halfWidth, abs(track.y));
  float line = smoothstep(-3.0, halfWidth - 1.3, track.y) * edge;
  float churn = smoothstep(0.30, 0.66, 0.67 * rut.r + 0.33 * rake.g) * line;
  float depth = (1.0 - 0.86 * churn) * (0.5 + rake.g);
  float harrow = depth * (furrow * (1.0 - smoothstep(1.2, 3.5, footprint))
    + 0.53 * teeth * (1.0 - smoothstep(0.61, 1.7, footprint)));
  float closeDetail = 1.0 - smoothstep(0.06, 0.24, length(fwidth(track)));
  vec3 strike = hoofMarks(track + (rake - 0.5) * 0.21, 0.069 + 0.11 * line + 0.34 * churn,
    2.6 * (grit.g - 0.5) + 1.7 * (grain - 0.46)) * edge;

  // Saturation changes gradually, with shallow ribbons of free water in the
  // low, compacted lanes. Keep grain visible beneath a thin film of water.
  // Keep equidistant harrow grooves out of the water mask. A reflective
  // film magnifies even a faint, regularly spaced disturbance into bands.
  float low = 0.46 * earth.r + 0.43 * rut.r + 0.11 * grit.r - 0.065 * line;
  float damp = (1.0 - smoothstep(0.21, 0.60, low)) * uWetness;
  float puddle = (1.0 - smoothstep(0.26, 0.38, low)) * smoothstep(0.47, 0.94, uWetness);
  // Deeper, darker sand comes up along the inside line. Leave ridges pale
  // where the surface has dried after rain.
  float relief = harrow * 0.075 * (1.0 - puddle) + closeDetail * (-strike.x * 0.24 - strike.y * 0.34 + strike.z * 0.13);
  float tone = 0.35 + dot(earth, vec2(0.29, 0.25)) + dot(rut, vec2(0.25, 0.24)) + dot(grit, vec2(0.17, 0.16));
  diffuseColor.rgb = sand * vec3(0.87, 0.76, 0.63) * (tone + relief - churn * 0.17)
    * mix(vec3(1.0), vec3(0.53, 0.49, 0.43), uWetness) * (1.0 - 0.18 * damp - 0.12 * puddle);
`;

export function createDirtMaterial(uniforms: CourseUniforms, options: { detail: THREE.Texture; trackHalfWidth: number }) {
  const material = new THREE.MeshStandardMaterial({ map: options.detail, roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      halfWidth: { value: options.trackHalfWidth },
      uNoise3D: { value: getNoise3D() },
    });
    shader.vertexShader = "attribute vec4 raceCoord;\nvarying vec4 vRaceCoord;\nvarying vec3 vWorld;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vRaceCoord = raceCoord;
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = "uniform float halfWidth;\nvarying vec4 vRaceCoord;\nvarying vec3 vWorld;\n" +
      NOISE3D_GLSL + SURFACE_GLSL + HOOF_MARKS_GLSL + shader.fragmentShader
        .replace("#include <map_fragment>", SAND)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = mix(mix(0.94, 0.66, uWetness) - 0.12 * damp, 0.24, puddle);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float grooveHeight = depth * (furrow + 0.52 * teeth) * 0.0036 * (1.0 - 0.72 * uWetness);
          float height = grain * 0.012 + grit.g * 0.007 + grooveHeight
            - strike.x * 0.009 - strike.y * 0.010 + strike.z * 0.004;
          vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          vec3 sandNormal = normalize(mix(n, bumpNormal(vWorld, n, height), closeDetail * (1.0 - puddle)));
          normal = normalize(mat3(viewMatrix) * sandNormal);`)
        .replace("#include <opaque_fragment>", `// A thin sheet of water reflects less of the sand's microstructure than the diffuse layer.
          vec3 filmNormal = normalize(mix(n, sandNormal, 0.22));
          outgoingLight = wetReflection(outgoingLight, vWorld, filmNormal, puddle * 0.44 + damp * 0.12 + uWetness * 0.03);
          #include <opaque_fragment>`);
  };
  return material;
}
