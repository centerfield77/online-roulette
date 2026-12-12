import * as THREE from "three";
import { createSandRelief } from "./courseRelief";
import { HOOF_MARKS_GLSL } from "./hoofMarks";
import { getNoise3D, NOISE3D_GLSL } from "./noise3d";
import { SURFACE_GLSL, type CourseUniforms } from "./surfaceCommon";

const SAND = /* glsl */ `
  vec2 xz = vWorld.xz;
  // Broad sand beds, broken-up clumps and the traces of a harrow
  // use independent phases so two adjacent lanes do not tile together.
  vec2 earth = noise3(vec3(xz * 0.042, 0.27 + dot(xz, vec2(0.012, -0.018)))).rg;
  vec2 grit = noise3(vec3(xz * 0.21, 0.72 + dot(xz, vec2(0.088, 0.073)))).rg;
  vec2 track = vRaceCoord.xy;
  vec2 rut = noise3(vec3(track * vec2(0.009, 0.14) + (earth - 0.5) * 0.04, 0.61 + track.x * 0.013)).rg;
  vec3 rake = noise3(vec3(track * vec2(0.036, 0.28), 0.52 + track.x * 0.019)).rgb;
  vec2 drift = 0.11 * (earth - 0.5) + 0.014 * (grit - 0.5);
  vec3 fine = texture2D(map, xz / 1.83 + drift).rgb;
  vec3 coarse = texture2D(map, mat2(0.68, -0.73, 0.73, 0.68) * xz / 4.63 + 0.39 - drift.yx).rgb;
  vec3 dragged = texture2D(map, track * vec2(0.091, 0.18) + vec2(0.41, 0.93) + drift.yx).rgb;
  vec3 sand = mix(mix(fine, coarse, 0.27 + 0.12 * grit.r), dragged, 0.24);
  float grain = dot(sand, vec3(0.30, 0.55, 0.15));

  // Alternate shallow teeth between deeper grooves in the harrowed sand.
  // Fade the narrower teeth first as the camera becomes more oblique.
  float across = track.y + 0.047 * sin(track.x * 0.18) + 0.077 * (rut.r - 0.5);
  float phase = across * 34.7 + rake.r * 2.4 + 2.1 * (grit.r - 0.5);
  float footprint = fwidth(phase);
  float furrow = sin(phase);
  float teeth = sin(phase * 2.0 + 0.74 + rake.g);
  float edge = 1.0 - smoothstep(halfWidth - 1.14, halfWidth, abs(track.y));
  float line = smoothstep(-6.5, halfWidth - 3.8, track.y) * edge;
  float churn = smoothstep(0.25, 0.66, 0.62 * rut.r + 0.38 * rake.g) * line;
  // A roller pass survives in patches. Loose sand obscures the
  // grooves even in the lanes untouched by hooves.
  float intact = smoothstep(0.31, 0.73, 0.34 * earth.g + 0.45 * rake.g + 0.21 * grit.g);
  float depth = (1.0 - 0.87 * churn) * (0.12 + 0.81 * intact);
  float harrow = depth * (furrow * (1.0 - smoothstep(0.64, 2.49, footprint))
    + 0.53 * teeth * (1.0 - smoothstep(0.28, 1.2, footprint)));
  // A pair of compacted wheel paths lies underneath each harrow pass.
  // Follow the actual tangent around the bend, lighting the displaced sand
  // on the sunward lip. Filter the narrow grooves before they become moiré.
  float pass = mod(across + 0.73 + 0.11 * (earth.g - 0.5), 3.36) - 1.68;
  float groove = abs(pass) - 0.94;
  float px = max(0.003, fwidth(track.y));
  float visible = 1.0 - smoothstep(0.04, 0.23, px);
  float core = 1.0 - smoothstep(0.026, 0.112 + px * 0.46, abs(groove));
  float shoulder = 1.0 - smoothstep(0.0, 0.058 + px * 0.44, abs(abs(groove) - 0.116));
  float sunward = dot(vec2(-vRaceCoord.w, vRaceCoord.z), uSunDir.xz) * sign(pass) * clamp(groove / (0.10 + px), -1.0, 1.0);
  float imprint = visible * (0.10 + 0.49 * intact) * (1.0 - 0.68 * churn);
  float wheel = (shoulder * (0.056 + 0.071 * sunward) - core * 0.126) * imprint;
  float closeDetail = 1.0 - smoothstep(0.085, 0.30, length(fwidth(track)));
  vec3 strike = hoofMarks(track + (rake.rg - 0.5) * 0.21, 0.11 + 0.31 * line + 0.45 * churn,
    2.6 * (grit.g - 0.5) + 1.7 * (grain - 0.35)) * edge;

  // Saturation changes gradually, with shallow ribbons of free water in the
  // low, compacted lanes. Keep grain visible beneath a thin film of water.
  // Keep equidistant harrow grooves out of the water mask. A reflective
  // film magnifies even a faint, regularly spaced disturbance into bands.
  float low = 0.46 * earth.r + 0.43 * rut.r + 0.11 * grit.r - 0.057 * line
    + 0.095 * (rake.g - 0.5) + 0.081 * (grit.g - 0.5);
  float damp = (1.0 - smoothstep(0.21, 0.60, low)) * uWetness;
  // Shallow pooled water is interrupted by grains, divots and the torn
  // edges of the inner line. Avoid mirrored, perfectly clear puddles.
  float film = (1.0 - smoothstep(0.23, 0.357, low)) * smoothstep(0.47, 0.94, uWetness);
  float rim = 4.0 * film * (1.0 - film);
  float puddle = film * (0.78 + 0.33 * grit.r - 0.30 * strike.z * closeDetail);
  // Sand grains and little clumps of damp sand stand proud of the furrows.
  // Disturb the bed with the longer ridges to break up periodic repeats.
  vec2 bedUv = xz * 0.78 + 0.038 * (grit - 0.5);
  vec4 grains = texture2D(uSandRelief, bedUv);
  // Look past the top layer into the spaces between grains. Retain the
  // original mip gradients to avoid sparkling under a long, low lens.
  vec3 toEye = normalize(cameraPosition - vWorld);
  vec2 shift = toEye.xz * (0.0026 * (grains.b - 0.32) / (0.23 + abs(toEye.y)));
  grains = textureGrad(uSandRelief, bedUv + shift, dFdx(bedUv), dFdy(bedUv));
  float dryGrain = closeDetail * (1.0 - 0.88 * puddle);
  vec2 slope = (grains.rg - vec2(128.0 / 255.0)) * dryGrain;
  float occlusion = max(0.0, 0.15 - grains.b) * (0.84 + 0.43 * churn);
  float mineral = 1.0 + dryGrain * (0.78 * (grains.a - 0.50) + 0.29 * (grains.b - 0.14) - occlusion);
  // Deeper, darker sand comes up along the inside line. Leave ridges pale
  // where the surface has dried after rain.
  float relief = (wheel + harrow * 0.058) * (1.0 - 0.87 * puddle)
    + closeDetail * (-strike.x * 0.38 - strike.y * 0.40 + strike.z * 0.20);
  float tone = 1.0 + dot(earth - 0.5, vec2(0.22, 0.17)) + dot(rut - 0.5, vec2(0.21, 0.16))
    + dot(grit - 0.5, vec2(0.27, 0.24)) + 0.096 * (rake.g - 0.5);
  float exposed = churn * smoothstep(0.28, 0.74, 0.48 * rake.b + 0.32 * grit.g + 0.20 * earth.g);
  // Clumps of dark subsoil break through in the inner lanes. Beyond the
  // track limit the rake leaves coarse sand banked up along the rail.
  float broken = smoothstep(0.42, 0.72, 0.41 * rake.b + 0.59 * grit.g + 0.18 * (earth.g - 0.5));
  float bank = 1.0 - edge;
  float compact = broken * (0.69 * exposed + 0.27 * line + 0.37 * bank);
  vec3 sediment = mix(vec3(0.69, 0.64, 0.59), vec3(0.52, 0.42, 0.37), exposed);
  sediment *= 1.0 - 0.34 * compact + 0.22 * (grit.r - 0.50);
  sediment *= 1.0 - 0.23 * bank * (0.64 + 0.63 * grit.g);
  diffuseColor.rgb = sand * sediment * mineral * max(0.12, tone + relief - churn * 0.15)
    * mix(vec3(1.0), vec3(0.53, 0.49, 0.43), uWetness) * (1.0 - 0.18 * damp - 0.10 * puddle - 0.09 * rim);
`;

