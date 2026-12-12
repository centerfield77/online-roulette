import * as THREE from "three";
import { centroidColors } from "./centroidColors";
import { HEEL, TOE, SOLE_DEPTH } from "./hoofSupport";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";

// +X is forward. Depth is measured downwards from the fetlock. Rings run
// from the toe towards +Z. The skin covers the first ring at the coronet.
export function hoof() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], metal: number[] = [];
  const horn = new THREE.Color("#534438"), sole = new THREE.Color("#65513d");
  const plate = new THREE.Color("#aaa79d"), frog = new THREE.Color("#49392e");
  const vertex = (x: number, depth: number, z: number, tint: THREE.Color, value: number, region = 0) => {
    positions.push(x, -depth, z);
    colors.push(tint.r * value, tint.g * value, tint.b * value);
    metal.push(region);
  };
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, b, d, c);
  const sides = 36;
  // depth, toe, heel, half-width, ambient occlusion
  const rings = [
    [0.065, 0.080, -0.009, 0.038, 0.26], [0.083, 0.091, -0.013, 0.049, 0.38],
    [0.095, 0.098, -0.016, 0.053, 0.67], [0.103, 0.102, -0.018, 0.055, 0.93],
    [0.129, 0.116, -0.020, 0.060, 1], [0.159, 0.133, -0.019, 0.065, 0.85],
    [0.165, 0.132, -0.017, 0.064, 0.57], [0.166, 0.123, -0.014, 0.057, 0.47],
    [0.163, 0.105, -0.011, 0.044, 0.68], [0.156, 0.091, -0.006, 0.031, 0.97],
    [0.151, 0.078, 0.011, 0.018, 0.62],
  ];
  rings.forEach(([depth, toe, heel, width, ao], i) => {
    for (let j = 0; j < sides; j++) {
      const t = j * 2 * Math.PI / sides, c = Math.cos(t), s = Math.sin(t);
      const cleft = Math.max(0, -c) ** 32;
      const x = THREE.MathUtils.lerp(heel, toe, (1 + c) / 2) + 0.009 * cleft;
      const z = s * width * (1 + 0.06 * c);
      const grain = 1 + 0.13 * Math.sin(13 * t) + 0.11 * Math.cos(5 * t) + 0.08 * Math.sin(j * 5 + i * 3);
      vertex(x, depth - 0.006 * cleft, z, i < 7 ? horn : sole, ao * grain * (1 - 0.5 * cleft));
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      if (i) quad(a - sides, b - sides, a, b);
    }
  });
  const end = (rings.length - 1) * sides;
  for (let j = 1; j < sides - 1; j++) indices.push(0, j + 1, j, end, end + j, end + j + 1);

  // The V of the frog rises between the collateral grooves. The two
  // lobes at the heel converge into a single ridge towards the toe.
  const start = positions.length / 3;
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    for (let j = -4; j <= 4; j++) {
      const v = j / 4, ridge = (1 - v * v) * (1 - (1 - u) * Math.exp(-18 * v * v));
      const x = -0.012 + 0.094 * u + 0.008 * (1 - u) * Math.exp(-18 * v * v);
      const depth = 0.147 + 0.012 * (1 - u) + (0.011 + 0.007 * u) * ridge - 0.015 * u ** 12;
      vertex(x, depth, v * (0.029 - 0.026 * u), frog, 0.36 + 0.8 * ridge);
      const k = start + i * 9 + j + 4;
      if (i && j > -4) quad(k - 10, k - 1, k - 9, k);
    }
  }

  // Open aluminium plate with a bevel on both edges and a recessed
  // nail channel. Only the two bearing strips touch the track.
  const section = [
    [-0.002, 0.009, 0.33], [-0.002, 0.002, 0.65], [0, 0, 0.95],
    [0.004, 0, 0.86], [0.007, 0.003, 0.21], [0.009, 0.003, 0.23],
    [0.011, 0, 0.86], [0.015, 0, 0.79], [0.017, 0.002, 0.49], [0.017, 0.011, 0.24],
  ];
  const n = section.length, first = positions.length / 3;
  for (let i = -16; i <= 16; i++) {
    const run = Math.max(0, Math.abs(i) - 10) / 6;
    const angle = THREE.MathUtils.clamp(i, -10, 10) * Math.PI / 20;
    for (let j = 0; j < n; j++) {
      const [inset, lift, value] = section[j];
      const x = 0.051 + (TOE - 0.051 - inset) * Math.cos(angle) + (HEEL - 0.051) * run;
      const z = (0.060 - 0.022 * run ** 2 - inset) * Math.sin(angle);
      const nail = (j === 4 || j === 5) && [4, 7, 10, 13].includes(Math.abs(i));
      const k = positions.length / 3;
      vertex(x, SOLE_DEPTH - (nail ? 0.0004 : lift), z, plate, nail ? 1 : value * (0.89 + 0.13 * Math.cos(i * 4)), 1);
      if (i > -16 && j) quad(k - n - 1, k - 1, k - n, k);
    }
  }
  const last = positions.length / 3 - n;
  for (let j = 1; j < n - 1; j++) indices.push(first, first + j, first + j + 1, last, last + j + 1, last + j);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("plate", new THREE.Float32BufferAttribute(metal, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Keep all four hooves in one instanced draw. Grow the horn streaks down
// the tapered wall in hoof space so they stay put during breakover.
export function hoofMaterial(socks: number, sand: { value: THREE.Vector2 }) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56 });
  const varying = "centroid varying vec4 vHoof; varying float vStocking;\n";
  material.onBeforeCompile = shader => {
    centroidColors(shader);
    Object.assign(shader.uniforms, noise3DUniform(), { uSocks: { value: socks }, uSand: sand });
    shader.vertexShader = varying + "uniform float uSocks; attribute float plate;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
        vHoof = vec4(position, plate);
        vStocking = step(float(gl_InstanceID) + 0.5, uSocks);`);
    shader.fragmentShader = varying + "uniform vec2 uSand;\n" + NOISE3D_GLSL + shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 p = vHoof.xyz;
        float depth = -p.y;
        float detail = 1.0 - smoothstep(0.0008, 0.004, length(fwidth(p)));
        vec2 axis = (p.xz - vec2(0.041 + 0.23 * (depth - 0.08), 0.0)) / (0.66 + 3.7 * depth);
        float stria = noise3(vec3(axis * 13.5, depth * 0.92)).g - 0.5;
        vec4 grit = noise3(p * 9.1);
        float stain = noise3(p * 2.7).r;
        float bands = sin(770.0 * (depth + 0.059 * p.x) + 2.6 * stain);
        float wall = (1.0 - vHoof.w) * smoothstep(0.043, 0.055, length(axis));
        float mud = smoothstep(0.139, 0.177, depth + uSand.x * 0.041 + 0.058 * (stain - 0.5) + 0.014 * (grit.g - 0.5));
        float metal = vHoof.w * (1.0 - 0.58 * mud);
        diffuseColor.rgb *= 1.0 + wall * vStocking * vec3(0.87, 0.69, 0.41);
        diffuseColor.rgb *= 0.64 + 0.68 * stain
          + detail * (wall * (0.64 * stria + 0.071 * bands) + 0.48 * (grit.g - 0.5));
        vec3 dust = mix(vec3(0.29, 0.20, 0.12), vec3(0.062, 0.040, 0.027), uSand.y);
        vec3 soil = mix(vec3(0.091, 0.066, 0.036), dust, uSand.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, soil * (grit.g + 0.5), mud * 0.54);
      `)
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = 0.68 * metal;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor += 0.18 * mud - 0.21 * metal + 0.16 * (stain - 0.5);");
  };
  return material;
}
