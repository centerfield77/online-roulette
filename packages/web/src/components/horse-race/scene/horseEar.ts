import * as THREE from "three";
import { centroidColors } from "./centroidColors";

const { smoothstep } = THREE.MathUtils;
const rows = 24, sides = 40;

function section(t: number, u: number, front: boolean) {
  const span = Math.sin(Math.PI * t), open = smoothstep(t, 0.13, 0.46);
  const width = 0.029 * (1 - t) + 0.023 * span ** 0.84 + 0.006 * Math.sqrt(1 - t);
  const arch = 0.53 * (1 - t) + 0.78 * span ** 0.75;
  const bowl = Math.sqrt(Math.max(0, 1 - u * u));
  const rim = Math.exp(-(((Math.abs(u) - 0.83) / 0.145) ** 2));
  // A muscular tube at the poll opens into a thin, rolled leaf. Both
  // faces follow the same curve. They meet at the margins and apex.
  const fold = open * (0.008 * rim - 0.029 * bowl * bowl);
  const wall = bowl * (0.027 - open * (0.022 - 0.002 * rim));
  const keel = Math.exp(-(((u + 0.17 - 0.38 * t) / 0.25) ** 2));
  const spine = front ? 0 : 0.008 * keel * bowl * open;
  const x = -0.017 * t * t + 0.011 * span + 0.009 * u * span
    + arch * (fold + (front ? wall : -wall) - spine);
  const z = width * u + 0.008 * t * t - 0.008 * span;
  return { x, y: 0.211 * t - 0.041, z, rim, keel, open };
}

/** One continuous cartilage shell and the hairs rooted in it. Feed the
 * existing two ear instances so all detail follows their swivel. */
export function earShell(coat: string) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], index: number[] = [];
  const base = new THREE.Color(coat), dark = new THREE.Color("#160f12"), c = new THREE.Color();
  const hair = new THREE.Color("#b5987b"), lining = new THREE.Color("#43272a");
  const add = (x: number, y: number, z: number, u: number, t: number) => {
    positions.push(x, y, z);
    uv.push(u, t);
    colors.push(c.r, c.g, c.b);
  };
  for (let row = 0; row < rows; row++) {
    const t = row / rows, tip = smoothstep(t, 0.57, 0.95);
    const shade = 0.78 + 0.22 * smoothstep(t, 0.11, 0.46);
    for (let col = 0; col < sides; col++) {
      const angle = col * Math.PI * 2 / sides;
      const u = Math.sin(angle), front = Math.cos(angle) > 0;
      const { x, y, z, rim, keel, open } = section(t, u, front);
      const edge = smoothstep(Math.abs(u), 0.65, 0.98);
      c.copy(base);
      if (front) {
        const hollow = open * (1 - smoothstep(Math.abs(u), 0.31, 0.82));
        c.lerp(lining, 0.57 * hollow).lerp(dark, 0.82 * hollow);
        c.lerp(hair, 0.13 * rim * open * (1 - tip));
      } else {
        c.multiplyScalar(0.69 + 0.35 * keel - 0.23 * rim);
      }
      c.lerp(dark, (0.87 * edge + (1 - edge) * 0.94 * tip) * smoothstep(t, 0.10, 0.35));
      c.multiplyScalar(shade);
      add(x, y, z, u, t);
      const a = row * sides + col, next = row * sides + (col + 1) % sides;
      if (row < rows - 1) index.push(a, a + sides, next, next, a + sides, next + sides);
      else index.push(a, rows * sides, next);
      if (row === 0) index.push(a, next, rows * sides + 1);
    }
  }
  c.copy(dark);
  add(-0.017, 0.17, 0.008, 0, 1);
  add(0, -0.045, 0, 0, 0);

  // Hair follows the rim for a few millimetres before curling across
  // the cup. A shorter fringe catches the sun on the back silhouette.
  let seed = 82;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (const side of [-1, 1]) for (let i = 0; i < 116; i++) {
    const inner = i < 76, t = 0.22 + 0.69 * rand();
    const u = side * (inner ? 0.59 + 0.22 * rand() : 0.95 + 0.045 * rand());
    const length = (inner ? 0.014 + 0.022 * rand() : 0.005 + 0.008 * rand()) * (1 - t * t);
    const splay = inner ? -0.25 - 0.42 * rand() : 0.16 + 0.18 * rand();
    const width = (inner ? 0.00054 : 0.00031) * (0.7 + rand() * 0.6);
    const at = positions.length / 3, pale = rand() ** 2;
    c.copy(inner ? lining : base).lerp(dark, 0.53);
    for (const step of [0, 0.52, 1]) {
      const v = t + step * length / 0.211;
      const drift = section(v, u, inner);
      const x = drift.x + (inner ? 1 : -1) * length * step * (0.33 - 0.26 * step);
      const z = drift.z + side * length * splay * step;
      c.lerp(hair, step * (0.16 + 0.32 * pale) * (inner ? 1 : 0.6));
      if (step === 1) add(x, drift.y, z, u, v);
      else {
        const w = width * (1 - step);
        add(x - w, drift.y, z - w, u, v);
        add(x + w, drift.y, z + w, u, v);
      }
    }
    index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3, at + 2, at + 4, at + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function earMaterial(fur: THREE.IUniform<THREE.DataTexture>) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    centroidColors(shader);
    shader.uniforms.uEarFur = fur;
    const varying = "centroid varying vec2 vPinna;\nvarying vec3 vEarAxis;\n";
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vPinna = uv;
      vEarAxis = normalize(mat3(modelViewMatrix) * instanceMatrix[1].xyz);
    `);
    shader.fragmentShader = varying + "uniform sampler2D uEarFur;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 earUV = vec2(vPinna.y + 0.07 * vPinna.x * vPinna.x,
          0.32 * vPinna.x + 0.048 * sin(vPinna.y * 5.0));
        vec2 down = texture2D(uEarFur, earUV).rg - 0.5;
        down += 0.62 * (texture2D(uEarFur, earUV * 0.41 + 0.36).rg - 0.5);
        diffuseColor.rgb *= 1.0 + 0.68 * down.g + 0.22 * down.r;
      `).replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        normal = normalize(normal + 0.35 * down.r * cross(normal, vEarAxis));
      `).replace("#include <opaque_fragment>", `
        vec3 earEye = normalize(vViewPosition);
        float grazing = pow(1.0 - clamp(dot(normal, earEye), 0.0, 1.0), 3.0);
        float edge = smoothstep(0.71, 0.99, abs(vPinna.x));
        float thin = smoothstep(0.24, 0.63, vPinna.y) * (0.24 + 0.76 * edge);
        float fuzz = grazing * (0.81 + down.g) * smoothstep(0.11, 0.49, vPinna.y);
        outgoingLight += vec3(0.021, 0.018, 0.016) * fuzz;
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = directionalLights[0].direction;
          float through = smoothstep(0.03, 0.84, -dot(normal, sun)) * thin;
          float forward = max(0.0, -dot(earEye, sun));
          outgoingLight += directionalLights[0].color * (vec3(0.037, 0.010, 0.005) * through
            + vec3(0.022, 0.017, 0.012) * forward * fuzz);
        #endif
        #include <opaque_fragment>
      `);
  };
  return material;
}
