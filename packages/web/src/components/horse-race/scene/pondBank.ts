import * as THREE from "three";
import { centroidColors } from "./centroidColors";
import { chaseShrubs } from "./infieldLayout";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import type { CourseUniforms } from "./surfaceCommon";

// The existing water disc extends under the grass. Keep the lip inside it
// even across the straight chords of its 128-sided outline.
export const bankRadius = 0.854;
export const shoreRadius = (angle: number) => bankRadius
  + 0.043 * Math.sin(3 * angle + 0.8) + 0.028 * Math.cos(5 * angle)
  + 0.012 * Math.sin(11 * angle + 0.14);

type Pond = { x: number; z: number; radiusX: number; radiusZ: number };

/** A single culled mesh for the earthwork, bank cover and clipped shrubs.
 * Bake local occlusion into the lower leaves and the damp cut at water level. */
export function createPondBank(
  pond: Pond, groundAt: (x: number, z: number) => number, uniforms: CourseUniforms,
) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const sprays: number[] = [];
  const tint = new THREE.Color();
  const vertex = (x: number, y: number, z: number, color: number, shade: number) => {
    positions.push(x, y, z);
    tint.setHex(color).multiplyScalar(shade);
    colors.push(tint.r, tint.g, tint.b);
  };
  const count = 320;
  const rows = 8;
  for (let i = 0; i < count; i++) {
    const a = 2 * Math.PI * i / count;
    const dx = pond.radiusX * Math.cos(a), dz = pond.radiusZ * Math.sin(a);
    const scale = Math.hypot(dx, dz);
    const r = shoreRadius(a);
    const lip = 0.21 + 0.046 * Math.sin(14 * a) + 0.027 * Math.cos(33 * a);
    const crest = 0.53 + 0.12 * Math.cos(4 * a) + 0.086 * Math.sin(9 * a);
    const tone = 0.95 + 0.14 * Math.sin(21 * a) + 0.08 * Math.sin(77 * a);
    // Distances from the toe remain in metres, even at the narrow ends.
    const point = (radius: number, h: number, color: number, lit = 1) =>
      vertex(pond.x + dx * radius, h, pond.z + dz * radius, color, tone * lit);
    point(r - 0.21 / scale, -0.1, 0x302b22);
    point(r, 0.047, 0x403a30, 0.59);
    point(r + 0.17 / scale, lip * 0.68, 0x625b45);
    point(r + 0.32 / scale, lip, 0x888259);
    point(r + 0.57 / scale, lip + 0.06, 0x59683a);
    point(0.5 * (r + 1), crest, 0x4c5d39);
    point(1, 0.19 + 0.17 * crest, 0x4e603a);
    const outside = 1 + (2.32 + 0.29 * Math.cos(a * 17)) / scale;
    point(outside, groundAt(pond.x + dx * outside, pond.z + dz * outside) - 0.15, 0x546b41);
    for (let j = 0; j + 1 < rows; j++) {
      const k = rows * i + j, l = rows * ((i + 1) % count) + j;
      indices.push(k, l, k + 1, k + 1, l, l + 1);
    }
  }
  // Pruned evergreen crowns have a short flat skirt, broad shoulders and
  // small protruding sprays. Avoid a line of identical ellipsoids.
  const skirt = [[-0.21, 0.48, 0.21], [0.085, 0.75, 0.37], [0.26, 0.94, 0.64],
    [0.53, 1, 0.94], [0.77, 0.86, 1.07], [0.93, 0.52, 1.22], [0.98, 0.23, 1.16]];
  const sides = 18;
  function shrub(x: number, z: number, radius: number, h: number, ground: number) {
    const base = positions.length / 3;
    const green = Math.sin(x * 1.61) > 0.31 ? 0x43512a : 0x364827;
    for (let j = 0; j < skirt.length; j++) {
      const [up, width, light] = skirt[j];
      for (let i = 0; i < sides; i++) {
        const a = i * 2 * Math.PI / sides;
        const lobes = Math.sin(5 * a + x + j * 0.81) * Math.cos(3 * a - z + j * 2.08);
        const r = radius * width * (1 + 0.12 * lobes + 0.058 * Math.cos(a * 3 - x));
        vertex(x + r * Math.cos(a), ground + h * (up + 0.047 * lobes), z + 0.93 * r * Math.sin(a),
          green, light * (1 + 0.36 * lobes));
        const k = base + j * sides + i, l = base + j * sides + (i + 1) % sides;
        if (j + 1 < skirt.length) indices.push(k, k + sides, l, l, k + sides, l + sides);
        else indices.push(k, base + skirt.length * sides, l);
      }
    }
    vertex(x, ground + h, z, green, 1.13);
    // Small groups of leaf tips protrude at different angles from the
    // same nodes as the canopy. Keep the silhouette in world space.
    for (let j = 2; j < skirt.length; j++) {
      for (let i = 0; i < sides; i++) {
        const k = 3 * (base + j * sides + i);
        const px = positions[k], py = positions[k + 1], pz = positions[k + 2];
        const a = 2 * Math.PI * i / sides + 0.43 * Math.sin(k * 2.31);
        const spread = 0.089 + 0.039 * Math.sin(k * 2.31);
        const rise = 0.067 + 0.041 * Math.cos(k * 1.87);
        const rx = Math.cos(a), rz = Math.sin(a);
        const first = positions.length / 3;
        const light = (0.86 + 0.38 * Math.cos(x + k)) * skirt[j][2];
        sprays.push(k / 3, first);
        vertex(px - rx*0.054, py - 0.072, pz - rz*0.054, green, 0.52);
        vertex(px + rx*0.035 + rz*spread, py, pz + rz*0.035 - rx*spread, green, light);
        vertex(px + rx*0.083, py + rise, pz + rz*0.083, 0x677c32, light);
        vertex(px + rx*0.021 - rz*spread, py + 0.04, pz + rz*0.021 + rx*spread, green, 0.88);
        indices.push(first, first+1, first+2, first, first+2, first+3);
      }
    }
  }
  for (const { x, z, radius, height } of chaseShrubs) shrub(x, z, radius, height, groundAt(x, z));
  for (let i = 0; i < 60; i++) {
    const a = 2 * Math.PI * i / 60;
    const x = pond.x + pond.radiusX * Math.cos(a), z = pond.z + pond.radiusZ * Math.sin(a);
    // Keep some sight lines over the near bank. Group the lower growth
    // on the shoulders, leaving the service corridor clear.
    const patch = Math.sin(5 * a + 0.53) + 0.38 * Math.cos(12 * a);
    if (patch < -0.15 || (Math.sin(a) < -0.35 && patch < 0.52)) continue;
    shrub(x, z, 1.38 + 0.47 * Math.sin(i * 3.76), 0.72 + 0.58 * patch, 0.18);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // Thin leaves transmit light from the whole crown. Follow its local
  // normal so a steep leaf does not turn into a black fleck during a pan.
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < sprays.length; i += 2) {
    for (let j = 0; j < 4; j++) normal.copyAt(sprays[i + 1] + j, normal, sprays[i]);
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 });
  material.onBeforeCompile = shader => {
    centroidColors(shader);
    Object.assign(shader.uniforms, noise3DUniform(), { uWetness: uniforms.uWetness });
    shader.vertexShader = "centroid varying vec3 vBank;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvBank = position;");
    shader.fragmentShader = NOISE3D_GLSL + "centroid varying vec3 vBank; uniform float uWetness;\n"
      + shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        // Keep leaf clumps visible through the lens, but average the
        // smaller shoots within a pixel when the camera pulls back.
        vec2 growth = noise3(vBank * 0.87).rg - 0.5;
        float detail = 1.0 - smoothstep(0.018, 0.11, length(fwidth(vBank)));
        diffuseColor.rgb *= max(0.28, 1.0 + 1.91 * growth.x + 0.62 * growth.y * detail)
          * (1.0 - 0.31 * uWetness);
      `);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Infield earthwork and topiary";
  mesh.receiveShadow = true;
  return mesh;
}
