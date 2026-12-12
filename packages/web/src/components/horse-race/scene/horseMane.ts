import * as THREE from "three";
import { NECK_SECTIONS } from "./horseAnatomy";

// Lay root-to-tip ribbons over the crest, with a few narrower guard hairs
// above the falling locks. Use the same texture as the tail, one strip per
// lock. The four relative shapes are draft, two phases of a travelling wave
// and crosswind. Three applies them in the shadow pass as well.
function locks(seed: number, forelock: boolean) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const draft: number[] = [], waveA: number[] = [], waveB: number[] = [], wind: number[] = [];
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  function layer(side: number, count: number, wisps: boolean) {
    const steps = 7, columns = wisps ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.20 + 0.60 * random()) / count, span = Math.sin(u * Math.PI);
      const base = positions.length / 3;
      const width = (forelock ? 0.13 : 1.12) * (wisps ? 0.20 : 2.48) / count;
      const uvStart = 0.91 * random();
      const length = 0.90 + 0.16 * random() + 0.085 * Math.sin(u * 53.1 + side);
      const curl = (random() - 0.5) * (wisps ? 0.028 : 0.018);
      const phase = 13.2 * u + 1.15 * random() + 0.73 * side;
      const tint = (0.77 + 0.53 * random()) * (wisps ? 1.38 : 1);
      const envelope = 0.39 + 0.58 * Math.sqrt(span) + 0.17 * u * u;
      const loose = (wisps ? 0.24 + 0.76 * random() : 0.2 * random()) * (0.62 + 0.68 * u);
      // A lock of the same length wraps farther around the narrow poll.
      const fall = (side > 0 ? 1.12 : 1.01) * (0.66 + 1.04 * u) - 0.47 * loose;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps, arch = Math.sin(Math.PI * t);
        const free = t * t * envelope * length;
        const flutter = free * (wisps ? 1.38 : 0.76);
        for (let k = 0; k <= columns; k++) {
          const edge = k / columns - 0.5;
          const across = edge * width * (1 - (wisps ? 0.77 : 0.61) * t * t);
          const ridge = (1 - Math.abs(2 * edge)) * arch * 0.004;
          if (forelock) {
            // The roots start between the ears. The centre parts over the
            // browband and separates into curled tips above the eyes.
            const x = -0.073 + t * (0.17 + 0.063 * span) * length;
            const z = (u - 0.5) * (0.063 + 0.059 * t) + across + 0.026 * t + curl * t * arch;
            const y = 0.124 + 0.026 * t + 0.058 * arch - 1.7 * z * z + ridge;
            positions.push(x, y + (wisps ? 0.021 : 0.009) * free, z);
            draft.push(-0.014 * free, 0.015 * free, -0.012 * free);
          } else {
            // Sweep backwards along the neck and let the lower layer wrap
            // around the changing cross section instead of hanging in air.
            const x = -0.111 + 1.071 * u + across - (0.175 - 0.115 * u) * envelope * t * length + curl * arch;
            let index = 1;
            while (index < NECK_SECTIONS.length - 1 && x > NECK_SECTIONS[index][0]) index++;
            const a = NECK_SECTIONS[index - 1], b = NECK_SECTIONS[index];
            const f = THREE.MathUtils.clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
            const top = THREE.MathUtils.lerp(a[1], b[1], f);
            const half = (top - THREE.MathUtils.lerp(a[2], b[2], f)) * 0.5;
            const radius = THREE.MathUtils.lerp(a[3], b[3], f);
            const angle = fall * t * envelope * length;
            const lift = 0.014 + arch * (0.051 + 0.019 * loose) * envelope + ridge;
            positions.push(x, top - half * (1 - Math.cos(angle)) + lift + 0.022 * loose * free,
              side * ((radius + 0.014) * Math.sin(angle) + t * 0.012 + ridge));
            draft.push(-(0.059 + 0.045 * loose) * free, (0.047 + 0.046 * loose) * free, -0.017 * side * free);
          }
          const sway = flutter * (forelock ? 0.48 : 1);
          const wave = phase - 1.27 * t;
          const tilt = Math.sin(wave) * sway, roll = Math.cos(wave) * sway;
          waveA.push(0.014 * tilt, 0.036 * tilt, 0.015 * roll);
          waveB.push(0.014 * roll, 0.036 * roll, -0.015 * tilt);
          wind.push(0, 0.008 * side * free, (forelock ? 0.022 : 0.037) * free);
          const light = tint * (0.54 + 0.72 * t + 0.29 * arch);
          colors.push(light, light * 0.98, light * 0.95);
          uvs.push(uvStart + k / columns * (wisps ? 0.013 : 0.048), 1 - t);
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
    layer(side, forelock ? 14 : 34, false);
    layer(side, forelock ? 9 : 41, true);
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
