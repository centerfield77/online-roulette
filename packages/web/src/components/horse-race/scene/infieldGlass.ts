import * as THREE from "three";
import { centroidColors } from "./centroidColors";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import type { CourseUniforms } from "./surfaceCommon";

// The same box batch contains individual windows, the long strip above
// the terrace, and the returns around the corners of the stair towers.
const GLASS_VARYINGS = /* glsl */ `
  centroid varying vec4 vWindow;
  centroid varying vec4 vWindowRay;
`;

const GLASS_VERTEX = /* glsl */ `
  #include <begin_vertex>
  mat4 frame = modelMatrix * instanceMatrix;
  vec3 pane = (frame * vec4(transformed, 1.0)).xyz;
  vec3 sight = pane - cameraPosition;
  bool side = abs(normal.x) > 0.5;
  float span = side ? length(frame[2].xyz) : length(frame[0].xyz);
  float divisions = max(1.0, floor(span / 1.45 + 0.5));
  vWindow = vec4(side ? pane.z : pane.x, pane.y,
    ((side ? position.z : position.x) + 0.5) * divisions, position.y + 0.5);
  vWindowRay = vec4(side ? sight.zyx : sight, span / divisions);
`;

const GLAZING = /* glsl */ `
  // The view through the shopfront reaches a counter a few metres back.
  // The reflected lawn and tree line move at different rates in a pan.
  vec2 slope = vWindowRay.xy / max(1.0, abs(vWindowRay.z));
  vec2 hall = vWindow.xy + slope * 3.6;
  vec2 grove = vWindow.xy + slope * 14.0;
  vec2 apron = vWindow.xy + slope * 6.3;
  vec4 pixel = max(fwidth(vWindow), vec4(0.0001));
  float panel = vWindow.x - vWindowRay.w * (fract(vWindow.z) - 0.5);
  float tint = 0.5 + 0.3 * sin(3.29 * panel) + 0.2 * cos(0.65 * panel);
  float bend = (tint - 0.5) * 0.37;
  float edge = min(fract(vWindow.z), 1.0 - fract(vWindow.z));
  float seal = windowLine(edge, 0.015, pixel.z);
  float rebate = 1.0 - smoothstep(0.008, 0.079, edge);
  float shade = smoothstep(0.58, 1.0, vWindow.w);
  float base = 1.0 - smoothstep(0.0, 0.16, vWindow.w);

  // Recessed bays and fluorescent strips on the ceiling. Filter these
  // before the highlights become narrower than one pixel on a long lens.
  vec2 span = max(fwidth(hall), vec2(0.001));
  float bay = floor(hall.x / 2.9);
  float open = smoothstep(-0.55, 0.55, sin(bay * 2.1) + 0.62 * sin(bay * 1.37));
  float room = 1.0 - smoothstep(0.91, 1.38, abs(mod(hall.x, 2.9) - 1.45));
  float lamp = windowLine(hall.y - 2.26, 0.038, span.y)
    * (1.0 - smoothstep(0.44, 0.76, abs(mod(hall.x, 2.9) - 1.45)));
  float counter = windowLine(hall.y - 1.03, 0.043, span.y);
  float interior = 0.18 + 0.49 * room + 0.54 * tint;
  vec3 behind = vec3(0.047, 0.039, 0.031) * room * counter * open
    + vec3(0.31, 0.29, 0.243) * lamp * (0.09 + 0.89 * open);

  // Dark foliage against pale sky, broken by the boles and the low rail.
  vec2 woods = noise3(vec3(grove * vec2(0.076, 0.114), 0.14)).rg;
  float horizon = smoothstep(-0.41, 1.63, grove.y + bend);
  float crown = smoothstep(0.36, 0.68, woods.r + 0.71 * (woods.g - 0.5));
  float trunk = windowLine(mod(grove.x + 1.8 * woods.r, 6.3) - 3.15, 0.18, 0.22);
  float veil = mix(0.69 * trunk, crown, smoothstep(0.16, 1.86, grove.y));
  float rail = windowLine(apron.y + bend - 0.86, 0.044, max(0.086, fwidth(apron.y)));
  // Reflections of the near row of spectators interrupt the low rail.
  // Unresolved figures merge into a single, soft band of shade.
  vec2 crowd = noise3(vec3(apron * vec2(0.242, 0.096), 0.46)).rg;
  float height = 1.62 + 0.56 * (crowd.r - 0.5);
  float visitors = (1.0 - smoothstep(height - 0.33, height + 0.11, apron.y + bend))
    * smoothstep(0.29, 0.68, crowd.g + 0.39 * (crowd.r - 0.5));
  vec3 sky = uSkyHorizon * (0.14 + 0.17 * tint);
  vec3 reflected = mix(vec3(0.026, 0.047, 0.039), sky, horizon);
  reflected *= (1.0 - 0.69 * veil) * (0.64 + 0.68 * woods.g);
  reflected += uSkyHorizon * rail * 0.079;
  reflected *= (1.0 - 0.61 * visitors);
  float glancing = 1.0 - abs(normalize(vWindowRay.xyz).z);
  vec3 view = outgoingLight * interior * 0.42 + behind
    + reflected * (0.74 + 0.71 * glancing + 0.12 * uWetness);
  outgoingLight = view * (1.0 - 0.51 * shade - 0.27 * base) * (1.0 - 0.37 * rebate - 0.37 * seal);
  #include <opaque_fragment>
`;

export function infieldGlass(uniforms: CourseUniforms) {
  const glass = new THREE.MeshStandardMaterial({ roughness: 0.29, metalness: 0.4 });
  glass.onBeforeCompile = shader => {
    centroidColors(shader);
    Object.assign(shader.uniforms, noise3DUniform(), { uSkyHorizon: uniforms.uSkyHorizon, uWetness: uniforms.uWetness });
    shader.vertexShader = GLASS_VARYINGS + shader.vertexShader.replace("#include <begin_vertex>", GLASS_VERTEX);
    shader.fragmentShader = GLASS_VARYINGS + NOISE3D_GLSL + `
      uniform vec3 uSkyHorizon;
      uniform float uWetness;
      float windowLine(float d, float radius, float pixel) {
        return (1.0 - smoothstep(radius - pixel, radius + pixel, abs(d))) * min(1.0, radius / pixel);
      }
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", GLAZING);
  };
  return glass;
}
