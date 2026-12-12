import * as THREE from "three";
import type { TrackSurface } from "../../../utils/raceCourse";
import { SHOE_GLSL } from "./hoofMarks";
import { NOISE_GLSL } from "./surfaceCommon";

// Each stamp is born at hoof height. Ballistic fragments use world units, so
// a telephoto lens magnifies the grit by exactly as much as the horse.
const ATTRIBUTES = /* glsl */ `
  attribute vec4 launch;
  attribute vec4 velocity;
  attribute vec3 particle;
  uniform float clock;
`;

// A fresh mark stays fixed at the toe-off point as the horse moves away.
// The same compact pool can store the direction instead of a velocity.
const PRINT_VERTEX = /* glsl */ `
  ${ATTRIBUTES}
  varying vec2 sole;
  varying vec3 printData;
  void main() {
    float age = max(0.0, clock - launch.w) / velocity.w;
    float fade = 1.0 - smoothstep(0.68, 1.0, age);
    // The shoe leaves a compact stamp and a longer torn edge at the heel.
    sole = position.xy * vec2(2.02, 1.46) - vec2(0.70, 0.0);
    printData = vec3(particle.x, particle.z, fade);
    vec2 along = velocity.xz;
    vec2 offset = mat2(along, vec2(along.y, -along.x)) * (sole * vec2(1.36, 1.0));
    vec3 center = launch.xyz + vec3(offset.x, 0.0, offset.y) * particle.y * step(age, 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(center, 1.0);
  }
`;

const PRINT_FRAGMENT = /* glsl */ `
  ${NOISE_GLSL}
  ${SHOE_GLSL}
  varying vec2 sole;
  varying vec3 printData;
  void main() {
    float grain = valueNoise(sole * 6.1 + 91.0 * printData.x) - 0.5;
    vec3 mark = shoeProfile(sole, grain);
    float tear = smoothstep(-2.66, -0.85, sole.x) * (1.0 - smoothstep(-0.98, -0.35, sole.x))
      * (1.0 - smoothstep(0.09, 0.87, abs(sole.y) + 0.47 * grain));
    float ink = mark.x * 0.61 + mark.y * 0.62 + mark.z * 0.19 + tear * (0.53 + 0.48 * grain);
    float opacity = min(0.88, ink) * printData.z * (1.0 - smoothstep(0.64, 2.1, length(fwidth(sole))));
    vec3 soil = mix(vec3(0.092, 0.048, 0.020), vec3(0.035, 0.023, 0.010), printData.y);
    vec3 rim = vec3(0.51, 0.36, 0.20) * (0.72 + grain);
    gl_FragColor = vec4(mix(soil * (1.0 + grain), rim, mark.z), opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Keep cut roots attached to a tumbling piece of turf. They use the same
// instanced draw as the soil, but collapse to a point for sand granules.
function fragmentShape() {
  const solid = new THREE.IcosahedronGeometry(1, 0);
  const vertices = Array.from(solid.getAttribute("position").array);
  const normals = Array.from(solid.getAttribute("normal").array);
  const root = new Array<number>(vertices.length / 3).fill(0);
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.39, z = Math.sin(i * 2.5) * 0.24;
    vertices.push(x - 0.13, 0.07, z - 0.11, x + 0.13, 0.07, z + 0.11, x + 0.41, 0.87 + z, z - 0.31);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    root.push(1, 1, 1);
  }
  solid.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  solid.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  solid.setAttribute("aRoot", new THREE.Float32BufferAttribute(root, 1));
  solid.deleteAttribute("uv");
  return solid;
}

const CLOD_VERTEX = /* glsl */ `
  ${ATTRIBUTES}
  attribute float aRoot;
  uniform vec3 sun;
  uniform float wet;
  varying float glint;
  varying float light;
  varying float crown;
  varying float turf;
  void main() {
    float t = max(0.0, clock - launch.w);
    if (t >= velocity.w) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // A loose fragment skips once. Heavy wet clods barely rebound.
    float hit = 2.0 * velocity.y / 9.81;
    float flight = min(t, hit);
    float afterHit = t - flight;
    float bounce = velocity.y * (0.21 - 0.16 * wet);
    float settle = smoothstep(hit, velocity.w, t);
    vec3 offset = velocity.xyz * (flight / (1.0 + 0.29 * flight) + 0.29 * afterHit);
    offset.y = flight * (velocity.y - 4.905 * flight)
      + max(0.0, afterHit * (bounce - 4.905 * afterHit)) - 0.025 * settle;
    float radius = particle.y * (1.0 - settle);
    float spin = particle.x * 6.28 + (flight + afterHit * 0.4) * (9.0 + particle.x * 16.0);
    mat2 rotate = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
    // Thin, ragged tufts of sod rather than identical spherical clumps.
    vec3 local = position * vec3(1.12 + particle.x * 0.67, 0.69 - particle.z * 0.25, 0.79);
    local *= 0.94 + 0.31 * sin(dot(position, vec3(4.6, 2.9, 3.5)) + 22.0 * particle.x);
    local.x += 0.24 * sin(dot(position, vec3(3.8, 8.2, 6.1)) + particle.x * 9.0);
    local = mix(local, position * particle.z, aRoot);
    local.xy = rotate * local.xy;
    local.xz = rotate * local.xz;
    vec3 n = normal;
    n.xy = rotate * n.xy;
    n.xz = rotate * n.xz;
    light = (0.46 + 0.77 * max(dot(n, sun), 0.0)) * (0.52 + particle.x * 0.89);
    turf = particle.z;
    crown = smoothstep(0.12, 0.81, position.y) * particle.z;
    // The small wet grains catch a short sky highlight in a mud splash.
    glint = wet * wet * (1.0 - particle.z) * smoothstep(0.66, 0.94, particle.x)
      * (0.03 + 0.26 * max(n.y, 0.0)) * (1.0 - settle);
    gl_Position = projectionMatrix * viewMatrix * vec4(launch.xyz + offset + local * radius, 1.0);
  }
