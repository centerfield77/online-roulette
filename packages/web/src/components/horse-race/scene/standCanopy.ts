import * as THREE from "three";
import { FINISH_S, TURF_HALF_WIDTH } from "../../../utils/trackPath";

/** Afternoon light from the stand side, about 32° above the horizon. */
export const SUN_DIRECTION = new THREE.Vector3(-0.53, 0.45, -0.47).normalize();
export const STANDS = { start: FINISH_S - 198, end: FINISH_S + 50, front: -(TURF_HALF_WIDTH + 9) };
export const ROOF = {
  back: STANDS.front - 25, span: (STANDS.end - STANDS.start) / 2 + 1.5,
  height: 4.1, rise: 1.7, sweep: 4.6, depth: 23,
  lip: { y: 25.06, z: 22.78, height: 0.16, depth: 0.95 },
};

// Project both the receiver and the roof onto the plane y=0 along
// parallel rays. The moving shadow camera only covers the runners. Its
// tight crop must never truncate the shadow of the 250 metre stand.
const sx = -SUN_DIRECTION.x / SUN_DIRECTION.y;
const sz = -SUN_DIRECTION.z / SUN_DIRECTION.y;
const height = ROOF.height + ROOF.lip.y + ROOF.lip.height / 2;
const depth = ROOF.lip.z + ROOF.lip.depth / 2;
const footprint = {
  center: (STANDS.start + STANDS.end) / 2 + sx * height,
  front: ROOF.back + depth + sz * height,
  bowX: sx * ROOF.rise * depth / ROOF.depth,
  bowZ: (ROOF.sweep + sz * ROOF.rise) * depth / ROOF.depth,
};

// Signed distance at the metering point. The iris averages several lanes
// while fragments use the much narrower penumbra of the actual lip.
export function standShadeMargin(p: THREE.Vector3) {
  const u = (p.x + p.y * sx - footprint.center) / ROOF.span;
  const t = u - (1 - u*u) * footprint.bowX / ROOF.span;
  const edge = footprint.front + footprint.bowZ * (1 - t*t);
  return Math.min(p.z - STANDS.front, (1 - Math.abs(u)) * ROOF.span, edge - p.z - p.y * sz);
}

const gl = (n: number) => n.toFixed(7);
const visibility = `
  float standVisibility(vec3 p) {
    if (p.z < ${gl(STANDS.front - 0.46)} || p.z > ${gl(footprint.front + footprint.bowZ + 5)}) return 1.0;
    vec2 point = p.xz + p.y * vec2(${gl(sx)}, ${gl(sz)});
    float u = (point.x - ${gl(footprint.center)}) / ${gl(ROOF.span)};
    // Invert the small sideways displacement caused by the rising lip.
    float t = u - (1.0 - u*u) * ${gl(footprint.bowX / ROOF.span)};
    float edge = ${gl(footprint.front)} + ${gl(footprint.bowZ)} * (1.0 - t*t);
    float inside = min(p.z - (${gl(STANDS.front)}), min((1.0 - abs(u)) * ${gl(ROOF.span)}, edge - point.y));
    return 1.0 - smoothstep(-0.46, 0.46, inside);
  }
`;

const lights = THREE.ShaderChunk.lights_fragment_begin.replace(
  "getDirectionalLightInfo( directionalLight, directLight );",
  "$&\n directLight.color *= standSun;",
);
const receivers = new WeakSet<THREE.Material>();

// Keep skylight, wet reflections and lights on the finish board intact.
// The tack and eyes also have small solar glints outside Three's BRDF.
function receive(material: THREE.Material) {
  if (receivers.has(material) || !(material instanceof THREE.MeshStandardMaterial
    || material instanceof THREE.MeshPhongMaterial || material instanceof THREE.MeshLambertMaterial)) return;
  receivers.add(material);
  const prepare = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-stand";
  material.onBeforeCompile = function(shader, renderer) {
    prepare.call(this, shader, renderer);
    shader.fragmentShader = visibility + shader.fragmentShader
      .replace(/directionalLights\[0\]\.color/g, "(directionalLights[0].color * standSun)")
      .replace("#include <lights_fragment_begin>", `
        float standSun = standVisibility(cameraPosition - vViewPosition * mat3(viewMatrix));
        ${lights}`);
  };
}

export function receiveStandShadow(root: THREE.Object3D) {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    if (Array.isArray(object.material)) object.material.forEach(receive);
    else receive(object.material);
  });
}
