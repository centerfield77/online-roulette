import * as THREE from "three";
import { centroidColors } from "./centroidColors";
import { HEEL, TOE, SOLE_DEPTH } from "./hoofSupport";
import { racingCoat } from "./horseCoat";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";

// +X is forward. Depth is measured downwards from the fetlock. Rings run
// from the toe towards +Z. The skin covers the first ring at the coronet.
export function hoof() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], metal: number[] = [];
  const horn = new THREE.Color("#49443e"), sole = new THREE.Color("#65513d");
  const plate = new THREE.Color("#cbc8ba"), frog = new THREE.Color("#49392e");
  const vertex = (x: number, depth: number, z: number, tint: THREE.Color, value: number, region = 0) => {
    positions.push(x, -depth, z);
    colors.push(tint.r * value, tint.g * value, tint.b * value);
    metal.push(region);
  };
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, b, d, c);
  const sides = 36;
  // depth, toe, heel, half-width, ambient occlusion
  const rings = [
    [0.065, 0.068,  0.007, 0.031, 0.28], [0.074, 0.084, -0.009, 0.041, 0.46],
    [0.081, 0.091, -0.015, 0.045, 0.62], [0.090, 0.096, -0.022, 0.049, 0.78],
    [0.098, 0.100, -0.026, 0.052, 0.86], [0.106, 0.104, -0.029, 0.054, 0.96],
    [0.119, 0.111, -0.028, 0.057, 1.00], [0.136, 0.121, -0.024, 0.061, 1.00],
    [0.155, 0.132, -0.021, 0.064, 0.90], [0.161, 0.133, -0.019, 0.065, 0.79],
    [0.165, 0.130, -0.017, 0.064, 0.60], [0.166, 0.123, -0.014, 0.057, 0.47],
    [0.163, 0.105, -0.011, 0.044, 0.68], [0.156, 0.091, -0.006, 0.031, 0.97],
    [0.151, 0.078, 0.011, 0.018, 0.62],
  ];
  rings.forEach(([depth, toe, heel, width, ao], i) => {
    for (let j = 0; j < sides; j++) {
      const t = j * 2 * Math.PI / sides, c = Math.cos(t), s = Math.sin(t);
      const cleft = Math.max(0, -c) ** 27;
      // Paired heel bulbs and a wider quarter merging into a rounded toe.
      const bulb = Math.exp(-(((depth - 0.110) / 0.026) ** 2));
      const x = THREE.MathUtils.lerp(heel, toe, (1 + c) / 2) + (0.009 + 0.007 * bulb) * cleft;
      const z = s * width * (1 + 0.018 * c + 0.34 * bulb * Math.max(0, -c) ** 5);
      const grain = 1 + 0.075 * Math.sin(7 * t) + 0.052 * Math.cos(5 * t);
      vertex(x, depth - 0.006 * cleft, z, i < 11 ? horn : sole, ao * grain * (1 - 0.5 * cleft));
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
      const z = (0.060 - 0.028 * run ** 2 - inset * (1 - 0.30 * run ** 2)) * Math.sin(angle);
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
export function hoofMaterial(socks: number, sand: { value: THREE.Vector2 }, sweat: { value: number }, seed: number) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56 });
  const coat = racingCoat(seed);
  const hair = new THREE.Color(coat.body);
  if (coat.darkPoints) hair.multiply(new THREE.Color(0.24, 0.29, 0.34));
  const varying = "centroid varying vec4 vHoof; varying float vStocking, vPigment;\n";
  material.onBeforeCompile = shader => {
    centroidColors(shader);
    Object.assign(shader.uniforms, noise3DUniform(), {
      uSocks: { value: socks }, uSand: sand, uSweat: sweat, uHair: { value: hair }, uPigment: { value: (seed * 0.618034) % 1 },
    });
    shader.vertexShader = varying + "uniform float uSocks, uPigment; attribute float plate;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
        vHoof = vec4(position, plate);
        vPigment = fract(uPigment + 0.382 * float(gl_InstanceID));
        vStocking = step(float(gl_InstanceID) + 0.5, uSocks);`);
    shader.fragmentShader = varying + "uniform vec2 uSand; uniform float uSweat; uniform vec3 uHair;\n" + NOISE3D_GLSL + shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 p = vHoof.xyz;
        float depth = -p.y;
        float detail = 1.0 - smoothstep(0.0008, 0.004, length(fwidth(p)));
        vec2 axis = (p.xz - vec2(0.037 + 0.32 * (depth - 0.097), 0.0)) / (0.72 + 2.9 * depth);
        vec4 fibers = noise3(vec3(axis * 17.6, depth * 0.89) + vPigment);
        vec4 vein = noise3(vec3(axis * 4.9, depth * 0.62) + vPigment);
        vec4 grit = noise3(p * 13.1 + vPigment);
        float stain = noise3(p * 3.8 + vPigment).r;
        float wall = (1.0 - vHoof.w) * smoothstep(0.037, 0.050, length(axis));
        // The hairline descends behind the quarters. Vary its fringe along
        // the same fibres that run down the wall, fading subpixel detail.
        float line = depth + 0.26 * p.x - 0.109 + 0.010 * (vein.g - 0.5)
          + detail * (0.013 * (fibers.g - 0.5) + 0.003 * (grit.g - 0.5));
        float fringe = 1.0 - smoothstep(-0.005, 0.003, line);
        float rim = 1.0 - smoothstep(0.002, 0.016, abs(line));
        float mud = smoothstep(0.139, 0.177, depth + uSand.x * 0.041 + 0.058 * (stain - 0.5) + 0.014 * (grit.g - 0.5));
        float metal = vHoof.w * (1.0 - 0.58 * mud);
        float stria = 0.76 * (vein.g - 0.5) + detail * 1.24 * (fibers.g - 0.5);
        diffuseColor.rgb *= 1.0 + wall * (vStocking * vec3(1.31, 0.83, 0.37)
          + 0.42 * (vPigment - 0.5) + 0.65 * (vein.r - 0.5));
        diffuseColor.rgb *= max(0.24, 0.60 + 0.8 * stain + wall * stria + detail * 0.58 * (grit.g - 0.5));
        // The fringe is the last few millimetres of the same white marking,
        // darkening towards the heel on the same stride as the pastern.
        vec3 white = mix(vec3(0.69, 0.66, 0.60), vec3(0.52, 0.435, 0.339), uSweat);
        vec3 hair = mix(uHair, white, vStocking);
        float highlight = 0.78 - 0.29 * rim + 0.27 * stria + 0.28 * (grit.r - 0.5);
        highlight *= 1.0 - vStocking * 0.33 * (1.0 - smoothstep(-0.034, 0.047, p.x));
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.43 * rim), hair * max(0.12, highlight), fringe);
        // Flattened nail ends on both quarters, with the darker seat below.
        float nailX = abs(mod(p.x - 0.033 + 0.15 * (depth - 0.141), 0.020) - 0.010);
        float nailY = depth - 0.141 + 0.083 * (p.x - 0.071) + 0.003 * (stain - 0.5);
        float nail = max(nailX * 0.76, abs(nailY));
        float seat = wall * step(0.033, p.x) * step(p.x, 0.113) * detail;
        float clinch = seat * (1.0 - smoothstep(0.0007, 0.0020, nail));
        diffuseColor.rgb *= 1.0 - 0.76 * seat * (1.0 - smoothstep(0.002, 0.004, nail));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.31, 0.28) * (1.0 - 250.0 * nailY), clinch);
        metal += 0.72 * clinch;
        vec3 dust = mix(vec3(0.29, 0.20, 0.12), vec3(0.062, 0.040, 0.027), uSand.y);
        vec3 soil = mix(vec3(0.091, 0.066, 0.036), dust, uSand.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, soil * (grit.g + 0.5), mud * 0.54);
      `)
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = 0.68 * metal;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor += 0.18 * mud - 0.24 * metal + 0.15 * (stain - 0.5) + 0.13 * fringe + 0.11 * wall * stria;");
  };
  return material;
}