export function createDirtMaterial(uniforms: CourseUniforms, options: { detail: THREE.Texture; trackHalfWidth: number }) {
  const material = new THREE.MeshStandardMaterial({ map: options.detail, roughness: 0.95 });
  const grains = createSandRelief();
  material.addEventListener("dispose", () => grains.dispose());
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      halfWidth: { value: options.trackHalfWidth },
      uSandRelief: { value: grains },
      uNoise3D: { value: getNoise3D() },
    });
    shader.vertexShader = "attribute vec4 raceCoord;\nvarying vec4 vRaceCoord;\nvarying vec3 vWorld;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vRaceCoord = raceCoord;
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = "uniform float halfWidth;\nuniform sampler2D uSandRelief;\nvarying vec4 vRaceCoord;\nvarying vec3 vWorld;\n" +
      NOISE3D_GLSL + SURFACE_GLSL + HOOF_MARKS_GLSL + shader.fragmentShader
        .replace("#include <map_fragment>", SAND)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = mix(mix(0.94, 0.66, uWetness) - 0.12 * damp, 0.315, puddle);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          // Differentiate the physical height, not the fwidth-filtered
          // colour above. Nested screen derivatives are undefined in GLSL.
          float grooveHeight = (depth * (furrow + 0.47 * teeth) * 0.0029
            - 0.0041 * intact * (1.0 - smoothstep(0.026, 0.146, abs(groove)))) * (1.0 - 0.72 * uWetness);
          float height = grain * 0.022 + grit.g * 0.017 + grooveHeight + compact * 0.012
            - strike.x * 0.014 - strike.y * 0.014 + strike.z * 0.007;
          vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          vec3 bed = mix(n, bumpNormal(vWorld, n, height), closeDetail * (1.0 - puddle));
          vec3 sandNormal = normalize(bed + vec3(slope.x, 0.0, slope.y) * (1.25 - 0.37 * uWetness));
          normal = normalize(mat3(viewMatrix) * sandNormal);`)
        .replace("#include <opaque_fragment>", `// A thin sheet of water reflects less of the sand's microstructure than the diffuse layer.
          vec3 filmNormal = normalize(mix(n, sandNormal, 0.26 + 0.24 * rim));
          outgoingLight = wetReflection(outgoingLight, vWorld, filmNormal, puddle * 0.30 + damp * 0.081 + uWetness * 0.025);
          #include <opaque_fragment>`);
  };
  return material;
}
