import * as THREE from "three";
import { NECK_SECTIONS } from "./horseAnatomy";

/** The long axis of each lock follows the hair texture. Recover it
 * after morphing so the travelling highlights follow the bend. */
export function groomedMane(color: string, body: string, map: THREE.Texture) {
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color).lerp(new THREE.Color(body), 0.18).multiplyScalar(1.48),
    vertexColors: true, roughness: 0.67, specularIntensity: 0.24,
    sheen: 0.26, sheenRoughness: 0.75,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color("#8b776b"), 0.48),
    map, alphaTest: 0.23, alphaToCoverage: true, side: THREE.DoubleSide,
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      #if NUM_DIR_LIGHTS > 0
        vec3 axis = dFdx(vViewPosition) * dFdy(vMapUv.x) - dFdy(vViewPosition) * dFdx(vMapUv.x);
        axis *= inversesqrt(max(dot(axis, axis), 1e-19));
        vec3 halfVector = normalize(directionalLights[0].direction + normalize(vViewPosition));
        float along = dot(axis, halfVector);
        float shine = pow(clamp(1.0 - along * along, 0.0, 1.0), 15.0);
        float value = dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.001);
        outgoingLight += directionalLights[0].color * (0.004 + 0.018 * smoothstep(0.015, 0.2, value))
          * shine * sampledDiffuseColor.r * (0.32 + 0.68 * vColor.r);
      #endif
      #include <opaque_fragment>
    `);
  };
  return material;
}

// Lay root-to-tip ribbons over the crest, with a few narrower guard hairs
// above the falling locks. Use the same texture as the tail, one strip per
// lock. The four relative shapes are draft, two phases of a travelling wave
// and crosswind. Three applies them in the shadow pass as well.
function locks(seed: number, forelock: boolean) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const draft: number[] = [], waveA: number[] = [], waveB: number[] = [], wind: number[] = [];
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  function layer(side: number, count: number, wisps: boolean, under = false) {
    const steps = under ? 5 : wisps ? 6 : 8, columns = wisps || under ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.20 + 0.60 * random()) / count, span = Math.sin(u * Math.PI);
      const base = positions.length / 3;
      const poll = forelock ? 0 : THREE.MathUtils.smoothstep(u, 0.84, 1);
      const width = (forelock ? 0.12 : 1.12) * (wisps ? 0.14 : under ? 3.24 : 2.30) / count * (0.74 + random() * 0.53) * (1 - 0.47 * poll);
      const twist = (random() - 0.5) * (wisps ? 1.82 : 1.03);
      const uvStart = 0.91 * random();
      const length = (under ? 0.77 : 1) * (0.81 + 0.36 * random() + 0.10 * Math.sin(u * 41.8 + side));
      const curl = (random() - 0.5) * (wisps ? 0.052 : 0.037);
      const phase = 18.9 * u + 1.38 * random() + 0.83 * side;
      const tint = (0.76 + 0.78 * random()) * (wisps ? 1.82 : 1);
      const envelope = (0.39 + 0.58 * Math.sqrt(span) + 0.17 * u * u) * (1 - 0.22 * poll);
      const loose = (wisps ? 0.24 + 0.76 * random() : 0.2 * random()) * (0.62 + 0.68 * u);
      // A lock of the same length wraps farther around the narrow poll.
      const fall = (side > 0 ? 1.09 : 0.97) * (0.81 + 0.85 * u) - 0.38 * loose;
      const sweep = (under ? 0.069 : 0.113) + 0.079 * random() + 0.026 * Math.sin(19 * u);
      for (let j = 0; j <= steps; j++) {
        const t = j / steps, arch = Math.sin(Math.PI * t);
        const free = t * t * envelope * length;
        const flutter = free * (wisps ? 1.38 : 0.76);
        for (let k = 0; k <= columns; k++) {
          const edge = k / columns - 0.5;
          const across = edge * width * (1 - 0.972 * t * t);
          const ridge = (1 - (2 * edge) ** 2) * arch * 0.006 + across * twist * t;
          const ripple = curl * Math.sin(7.8 * t + phase) * t;
          if (forelock) {
            // The roots start between the ears. The centre parts over the
            // browband and separates into curled tips above the eyes.
            const x = -0.018 + t * (0.176 + 0.058 * span) * length + 0.32 * ripple;
            const z = (u - 0.5) * (0.063 + 0.059 * t) + across + 0.011 * t + curl * t * arch + 0.64 * ripple;
            const y = 0.132 + 0.040 * t + 0.070 * arch - 1.7 * z * z + ridge + 0.29 * ripple;
            positions.push(x, y + (wisps ? 0.021 : 0.009) * free, z);
            draft.push(-0.026 * free, 0.017 * free, -0.016 * free);
          } else {
            // Sweep backwards along the neck and let the lower layer wrap
            // around the changing cross section instead of hanging in air.
            const x = -0.118 + 1.069 * u + across - (sweep - 0.078 * u) * envelope * t * length + curl * arch + ripple * 0.36;
            let index = 1;
            while (index < NECK_SECTIONS.length - 1 && x > NECK_SECTIONS[index][0]) index++;
            const a = NECK_SECTIONS[index - 1], b = NECK_SECTIONS[index];
            const f = THREE.MathUtils.clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
            const top = THREE.MathUtils.lerp(a[1], b[1], f);
            const half = (top - THREE.MathUtils.lerp(a[2], b[2], f)) * 0.5;
            const radius = THREE.MathUtils.lerp(a[3], b[3], f);
            const angle = fall * t * envelope * length;
            const lift = 0.002 + arch * ((under ? 0.029 : 0.051) + 0.013 * loose) * envelope + ridge + 0.38 * ripple;
            // Nest the last roots in the narrowing poll, including the
            // coarser silhouette while the detailed skin is loading.
            positions.push(x, top - 0.017 * poll * (1 - t) - half * (1 - Math.cos(angle)) + lift + 0.019 * loose * free,
              side * ((radius + 0.041) * Math.sin(angle) + t * 0.016 + ridge + 0.38 * ripple));
            draft.push(-(0.080 + 0.048 * loose) * free, (0.038 + 0.026 * loose) * free, -0.002 * side * free);
          }
          const sway = flutter * (forelock ? 0.48 : 1);
          const wave = phase - 2.88 * t;
          const tilt = Math.sin(wave) * sway, roll = Math.cos(wave) * sway;
          waveA.push(0.024 * tilt, 0.031 * tilt, 0.020 * roll);
          waveB.push(0.024 * roll, 0.031 * roll, -0.020 * tilt);
          wind.push(0, 0.008 * side * free, (forelock ? 0.022 : 0.037) * free);
          const light = (under ? 0.68 : 1) * tint * (0.47 + 0.87 * t + 0.36 * arch) * (1 - 0.61 * edge * edge);
          colors.push(light, light * 0.98, light * 0.95);
          uvs.push(uvStart + k / columns * (wisps ? 0.009 : 0.045) + 0.004 * Math.sin(4.2 * t + phase), 1 - t);
          if (j < steps && k < columns) {
            const p = base + j * (columns + 1) + k, q = p + columns + 1;
            if (side > 0) indices.push(p, q, p + 1, p + 1, q, q + 1);
            else indices.push(p, p + 1, q, p + 1, q + 1, q);
          }
        }
      }
    }
  }
  for (const side of forelock ? [1] : [-1, 1]) {
    if (!forelock) layer(side, 26, false, true);
    layer(side, forelock ? 23 : 53, false);
    layer(side, forelock ? 28 : 71, true);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [draft, waveA, waveB, wind].map(a => new THREE.Float32BufferAttribute(a, 3));
  return g;
}

export class HorseMane {
  readonly crest: THREE.Mesh;
  readonly forelock: THREE.Mesh;
  private readonly offset: number;
  private draft = 0;
  private crosswind = 0;
  private pressure = 0;

  constructor(seed: number, material: THREE.MeshPhysicalMaterial) {
    this.offset = (seed % 179) * 0.002 - 0.18;
    this.crest = new THREE.Mesh(locks(seed, false), material);
    this.forelock = new THREE.Mesh(locks(seed ^ 0x2bc15, true), material);
    this.crest.name = "Mane";
    this.forelock.name = "Forelock";
    for (const part of [this.crest, this.forelock]) part.castShadow = part.receiveShadow = true;
  }

  setWind(world: THREE.Vector3, yaw: number) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    this.draft = world.x * cos - world.z * sin;
    this.crosswind = world.x * sin + world.z * cos;
  }

  update(dt: number, speed: number, phase: number, time: number, cut: boolean) {
    const pressure = THREE.MathUtils.smoothstep(speed - this.draft, 0, 18);
    this.pressure = cut ? pressure : THREE.MathUtils.damp(this.pressure, pressure, 10, dt);
    // There are two nods per walking stride, one per gallop stride. Delay
    // the loose tips slightly behind the neck and pick up crosswind gusts.
    const walk = THREE.MathUtils.smoothstep(speed, 0.05, 1.5);
    const gallop = THREE.MathUtils.smoothstep(speed, 2, 7);
    // Blend the waves, not the unbounded stride counters. Accelerating
    // after a long walk must not spin through all the elapsed strides.
    const idle = 1 - walk, doubleBeat = walk * (1 - gallop), run = walk * gallop;
    const sin = idle * Math.sin(time * 1.8) + doubleBeat * Math.sin(phase * 2) + run * Math.sin(phase);
    const cos = idle * Math.cos(time * 1.8) + doubleBeat * Math.cos(phase * 2) + run * Math.cos(phase);
    const amplitude = 0.10 + 0.21 * walk + 0.61 * this.pressure;
    const wind = Math.tanh(this.crosswind * 0.16);
    this.pose(this.crest, sin, cos, 0.73, amplitude, wind);
    this.pose(this.forelock, sin, cos, 0.42, amplitude, wind);
  }

  private pose(part: THREE.Mesh, sin: number, cos: number, delay: number, amplitude: number, wind: number) {
    const weights = part.morphTargetInfluences!;
    const s = Math.sin(this.offset - delay), c = Math.cos(this.offset - delay);
    weights[0] = this.pressure;
    weights[1] = (sin * c + cos * s) * amplitude;
    weights[2] = (cos * c - sin * s) * amplitude;
    weights[3] = wind;
  }
}
