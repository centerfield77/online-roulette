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
  // small protruding sprays.
  const skirt = [[-0.28, 0.68, 0.21], [0.055, 0.93, 0.43], [0.24, 1.04, 0.76],
    [0.48, 1, 0.92], [0.74, 0.88, 1.10], [0.90, 0.68, 1.21], [0.98, 0.36, 1.16]];
  function branch(x: number, z: number, radius: number, h: number, ground: number, sides: number) {
    const base = positions.length / 3;
    const maturity = Math.sin(x * 1.61 + z);
    const green = maturity > 0.45 ? 0x53612b : maturity < -0.53 ? 0x324d33 : 0x40572c;
    // A main stem and two or three spreading limbs. Keep the same lobes
    // through successive rings so the recesses read as gaps between limbs.
    const lean = -0.18 * maturity;
    for (let j = 0; j < skirt.length; j++) {
      const [up, width, light] = skirt[j];
      for (let i = 0; i < sides; i++) {
        const a = i * 2 * Math.PI / sides;
        const limb = 0.66 * Math.sin(3 * a + x + up) + 0.34 * Math.cos(2 * a - z);
        const shoot = Math.sin(7 * a + x + j * 1.35);
        // Fan the oldest branches over the ground and keep a younger
        // upright tuft on the opposite shoulder of each crown.
        const fan = Math.cos(a) * maturity;
        const r = radius * width * (1 + 0.17 * limb + 0.05 * shoot);
        // The lower branch reaches beyond the upright leader. Carry a
        // continuous hollow up to the fork instead of pinching the root.
        const fork = 0.5 + 0.5 * Math.cos(3 * a + z * 1.39);
        const lift = up * (1 - 0.16 * fan + 0.14 * limb - 0.14 * fork) + 0.035 * shoot;
        const dx = r * Math.cos(a) * (1 + 0.12 * fan) + radius * lean * up;
        vertex(x + dx, ground + h * lift, z + 0.92 * r * Math.sin(a),
          green, light * (1 + 0.42 * limb + 0.17 * shoot - 0.25 * fork - 0.10 * fan));
        const k = base + j * sides + i, l = base + j * sides + (i + 1) % sides;
        if (j + 1 < skirt.length) indices.push(k, k + sides, l, l, k + sides, l + sides);
        else indices.push(k, base + skirt.length * sides, l);
      }
    }
    vertex(x + radius * lean, ground + h, z, green, 1.13);
    // Small groups of leaf tips protrude at different angles from the
    // same nodes as the canopy. Keep the silhouette in world space.
    for (let j = 1; j < skirt.length; j++) {
      for (let i = 0; i < sides; i++) {
        // The secondary branch needs fewer tips below the main canopy.
        if ((i + 5 * j) % (sides === 12 ? 6 : 2) === 0) continue;
        const k = 3 * (base + j * sides + i);
        const px = positions[k], py = positions[k + 1], pz = positions[k + 2];
        const a = 2 * Math.PI * i / sides + 0.43 * Math.sin(k * 2.31);
        const breadth = 0.17 + 0.084 * Math.sin(k * 2.31);
        const rise = 0.084 + 0.074 * Math.cos(k * 1.87);
        const out = j < 3 ? 0.33 : 0.14;
        const rx = Math.cos(a), rz = Math.sin(a);
        const first = positions.length / 3;
        const light = (0.86 + 0.38 * Math.cos(x + k)) * skirt[j][2];
        sprays.push(k / 3, first);
        vertex(px - rx*0.054, py - 0.072, pz - rz*0.054, green, 0.52);
        vertex(px + rx*0.035 + rz*breadth, py, pz + rz*0.035 - rx*breadth, green, light);
        vertex(px + rx*out, py + rise, pz + rz*out, maturity > 0 ? 0x738531 : 0x617638, light);
        vertex(px + rx*0.021 - rz*breadth, py + 0.04, pz + rz*0.021 + rx*breadth, green, 0.88);
        indices.push(first, first+1, first+2, first, first+2, first+3);
      }
    }
  }
  function shrub(x: number, z: number, radius: number, h: number, ground: number, spread: number) {
    // Split the original ring budget between the upright growth and a
    // lower branch. The latter overlaps the root but has its own crest.
    const side = Math.sign(Math.sin(x * 1.61 + z));
    const offset = side * radius * (spread - 1);
    branch(x - offset * 0.59, z, radius, h, ground, 12);
    branch(x + offset, z - 0.28 * radius, radius * 0.79, h * (0.56 + 0.15 * Math.cos(z + x)), ground, 8);
  }
  for (const { x, z, radius, height, spread } of chaseShrubs) shrub(x, z, radius, height, groundAt(x, z), spread);
  for (let i = 0; i < 60; i++) {
    const a = 2 * Math.PI * i / 60;
    const x = pond.x + pond.radiusX * Math.cos(a), z = pond.z + pond.radiusZ * Math.sin(a);
    // Keep some sight lines over the near bank. Group the lower growth
    // on the shoulders, leaving the service corridor clear.
    const patch = Math.sin(5 * a + 0.53) + 0.38 * Math.cos(12 * a);
    if (patch < -0.15 || (Math.sin(a) < -0.35 && patch < 0.52)) continue;
    // Mature crowns on the long banks run together along the shoreline.
    // Keep the narrower ends inside the earthwork by shortening the limbs.
    const spread = 1.04 + 0.76 * Math.sin(a) ** 2;
    const radius = 1.41 + 0.33 * Math.sin(i * 3.76);
    shrub(x, z, radius, 0.81 + 0.43 * patch, 0.01, spread);
    // The pond lip has its own geometry above the course shadow texture.
    // Bake the contact into the grass rings, excluding the cut by the water.
    for (let j = 0; j < count; j++) {
      for (let row = 4; row < rows; row++) {
        const k = 3 * (rows * j + row);
        const dx = (positions[k] - x) / spread, dz = positions[k + 2] - z;
        const distance = (dx * dx + dz * dz) / (radius * radius);
        if (distance > 2.9) continue;
        const shade = 0.28 + 0.72 * THREE.MathUtils.smoothstep(distance, 0.22, 2.9);
        colors[k] *= shade;
        colors[k + 1] *= shade;
        colors[k + 2] *= shade;
      }
    }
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
        // Cross the planted row obliquely. A single axis-aligned slice
        // repeats every metre along the bank in the tracking shot.
        vec2 row = mat2(0.83, 0.56, -0.56, 0.83) * vBank.xz;
        vec3 growth = noise3(vec3(row * vec2(0.53, 0.71), vBank.y * 1.14)).rgb - 0.5;
        float detail = 1.0 - smoothstep(0.018, 0.11, length(fwidth(vBank)));
        float exposed = smoothstep(-0.21, 0.34, growth.x - 0.51 * growth.z);
        diffuseColor.rgb *= mix(vec3(0.54, 0.64, 0.82), vec3(1.46, 1.32, 1.13), exposed)
          * (1.0 + 0.86 * growth.y * detail) * (1.0 - 0.24 * uWetness);
      `).replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor -= exposed * (0.12 + 0.27 * uWetness);
      `);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Infield earthwork and topiary";
  mesh.receiveShadow = true;
  return mesh;
}