`;
const CLOD_FRAGMENT = /* glsl */ `
  uniform vec3 earthColor;
  uniform vec3 sandColor;
  uniform vec3 grassColor;
  varying float glint;
  varying float light;
  varying float crown;
  varying float turf;
  void main() {
    gl_FragColor = vec4(mix(mix(sandColor, earthColor, turf), grassColor, crown) * light + glint, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const CLOUD_VERTEX = /* glsl */ `
  ${ATTRIBUTES}
  uniform vec3 sun;
  uniform float wet;
  varying vec2 field;
  varying float opacity;
  varying float backlight;
  varying float seed;
  void main() {
    float t = max(0.0, clock - launch.w);
    if (t >= velocity.w) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float age = clamp(t / velocity.w, 0.0, 1.0);
    // Fine, long-lived dust lifts through the wake of the horse. Coarser
    // grit moves quickly backwards, drops and disperses near the ground.
    float fine = smoothstep(0.72, 1.42, velocity.w);
    float friction = mix(2.80, 1.72, fine);
    float drag = (1.0 - exp(-friction * t)) / friction;
    vec3 center = launch.xyz + velocity.xyz * drag;
    center.y += mix(-0.34 * age * age, 0.20 * age, fine) - 0.52 * wet * age * age;
    float size = particle.y * (0.14 + 1.86 * pow(age, 0.72)) * (1.0 - 0.44 * wet);
    float yaw = particle.x * 6.28 + age * (0.42 + 0.51 * particle.x);
    vec4 mv = viewMatrix * vec4(center, 1.0);
    mv.xy += mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * position.xy * size;
    gl_Position = projectionMatrix * mv;
    field = uv * 2.0 - 1.0;
    seed = particle.x * 37.0 + 0.43 * age;
    opacity = smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.52) * particle.z;
    opacity *= 0.65 + 0.35 * smoothstep(7.0, 27.0, -mv.z);
    float forward = max(dot(normalize(center - cameraPosition), sun), 0.0);
    backlight = (0.76 + 0.23 * fine + 0.82 * forward * forward) * (1.0 - 0.18 * wet);
  }
`;
const CLOUD_FRAGMENT = /* glsl */ `
  ${NOISE_GLSL}
  uniform vec3 dustColor;
  varying vec2 field;
  varying float opacity;
  varying float backlight;
  varying float seed;
  void main() {
    float r = length(field);
    if (r >= 1.0 || opacity <= 0.0) discard;
    float wisps = 0.62 * valueNoise(field * 3.2 + seed) + 0.38 * valueNoise(field * 8.5 - seed);
    float density = (1.0 - smoothstep(0.04, 0.62 + wisps * 0.38, r)) * (0.18 + 0.82 * smoothstep(0.12, 0.79, wisps));
    gl_FragColor = vec4(dustColor * backlight * (0.87 + wisps * 0.23), opacity * density);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

class StampPool {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly launch: THREE.InstancedBufferAttribute;
  private readonly velocity: THREE.InstancedBufferAttribute;
  private readonly particle: THREE.InstancedBufferAttribute;
  private cursor = 0;
  private expiresAt = 0;

  constructor(shape: THREE.BufferGeometry, material: THREE.ShaderMaterial, private readonly capacity: number) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = shape.index;
    for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute);
    const attribute = (name: string, count: number) => {
      const data = new THREE.InstancedBufferAttribute(new Float32Array(capacity * count), count);
      data.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, data);
      return data;
    };
    this.launch = attribute("launch", 4);
    this.velocity = attribute("velocity", 4);
    this.particle = attribute("particle", 3);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.reset();
  }

  emit(t: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, appearance: number) {
    const i = this.cursor;
    this.launch.setXYZW(i, x, y, z, t);
    this.velocity.setXYZW(i, vx, vy, vz, life);
    this.particle.setXYZ(i, Math.random(), size, appearance);
    this.launch.needsUpdate = this.velocity.needsUpdate = this.particle.needsUpdate = true;
    this.mesh.geometry.instanceCount = Math.max(this.mesh.geometry.instanceCount, i + 1);
    this.mesh.visible = true;
    this.expiresAt = Math.max(this.expiresAt, t + life);
    this.cursor = (i + 1) % this.capacity;
  }

  update(time: number) {
    if (this.mesh.visible && time > this.expiresAt) this.reset();
  }

  reset() {
    this.expiresAt = 0;
    this.cursor = 0;
    this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export class HoofKickback {
  readonly points = new THREE.Group();
  readonly rate = 8.5;
  private readonly clock = { value: 0 };
  private readonly clods: StampPool;
  private readonly cloud: StampPool;
  private readonly prints: StampPool;
  private surface: TrackSurface = "turf";
  private readonly wet = { value: 0 };
  private readonly earthColor = new THREE.Color();
  private readonly sandColor = new THREE.Color();
  private readonly dustColor = new THREE.Color();
  private readonly wetEarth = new THREE.Color("#493b2b");

  constructor(sun: THREE.Vector3) {
    const shared = { clock: this.clock, sun: { value: sun.clone().normalize() } };
    this.clods = new StampPool(fragmentShape(), new THREE.ShaderMaterial({
      vertexShader: CLOD_VERTEX, fragmentShader: CLOD_FRAGMENT, side: THREE.DoubleSide,
      uniforms: { ...shared, wet: this.wet, earthColor: { value: this.earthColor }, sandColor: { value: this.sandColor }, grassColor: { value: new THREE.Color("#738244") } },
    }), 1152);
    this.cloud = new StampPool(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX, fragmentShader: CLOUD_FRAGMENT, transparent: true, depthWrite: false,
      uniforms: { ...shared, dustColor: { value: this.dustColor }, wet: this.wet },
    }), 384);
    this.prints = new StampPool(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: PRINT_VERTEX, fragmentShader: PRINT_FRAGMENT, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetUnits: -2, uniforms: shared,
    }), 384);
    this.prints.mesh.name = "hoof-impressions";
    this.clods.mesh.name = "hoof-fragments";
    this.cloud.mesh.name = "sand-plume";
    this.prints.mesh.renderOrder = -2;
    this.points.add(this.clods.mesh, this.cloud.mesh, this.prints.mesh);
    this.setStyle("turf", 0);
  }

  setStyle(surface: TrackSurface, wetness: number) {
    this.surface = surface;
    const wet = THREE.MathUtils.clamp(wetness, 0, 1);
    this.wet.value = wet;
    this.earthColor.set("#766044").lerp(this.wetEarth, wet);
    this.sandColor.set("#b49b76").lerp(this.wetEarth, wet);
    this.dustColor.set("#edd7af").lerp(this.wetEarth, wet * 0.70);
    this.reset();
  }

  emit(x: number, groundY: number, z: number, speed: number, dirX: number, dirZ: number, surface = this.surface) {
    const onGrass = surface === "turf";
    const wet = this.wet.value;
    const t = this.clock.value;
    const impulse = THREE.MathUtils.smoothstep(speed, 1.5, 15);
    const side = (Math.random() - 0.5) * 0.07;
    const atX = x - dirZ * side, atZ = z + dirX * side;
    this.prints.emit(t, atX, groundY + 0.007, atZ, dirX, 0, dirZ, 3.4, 0.077 + Math.random() * 0.018, onGrass ? 1 : 0);
    const pieces = onGrass ? 8 : 14;
    for (let i = 0; i < pieces; i++) {
      const throwback = speed * (0.09 + 0.31 * Math.random());
      const spread = (Math.random() - 0.5) * (onGrass ? 1.84 : 2.35);
      const lift = (0.83 + Math.random() * (onGrass ? 2.81 : 3.48)) * (0.39 + 0.61 * impulse);
      const radius = (onGrass ? 0.008 : 0.005) + Math.pow(Math.random(), 2) * (onGrass ? 0.032 : 0.019) * (1 + wet * 0.54);
      this.clods.emit(t, atX, groundY + 0.025, atZ, -dirX * throwback - dirZ * spread, lift,
        -dirZ * throwback + dirX * spread, 2 * lift / 9.81 + 0.19, radius, onGrass ? 1 : 0);
    }
    if (!onGrass) {
      // Dry sand hangs in the air. Wet grit produces a shorter splash
      // that settles close to the point of impact.
      const kick = speed * (0.16 + Math.random() * 0.13);
      const life = (0.57 + Math.random() * 0.21) * (1.0 - 0.46 * wet);
      this.cloud.emit(t, atX, groundY + 0.06, atZ, -dirX * kick, 0.89 + Math.random() * 0.86,
        -dirZ * kick, life, 0.56 + Math.random() * 0.38, (0.67 - 0.26 * wet) * (0.52 + 0.48 * impulse));
      const suspension = (1 - wet) * (1 - wet) * impulse;
      if (suspension > 0.04) {
        const drift = (Math.random() - 0.5) * 1.65;
        const lift = (1.39 + Math.random() * 1.32) * (1 - 0.5 * wet);
        this.cloud.emit(t, atX, groundY + 0.11, atZ, -dirX * kick * 0.64 - dirZ * drift, lift,
          -dirZ * kick * 0.64 + dirX * drift, (1.55 + Math.random() * 0.40) * (1 - 0.53 * wet),
          1.19 + Math.random() * 0.63, 0.49 * suspension);
      }
    }
  }

  update(dt: number) {
    this.clock.value += dt;
    this.clods.update(this.clock.value);
    this.cloud.update(this.clock.value);
    this.prints.update(this.clock.value);
  }

  reset() {
    this.clods.reset();
    this.cloud.reset();
    this.prints.reset();
    this.clock.value = 0;
  }

  dispose() {
    this.clods.dispose();
    this.cloud.dispose();
    this.prints.dispose();
  }
}
