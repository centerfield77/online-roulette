import * as THREE from "three";
import type { CrowdUniforms } from "./stands";
import type { PaddockViewer } from "./paddockGallery";
import { createSceneryShade } from "./sceneryShade";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";

type Ring = [x: number, y: number, z: number, width: number, depth: number, shade?: number];
const outfits = ["camera", "parka", "cap", "coat", "paper", "hood"] as const;
type Outfit = typeof outfits[number];

// Coordinates in the shared 1024 x 2048 spectator atlas: eye centre, half
// width of the cheeks and the distance from the eyes to the chin, in pixels.
const portraits = [
  [132, 45, 34, 43], [391, 46, 30, 41], [642, 48, 32, 43], [892, 49, 33, 39],
  [138, 554, 29, 41], [384, 555, 30, 44], [657, 565, 33, 43], [904, 561, 29, 40],
] as const;
// Front panels on the same atlas, below any hands, newspapers and cameras.
// x centre, y top, width, height and luminance compensation for each fabric.
export const jacketPanels = [
  [390, 182, 121, 102, 26], [643, 222, 127, 84, 14],
  [129, 680, 99, 192, 6.7], [895, 715, 119, 160, 4.5],
  [649, 717, 129, 63, 1.65],
] as const;

// Both the high shot from behind and the long lens from the infield see this row.
export function spectatorGeometry(style: Outfit | "cheer" | "clap", detailed = false) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const surface: number[] = [], lift: number[] = [];
  const tint = new THREE.Color();
  // Per-vertex fabric categories let instances change coats and trousers
  // independently without multiplying the number of draw calls.
  function form(color: string, part: number, sides: number, ...rings: Ring[]) {
    tint.set(color);
    const start = positions.length / 3;
    for (const [x, y, z, width, depth, shade = 1] of rings) {
      for (let i = 0; i < sides; i++) {
        const a = i * 2 * Math.PI / sides;
        const front = Math.sin(a);
        const nose = part === 3 && front > 0.99 ? (detailed ? 0.014 : 0.021) * Math.max(0, 1 - Math.abs(y - 1.563) / 0.049) : 0;
        positions.push(x + Math.cos(a) * width, y, z + front * depth + nose);
        surface.push(Math.cos(a), (1.595 - y) / 0.101, front, part);
        colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
        lift.push(0, 0, 0);
      }
    }
    for (let ring = 0; ring < rings.length - 1; ring++) {
      for (let i = 0; i < sides; i++) {
        const a = start + ring * sides + i, b = start + ring * sides + (i + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    // The trouser cuffs meet the shoes and the waist is under the coat.
    if (part === 2) return;
    const last = start + (rings.length - 1) * sides;
    for (let k = 1; k < sides - 1; k++) {
      if (part !== 7) indices.push(start, start + k, start + k + 1);
      indices.push(last, last + k + 1, last + k);
    }
  }
  const long = style === "coat", camera = style === "camera";
  const lean = camera ? 0.095 : style === "paper" ? 0.093 : style === "cap" ? 0.068 : 0.025;
  const feet = long ? 0.079 : 0.118;
  for (const side of [-1, 1]) {
    const x = side * feet, step = side * (camera ? 0.107 : 0.053);
    form("#26232a", 0, 6, [x,0.01,step+0.049,0.058,0.132], [x,0.067,step+0.049,0.061,0.138],
      [x,0.13,step,0.051,0.064]);
    form("#ffffff", 2, 6, [x,0.094,step,0.069,0.088,0.48], [x,0.146,step,0.081,0.095],
      [x,0.48,step*0.45+0.059,0.077,0.092], [side*0.093,0.83,0,0.1,0.12,0.56]);
  }

  const waist = long ? 0.61 : style === "parka" ? 0.757 : 0.82;
  const fit = long ? 0.18 : style === "hood" ? 0.203 : 0.191;
  form("#ffffff", 1, detailed ? 14 : 8, [0,waist,0,0.215,0.145,0.52], [0,waist+0.03,0,0.216,0.158],
    [0,0.94,lean*0.14,0.211,0.147,0.95], [0,1.055,lean*0.35,fit,0.134,0.87],
    [0,1.246,lean*0.79,0.202,0.155], [0,1.364,lean,0.214,0.117],
    [0,1.402,lean,0.159,0.095], [0,1.439,lean,0.081,0.087,0.53]);
  // Two poses per articulated sleeve. Each cuff is perpendicular to its
  // forearm, even when the newspaper is held almost horizontally.
  const paper = style === "paper";
  const wristMove = camera ? new THREE.Vector3(0, 0.371, 0.035)
    : paper ? new THREE.Vector3(0, -0.145, 0.011) : new THREE.Vector3(0, 0.271, 0.099);
  const shiftGrip = (start: number, delta = wristMove) => {
    for (let i = start; i < positions.length; i += 3) delta.toArray(lift, i);
  };
  function sleeve(side: number, elbow: THREE.Vector3, wrist: THREE.Vector3, elbowMove: THREE.Vector3, handMove: THREE.Vector3) {
    // Carry a continuous tube round the elbow so a bent sleeve cannot split
    // open. The local lateral axis stays on the same side in both poses.
    const shoulder = new THREE.Vector3(side * 0.19, 1.336, lean);
    const collar = new THREE.Vector3(side * 0.159, 1.392, lean * 0.91);
    const path = (e: THREE.Vector3, w: THREE.Vector3) =>
      [collar, shoulder, shoulder.clone().lerp(e, 0.8), e, e.clone().lerp(w, 0.29), w];
    const rest = path(elbow, wrist);
    const active = path(elbow.clone().add(elbowMove), wrist.clone().add(handMove));
    const start = positions.length;
    form("#ffffff", 7, detailed ? 10 : 6, [0,0,0,0.047,0.057], [0,1,0,0.078,0.088],
      [0,2,0,0.072,0.084], [0,3,0,0.072,0.076,0.76],
      [0,4,0,0.067,0.075], [0,5,0,0.046,0.05,0.68]);
    const tangent = new THREE.Vector3(), depth = new THREE.Vector3(), width = new THREE.Vector3();
    function sample(path: THREE.Vector3[], i: number, out: THREE.Vector3) {
      const k = positions[i+1];
      tangent.subVectors(path[Math.min(k+1, 5)], path[Math.max(k-1, 0)]).normalize();
      depth.set(0, -tangent.z, tangent.y).normalize();
      width.crossVectors(tangent, depth);
      out.copy(path[k]).addScaledVector(width, positions[i]).addScaledVector(depth, positions[i+2]);
    }
    const original = new THREE.Vector3(), moved = new THREE.Vector3();
    for (let i = start; i < positions.length; i += 3) {
      sample(rest, i, original);
      sample(active, i, moved);
      moved.sub(original).toArray(lift, i);
      original.toArray(positions, i);
    }
  }
  for (const side of [-1, 1]) {
    if (style === "clap" || (style === "cheer" && side > 0)) {
      const clap = style === "clap";
      const wrist = new THREE.Vector3(side * (clap ? 0.152 : 0.225), clap ? 1.248 : 1.347, clap ? 0.365 : 0.327);
      const elbow = new THREE.Vector3(side * 0.236, 1.082, 0.156);
      const elbowMove = clap ? new THREE.Vector3(-side * 0.038, 0.063, 0.019)
        : new THREE.Vector3(0.074, 0.49, 0.045);
      const handMove = clap ? new THREE.Vector3(-side * 0.123, 0.067, 0.018)
        : new THREE.Vector3(0.133, 0.529, -0.142);
      sleeve(side, elbow, wrist, elbowMove, handMove);
      const start = positions.length, { x, y, z } = wrist;
      form("#d49b7e", 9, 8, [x,y-0.032,z,0.032,0.031],
        [x,y+0.048,z+0.013,clap ? 0.023 : 0.044,0.044], [x,y+0.08,z+0.02,0.022,0.037]);
      form("#ca946f", 9, 6, [x+side*0.012,y+0.011,z-0.021,0.017,0.014],
        [x+side*0.018,y+0.053,z-0.032,0.014,0.018],[x+side*0.021,y+0.076,z-0.016,0.012,0.012]);
      for (let k = -1.5; k < 2; k++) {
        const depth = z + 0.019 * k + 0.023;
        const end = y + (clap ? 0.158 : 0.096) - Math.abs(k+0.25) * 0.011;
        form("#dba480", 9, 5, [x,y+0.061,depth,0.012,0.011], [x-side*0.008,end,depth+0.014,0.008,0.008]);
      }
      shiftGrip(start, handMove);
      continue;
    }
    const phone = style === "cap" || (long && side === 1);
    const relaxed = (style === "parka" || style === "cheer") && side === -1;
    const wrist = new THREE.Vector3(
      side * (camera || (phone && long) ? 0.091 : phone ? 0.055 : paper ? 0.188 : relaxed ? 0.255 : 0.161),
      camera ? 1.189 : phone ? 1.204 : paper ? 1.238 : relaxed ? 0.815 : 0.932,
      camera ? 0.304 : phone ? 0.278 : paper ? 0.344 : relaxed ? 0.054 : 0.137);
    const elbow = new THREE.Vector3(side * 0.222, paper ? 1.139 : 1.088, camera || phone ? 0.107 : 0.066);
    const elbowMove = camera ? new THREE.Vector3(0.019 * side, 0.202, 0.167)
      : paper ? new THREE.Vector3(0, -0.066, 0.012) : new THREE.Vector3(0.02 * side, 0.115, 0.106);
    const fixed = new THREE.Vector3();
    const lifting = camera || paper || phone;
    sleeve(side, elbow, wrist, lifting ? elbowMove : fixed, lifting ? wristMove : fixed);
    if (lifting || relaxed) {
      const start = positions.length;
      const {x, y, z} = wrist, base = relaxed ? y - 0.119 : y - 0.031;
      form("#bf8865", detailed ? 9 : 0, detailed ? 9 : 5, [x,base,z,0.027,0.037], [x,base+0.056,z+0.015,0.039,0.045],
        [x,base+0.099,z+0.019,0.024,0.032]);
      if (detailed) {
        form("#d8a181", 9, 6, [x,base+0.036,z+0.013,0.026,0.027],
          [x,base+0.086,z+0.017,0.03,0.036], [x,base+0.137,z+0.008,0.027,0.031]);
        for (let j = 0; j < 4; j++) {
          const h = base + 0.047 + 0.017 * j;
          form("#d49b7e", 9, 5, [x,h,z+0.033,0.03,0.013],
            [x-side*0.009,h+0.009,z+0.05,0.034,0.011]);
        }
      }
      if (lifting) shiftGrip(start);
    }
  }
  const scarf = style === "paper" || long;
  form("#b28265", 0, 6, [0,1.403,lean,0.071,0.076,0.45], [0,1.55,lean+0.037,0.06,0.063,0.73]);
  const collar = scarf ? 0.114 : 0.091;
  if (detailed) {
    form(scarf ? "#ddcbb4" : "#54606a", 5, 14, [0,1.371,lean,0.161,0.126,0.38],
      [-0.018,1.408,lean,0.141,0.139], [0,1.443,lean,0.128,0.122,0.8],
      [0,scarf ? 1.488 : 1.475,lean,collar,0.101,0.59]);
  } else {
    form(scarf ? "#b79577" : "#353944", 5, 8, [0,1.374,lean,collar,0.106,0.47],
      [-0.011,1.416,lean,collar+0.012,0.119], [0,scarf ? 1.462 : 1.447,lean,0.085,0.087]);
  }
  const head = lean + 0.046;
  // A projecting chin and nose sit in front of the cheek plane. The UVs stop
  // at the temples so the portrait never appears on the back of the head.
  const chin: Ring[] = detailed ? [[0,1.488,head+0.048,0.028,0.03],
    [0,1.499,head+0.032,0.053,0.064], [0,1.516,head+0.019,0.068,0.082]] :
    [[0,1.491,head+0.034,0.043,0.052]];
  form("#bd8a6a", 3, detailed ? 24 : 12, ...chin,
    [0,1.524,head+0.012,0.071,0.087], [0,1.563,head+0.006,0.087,0.098],
    [0,1.596,head,0.091,0.101], [0,1.638,head-0.004,0.088,0.101],
    [0,1.664,head-0.019,0.063,0.07]);
  for (const side of [-1, 1]) {
    form("#bd8a6a", 0, 5, [0.087*side,1.541,head-0.01,0.011,0.016],
      [0.092*side,1.578,head,0.013,0.024], [0.087*side,1.599,head,0.009,0.018]);
  }
  if (detailed) {
    form("#ffffff", 4, 22, [0,long ? 1.407 : 1.511,head-0.076,0.081,0.058,0.52],
      [0,1.548,head-0.054,0.096,0.073,0.84], [0,1.605,head-0.025,0.097,0.087],
      [0,1.631,head-0.01,0.099,0.116], [0,1.652,head-0.006,0.098,0.117],
      [0,1.683,head-0.007,0.086,0.099], [0,1.706,head-0.011,0.059,0.067],
      [0,1.718,head-0.018,0.017,0.034]);
  } else form("#ffffff", 4, 10, [0,long ? 1.341 : 1.511,head-0.061,long ? 0.113 : 0.083,0.063,0.62],
    [0,1.581,head-0.046,0.099,0.073], [0,1.629,head-0.013,0.102,0.116],
    [0,1.677,head-0.006,0.094,0.106], [0,1.708,head-0.016,0.052,0.064,1.46]);
  if (style === "cap" || style === "hood") {
    form("#ffffff", 6, detailed ? 18 : 10, [0,1.63,head,0.108,0.125,0.6], [0,1.643,head,0.114,0.129],
      [0,1.691,head,0.106,0.114], [0,1.732,head,0.049,0.064]);
    if (style === "cap") form("#ffffff", 6, 6, [0,1.621,head+0.13,0.102,0.057], [0,1.635,head+0.13,0.102,0.057]);
  }
  if (style === "camera" || style === "hood") {
    form("#292e34", 0, 8, [0,0.889,-0.158,0.143,0.065,0.5], [0,0.937,-0.187,0.161,0.101],
      [0,1.217,-0.157,0.142,0.11], [0,1.3,-0.127,0.102,0.084]);
    form("#51555b", 0, 6, [0,0.956,-0.254,0.126,0.054], [0,1.097,-0.248,0.115,0.058]);
  } else if (scarf) {
    form("#4a3328", 0, 5, [-0.191,0.782,-0.089,0.088,0.118], [-0.208,0.988,-0.092,0.079,0.1]);
    form("#4a3328", 0, 5, [-0.233,0.941,-0.096,0.029,0.029], [-0.089,1.137,-0.152,0.029,0.025],
      [0.134,1.39,-0.061,0.024,0.023]);
  }
  const prop = positions.length;
  if (camera) {
    form("#212630", 0, 6, [0,1.145,0.312,0.114,0.073], [0,1.244,0.312,0.114,0.073]);
    // Turn the lens barrel along the line of sight.
    const lens = positions.length;
    if (detailed) {
      form("#383c42", 11, 16, [0,0.342,0,0.044,0.044], [0,0.404,0,0.042,0.042],
        [0,0.442,0,0.052,0.052], [0,0.512,0,0.055,0.055], [0,0.52,0,0.044,0.044,0.24]);
    } else form("#30353c", 0, 8, [0,0.342,0,0.054,0.054], [0,0.451,0,0.058,0.058],
      [0,0.459,0,0.045,0.045,0.34]);
    for (let i = lens; i < positions.length; i += 3) {
      const y = positions[i+1];
      positions[i+1] = 1.203 - positions[i+2];
      positions[i+2] = y;
    }
  } else if (style === "cap" || long) {
    const x = long ? 0.063 : 0;
    if (detailed) {
      form("#434954", 10, 8, [x,1.181,0.333,0.043,0.012], [x,1.329,0.339,0.043,0.012]);
    } else form("#384048", 0, 6, [x,1.181,0.333,0.052,0.021], [x,1.329,0.339,0.052,0.021]);
  } else if (paper) {
    form("#e2dfd2", 8, 4, [0,1.157,0.315,0.192,0.022], [0,1.332,0.404,0.196,0.022]);
  }
  shiftGrip(prop);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("surface", new THREE.Float32BufferAttribute(surface, 4));
  geometry.setAttribute("lift", new THREE.Float32BufferAttribute(lift, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export const coats = ["#41536d", "#766c60", "#2e3440", "#769ebd", "#e1d4bf", "#b6a094", "#b8b8b8", "#6c7866",
  "#36373e", "#9f4b56", "#c28556", "#ecebe4", "#3a485a", "#535152", "#282e38", "#d9cab3", "#e1d8d0"];
const pants = ["#202732", "#484349", "#988472", "#282526", "#2a4053"];

type PassingHorse = { horse: { root: { position: THREE.Vector3 } } };

// x = head turn, y = gaze inclination, z = arm pose, w = shoulder turn.
// Update the one small per-instance buffer, never the vertex data. Staggered
// sampling keeps the horse search off the per-frame path for most viewers.
function followHorses(
  style: Outfit, viewers: PaddockViewer[], motion: THREE.InstancedBufferAttribute,
  batch: THREE.InstancedMesh, uniforms: CrowdUniforms,
) {
  const focus = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
  focus.setUsage(THREE.DynamicDrawUsage);
  batch.geometry.setAttribute("focusPose", focus);
  const aim = new Float32Array(focus.array.length);
  const eyes = viewers.map(([x, y, z, angle], i) => {
    const yaw = angle - Math.PI / 2;
    const matrix = batch.instanceMatrix.array;
    const offset = Math.atan2(matrix[i * 16 + 8], matrix[i * 16 + 10]) - yaw;
    const phase = motion.getX(i), pace = motion.getW(i);
    const height = y + matrix[i * 16 + 5] * 1.595;
    return {
      x, z, height, offset, sin: Math.sin(yaw), cos: Math.cos(yaw),
      cue: 2.35 * (motion.getZ(i) - 0.5), period: 6.3 + 7.2 * pace,
      phase: phase * 2.1, pace, next: 0,
    };
  });
  const camera = style === "camera", paper = style === "paper";
  const phone = style === "cap" || style === "coat";
  const { smoothstep, clamp } = THREE.MathUtils;
  return (dt: number, walkers: readonly PassingHorse[], center: THREE.Vector3) => {
    const time = uniforms.uTime.value;
    const headRate = 1 - Math.exp(-dt * 10), armRate = 1 - Math.exp(-dt * 6);
    const bodyRate = 1 - Math.exp(-dt * 4.2);
    for (let i = 0; i < eyes.length; i++) {
      const eye = eyes[i], k = i * 4;
      if (time >= eye.next || time + 0.25 < eye.next) {
        eye.next = time + 0.083 + 0.054 * eye.pace;
        const x = eye.x + center.x, z = eye.z + center.z;
        let nearest = 10, along = 0, depth = 8;
        for (let h = 0; h < walkers.length; h++) {
          const target = walkers[h].horse.root.position;
          const dx = target.x - x, dz = target.z - z;
          const forward = dx * eye.sin + dz * eye.cos;
          if (forward < 1 || forward > 27) continue;
          const lateral = dz * eye.sin - dx * eye.cos;
          const distance = Math.abs(lateral - eye.cue);
          if (distance >= nearest) continue;
          nearest = distance;
          along = lateral;
          depth = forward;
        }
        // Watch one horse pass, relax, then pick up the next. A newspaper
        // reader glances up before lowering the paper. Phones come up later
        // and for a shorter interval than a photographer's viewfinder.
        const cycle = (time + eye.phase + 0.48 * Math.sin(0.43 * time + eye.phase)) % eye.period;
        const glance = smoothstep(cycle, 0, 0.52) * (1 - smoothstep(cycle, 1.1 + eye.pace, 2.45 + eye.pace));
        const nearby = 1 - smoothstep(nearest, 4.2, 8);
        const attention = nearby * (1 - glance * (camera ? 0.18 : 0.81));
        const range = (camera ? 3.6 : 2.1) + eye.pace * 1.9;
        const lift = (1 - smoothstep(nearest, range - 0.9, range + 0.65)) * attention;
        const track = clamp(Math.atan2(along, depth) + eye.offset, -0.99, 0.99);
        const idle = (eye.pace - 0.5) * 0.31 + (paper || phone ? 0 : eye.cue * glance * 0.38);
        const yaw = idle + (track - idle) * attention;
        const down = paper ? 0.64 : phone ? 0.52 : camera ? 0.18 + glance * 0.32 : 0.09;
        const pitch = clamp((eye.height - 1.44) / depth, -0.07, 0.35);
        aim[k] = yaw;
        const look = attention + (paper || phone ? 0.52 * glance * (1 - nearby) : 0);
        aim[k+1] = down + (pitch - down) * look;
        const inspect = phone ? 0.21 : camera ? 0.06 : 0;
        aim[k+2] = paper ? look : lift + (1 - lift) * glance * inspect;
        aim[k+3] = yaw * (camera ? 0.91 : phone ? 0.73 : 0.38);
      }
      const data = focus.array;
      data[k] += clamp((aim[k] - data[k]) * headRate, -2.3 * dt, 2.3 * dt);
      data[k+1] += (aim[k+1] - data[k+1]) * headRate;
      data[k+2] += (aim[k+2] - data[k+2]) * armRate;
      data[k+3] += (aim[k+3] - data[k+3]) * bodyRate;
    }
    focus.needsUpdate = true;
  };
}

export function addTerraceSpectators(
  parent: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>,
  people: PaddockViewer[],
  uniforms: CrowdUniforms,
  random: () => number,
) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const atlas = parent.material.map;
  const varyings = `
    varying vec4 vCloth;
    varying vec4 vPortrait;
    varying vec3 vGarment;
    varying vec3 vPanel;
  `;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, noise3DUniform(), {uTime: uniforms.uTime, uSpectators: {value: atlas}});
    shader.vertexShader = varyings + `
      attribute vec4 trousers;
      attribute vec4 surface;
      attribute vec4 portrait;
      attribute vec4 panel;
      attribute vec3 lift;
      attribute vec4 focusPose;
      attribute vec4 motion;
      uniform float uTime;
    ` + shader.vertexShader
      .replace("#include <color_vertex>", `
        float fabric = surface.w;
        vec3 tint = vec3(1.0);
        if (fabric == 1.0 || fabric == 7.0) tint = instanceColor;
        if (fabric == 2.0) tint = trousers.xyz;
        if (fabric == 4.0) {
          float grey = (portrait.x == 132.0 || portrait.x == 657.0) ? 0.85 : 0.0;
          tint = mix(vec3(0.023,0.014,0.012), vec3(0.28,0.25,0.21), grey + motion.z * 0.13);
        }
        if (fabric == 5.0) tint = mix(vec3(0.46), instanceColor + vec3(0.60), motion.z);
        if (fabric == 6.0) tint = mix(trousers.xyz, instanceColor * 0.65 + vec3(0.045), motion.w);
        vColor.xyz = color * tint * motion.y;
        vCloth = vec4(position + vec3(motion.x, 0.0, motion.x * 0.72), motion.z);
        vGarment = vec3(position.x, position.z, fabric);
        vec2 jacketUV = vec2(position.x / 0.43, clamp((1.4 - position.y) / 0.59, 0.0, 1.0));
        vPanel.xy = (panel.xy + panel.zw * jacketUV) / vec2(1024.0, 2048.0);
        vPanel.y = 1.0 - vPanel.y;
        vPanel.z = trousers.w;
        float cheek = surface.x * (1.0 - 0.21 * smoothstep(0.33, 1.0, surface.y));
        vec2 pixel = portrait.xy + portrait.zw * vec2(cheek, clamp(surface.y, -0.76, 0.84));
        vPortrait.xy = vec2(pixel.x / 1024.0, 1.0 - pixel.y / 2048.0);
        vPortrait.z = fabric == 3.0 ? smoothstep(0.04, 0.69, surface.z) : 0.0;
        vPortrait.w = motion.y;
      `)
      .replace("#include <begin_vertex>", `
        #include <begin_vertex>
        if (fabric == 4.0) {
          bool longHair = portrait.x == 391.0 || portrait.x == 138.0 || portrait.x == 904.0;
          float ends = 1.0 - smoothstep(1.51, 1.645, position.y);
          transformed.x *= 0.95 + 0.11 * motion.z + (longHair ? 0.16 * ends : 0.0);
          transformed.y -= (longHair ? 0.098 * motion.w : -0.019) * ends;
          transformed.y += (1.0 - ends) * (motion.z - 0.5) * 0.022 + position.x * 0.072;
        }
        // Keep the camera, hands and wrists in one space. Only the head
        // rotates at the neck. Shoulder rotation blends out above the hips.
        transformed += lift * focusPose.z;
        float upper = smoothstep(0.43, 1.07, position.y);
        float neck = smoothstep(1.417, 1.489, position.y);
        float pitch = neck * focusPose.y;
        transformed.yz = mat2(cos(pitch), sin(pitch), -sin(pitch), cos(pitch))
          * (transformed.yz - vec2(1.49,0.116)) + vec2(1.49,0.116);
        float turn = mix(focusPose.w * upper, focusPose.x, neck);
        float c = cos(turn), s = sin(turn);
        transformed.xz = mat2(c, s, -s, c) * (transformed.xz - vec2(0.0,0.04)) + vec2(0.0,0.04);
        float breath = sin(uTime * (1.04 + 0.68 * motion.w) + motion.x);
        float balance = sin(uTime * (0.41 + 0.36 * motion.z) + 2.1 * motion.x);
        transformed.x += upper * (0.024 * balance - 0.065 * focusPose.w + (motion.w - 0.5) * 0.09);
        transformed.z += upper * (0.047 * focusPose.z + (motion.z - 0.24) * 0.15);
        transformed.y += upper * (0.006 * breath - motion.z * motion.z * 0.046);
      `);
    shader.fragmentShader = NOISE3D_GLSL + varyings + "uniform sampler2D uSpectators;\n" +
      shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 folds = noise3(vCloth.xyz * vec3(1.7, 4.9, 1.3)).rg;
        float seam = abs(fract(vCloth.y * (6.4 + vCloth.w * 4.0) + folds.x * 0.46) - 0.5);
        float quilting = 1.0 - smoothstep(0.38, 0.53, vCloth.w) * 0.35 * (1.0 - smoothstep(0.0, 0.14, seam));
        float zip = (1.0 - smoothstep(0.006, 0.017, abs(vGarment.x))) * smoothstep(0.04, 0.12, vGarment.y);
        float jacket = float(abs(vGarment.z - 1.0) < 0.5);
        float sleeve = float(abs(vGarment.z - 7.0) < 0.5);
        diffuseColor.rgb *= mix(0.90 + folds.y * 0.18, quilting * (0.65 + 0.79 * folds.x), jacket + sleeve);
        if (jacket > 0.0) {
          vec4 panel = texture2D(uSpectators, vPanel.xy);
          float cloth = clamp(vPanel.z * dot(panel.rgb, vec3(0.25, 0.64, 0.11)), 0.14, 1.89);
          float front = smoothstep(0.03, 0.14, vGarment.y);
          diffuseColor.rgb *= mix(1.0, cloth, panel.a * 0.55 * front) * (1.0 - 0.44 * zip);
        }
        if (abs(vGarment.z - 4.0) < 0.5) {
          diffuseColor.rgb *= 0.61 + 0.78 * noise3(vCloth.xyz * vec3(5.6, 0.86, 4.2)).g;
        }
        if (abs(vGarment.z - 8.0) < 0.5) {
          float column = smoothstep(0.04, 0.11, abs(fract(vGarment.x * 12.0) - 0.5));
          float print = smoothstep(0.35, 0.58, fract(vCloth.y * 47.0));
          diffuseColor.rgb *= 1.0 - 0.33 * print * column;
        }
        if (vPortrait.z > 0.0) {
          vec4 face = texture2D(uSpectators, vPortrait.xy);
          diffuseColor.rgb = mix(diffuseColor.rgb, face.rgb * vPortrait.w * 1.26, vPortrait.z * face.a);
        }
      `);
  };
  const shape = new THREE.Object3D(), tint = new THREE.Color();
  const groups = outfits.map((): PaddockViewer[] => []);
  let previous = -1;
  for (const viewer of people) {
    let style = Math.floor(random() * outfits.length);
    if (style === previous) style = (style + 1 + Math.floor(random() * (outfits.length - 1))) % outfits.length;
    previous = style;
    groups[style].push(viewer);
  }
  const shade = createSceneryShade(people.length, 0.49);
  const projection = new THREE.Matrix4(), frustum = new THREE.Frustum();
  const reactions: ReturnType<typeof followHorses>[] = [];
  let index = 0;
  groups.forEach((viewers, group) => {
    if (!viewers.length) return;
    const geometry = spectatorGeometry(outfits[group]);
    geometry.computeBoundingBox();
    const batch = new THREE.InstancedMesh(geometry, material, viewers.length);
    const terrace = new THREE.Box3(), balcony = new THREE.Box3(), bounds = new THREE.Box3();
    const motion = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
    const portrait = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
    const panel = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
    // Share a slot with panel gain to stay within WebGL2’s attribute budget.
    const trousers = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
    geometry.setAttribute("motion", motion);
    geometry.setAttribute("portrait", portrait);
    geometry.setAttribute("panel", panel);
    geometry.setAttribute("trousers", trousers);
    viewers.forEach(([x, y, z, angle, exposure = 1], i) => {
      const height = 0.9 + 0.2 * random(), width = height * (0.84 + 0.27 * random());
      shape.position.set(x, y + 0.006, z);
      shape.rotation.y = angle - Math.PI / 2 + (random() - 0.5) * 0.77;
      shape.scale.set(width, height, width);
      shape.updateMatrix();
      batch.setMatrixAt(i, shape.matrix);
      bounds.copy(geometry.boundingBox!).applyMatrix4(shape.matrix);
      (z < -35 ? balcony : terrace).union(bounds);
      batch.setColorAt(i, tint.set(coats[Math.floor(random() * coats.length)]));
      tint.set(pants[Math.floor(random() * pants.length)]);
      trousers.setXYZ(i, tint.r, tint.g, tint.b);
      const face = portraits[outfits[group] === "coat" ? [1, 4, 7][Math.floor(random() * 3)] : Math.floor(random() * portraits.length)];
      portrait.setXYZW(i, face[0], face[1], face[2], face[3]);
      const cloth = jacketPanels[Math.floor(random() * jacketPanels.length)];
      panel.setXYZW(i, cloth[0], cloth[1], cloth[2], cloth[3]);
      trousers.setW(i, cloth[4]);
      motion.setXYZW(i, random() * 6.28, exposure * (0.82 + 0.25 * random()), random(), random());
      shade.setMatrixAt(index++, shape.matrix);
    });
    reactions.push(followHorses(outfits[group], viewers, motion, batch, uniforms));
    batch.receiveShadow = true;
    // A sphere around the long front row intersects almost every telephoto
    // shot, even with all the people behind or below the lens. Test its actual
    // boxes separately: the follow camera sits between the two banks.
    terrace.expandByScalar(0.22);
    balcony.expandByScalar(0.22);
    batch.onBeforeRender = (_renderer, _scene, camera) => {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(batch.matrixWorld);
      frustum.setFromProjectionMatrix(projection);
      const visible = (!terrace.isEmpty() && frustum.intersectsBox(terrace))
        || (!balcony.isEmpty() && frustum.intersectsBox(balcony));
      batch.count = visible ? viewers.length : 0;
    };
    batch.onAfterRender = () => { batch.count = viewers.length; };
    parent.add(batch);
    parent.addEventListener("dispose", () => batch.dispose());
  });
  parent.add(shade);
  parent.addEventListener("dispose", () => {
    shade.dispose();
    material.dispose();
  });
  return (dt: number, walkers: readonly PassingHorse[], center: THREE.Vector3) => {
    for (const react of reactions) react(dt, walkers, center);
  };
}
