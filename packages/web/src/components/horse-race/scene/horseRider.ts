import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { contour, oval, piping, sweptForm } from "./horseAnatomy";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import type { CoatUniforms } from "./horseCoat";
import { racingGlove } from "./jockeyGlove";
import { shadeClothes } from "./jockeyShade";
import { fitRiderContact, goggleStud, helmetCover, helmetElastic, poseRiderFace, racingGoggle } from "./jockeyHeadgear";
import type { createRiderFace } from "./horsePortraits";
import { BREECHES_SIDES, JACKET_HEM, makeBreeches } from "./jockeyBreeches";
import { cutArmholes, gatherSleeve, sewSleeve, SLEEVE_SIDES } from "./jockeySilks";
import { centroidColors } from "./centroidColors";
import { JockeyArticulation, type JockeyPoseInput, type JockeySide } from "./jockeyPose";

type Point = [x: number, y: number, z: number];
type Materials = Record<"trim" | "cap" | "breeches" | "boot" | "shaft" | "skin" | "lens", THREE.Material> & {
  face: ReturnType<typeof createRiderFace>;
  silk: ReturnType<typeof wovenFabric>;
};
type MeshFactory = (g: THREE.BufferGeometry, m: THREE.Material) => THREE.Mesh;

export interface JockeyRig {
  torso: THREE.Mesh;
  readonly hips: THREE.Vector3;
  readonly head: THREE.Bone;
  readonly sides: readonly [JockeySide, JockeySide];
  /** Actual left/right rein grips in the horse-body frame. */
  hands: readonly [THREE.Vector3, THREE.Vector3];
  pose(input: JockeyPoseInput): void;
  dispose(): void;
}

type CrossSection = { centre: THREE.Vector3; depth: number; width: number; distal: number };

function section(a: THREE.Vector3, b: THREE.Vector3, t: number, depth: number, width: number, distal = 0): CrossSection {
  return { centre: new THREE.Vector3().lerpVectors(a, b, t), depth, width, distal };
}

/** Duplicate only the wrap column, after averaging the normals. Otherwise
 * the last triangle of each ring interpolates across the entire print.
 * Keep all original indices, especially the hem used to sew the trousers. */
function openPrintSeam(geometry: THREE.BufferGeometry, sides: number) {
  const rows = geometry.getAttribute("position").count / sides;
  const offset = rows * sides;
  const index = geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    let wraps = false;
    for (let j = i; j < i + 3; j++) if (index.getX(j) % sides === sides - 1) wraps = true;
    if (!wraps) continue;
    for (let j = i; j < i + 3; j++) {
      const k = index.getX(j);
      if (k % sides === 0) index.setX(j, offset + k / sides);
    }
  }
  function duplicate(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, wrapUV = false) {
    const n = attribute.itemSize;
    const TypedArray = attribute.array instanceof Uint16Array ? Uint16Array : Float32Array;
    const array = new TypedArray((offset + rows) * n);
    array.set(attribute.array);
    for (let row = 0; row < rows; row++) {
      const first = n * row * sides;
      array.copyWithin((offset + row) * n, first, first + n);
      if (wrapUV) array[(offset + row) * n] = 1;
    }
    return new THREE.BufferAttribute(array, n);
  }
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    geometry.setAttribute(name, duplicate(attribute, name === "uv"));
  }
  for (const targets of Object.values(geometry.morphAttributes)) {
    for (let i = 0; i < targets.length; i++) targets[i] = duplicate(targets[i]);
  }
}

const LIMB_SIDES = 20;

/** One sewn shell spans a hinge. Weights change through the elbow or knee fold,
 * so the two segments stay joined even in the tightest part of the stride. */
function articulatedCloth(stations: CrossSection[], proximal: number, distal: number, cut: "sleeve" | "breeches" | "boot") {
  const sides = cut === "breeches" ? BREECHES_SIDES : cut === "sleeve" ? SLEEVE_SIDES : LIMB_SIDES;
  const hinge = cut === "sleeve" ? 0.49 : cut === "breeches" ? 0.61 : 0.77;
  const g = sweptForm(stations.map(({centre, depth, width}) => [centre.x, centre.y, centre.z, depth, width]), sides);
  const indices: number[] = [], weights: number[] = [];
  const uv = g.getAttribute("uv");
  // Stations cluster around joints. Measure printed bands in metres so that
  // a hoop never collapses into a stripe when it crosses the bent elbow.
  const length = [0];
  for (let i = 1; i < stations.length; i++) {
    length.push(length[i - 1] + stations[i].centre.distanceTo(stations[i - 1].centre));
  }
  const positions = g.getAttribute("position"), normals = g.getAttribute("normal");
  for (let i = 0; i < uv.count; i++) {
    const t = (1 - uv.getY(i)) * (stations.length - 1);
    const row = Math.max(0, Math.min(stations.length - 2, Math.floor(t)));
    const blend = THREE.MathUtils.lerp(stations[row].distal, stations[row + 1].distal, t - row);
    indices.push(proximal, distal, 0, 0);
    weights.push(1 - blend, blend, 0, 0);
    // Compression gathers material at the ankle, knee and elbow. Preserve
    // the actual seam loops that are joined to the breeches and gloves.
    const a = uv.getX(i) * 2 * Math.PI;
    const f = t / (stations.length - 1);
    const compression = Math.exp(-(((f - hinge) / 0.19) ** 2));
    const wrinkle = Math.sin(t * 2.46 + 1.8 * Math.sin(a + 0.43 * t)) * compression;
    const turnback = Math.cos(t * 3.54 + 1.8 * Math.cos(a - 0.31 * t));
    const ridge = cut === "sleeve" ? 0.0042 : cut === "breeches" ? 0.0031 : 0.0049;
    const calf = cut === "boot" ? Math.exp(-(((f - 0.38) / 0.15) ** 2)) : 0;
    const pleat = (ridge * (wrinkle + 0.45 * turnback * compression)
      + 0.0019 * Math.sin(a * 7 + 1.3 * t)) * Math.sin(f * Math.PI)
      - 0.0081 * calf * Math.cos(a);
    positions.setXYZ(i, positions.getX(i) + normals.getX(i) * pleat,
      positions.getY(i) + normals.getY(i) * pleat, positions.getZ(i) + normals.getZ(i) * pleat);
    if (cut === "sleeve") {
      const distance = THREE.MathUtils.lerp(length[row], length[row + 1], t - row);
      uv.setY(i, 0.390 - 0.386 * distance / length[length.length - 1]);
    }
  }
  // Sleeve normals are computed after fitting the cap to the jacket.
  if (cut !== "sleeve") g.computeVertexNormals();
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(indices, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  return g;
}

function fitClothes(rig: JockeyArticulation, limb: JockeySide, seed: number, torso: THREE.Mesh) {
  const {hip, knee, ankle, shoulder, elbow, wrist} = limb;
  const h = hip.position, k = knee.position, a = ankle.position;
  const s = shoulder.position, e = elbow.position;
  const thigh = articulatedCloth([
    section(h, k, 0.34, 0.112, 0.097), section(h, k, 0.48, 0.102, 0.088),
    section(h, k, 0.67, 0.087, 0.076), section(h, k, 0.80, 0.076, 0.070, 0.04),
    section(h, k, 0.91, 0.071, 0.065, 0.18), section(h, k, 0.99, 0.068, 0.064, 0.47),
    section(k, a, 0.075, 0.062, 0.062, 0.81),
    section(k, a, 0.17, 0.055, 0.057, 1), section(k, a, 0.24, 0.051, 0.050, 1),
  ], rig.bones.indexOf(hip), rig.bones.indexOf(knee), "breeches");
  const shaft = articulatedCloth([
    section(k, a, 0.151, 0.052, 0.051), section(k, a, 0.165, 0.068, 0.066),
    section(k, a, 0.180, 0.067, 0.065), section(k, a, 0.206, 0.063, 0.062),
    section(k, a, 0.335, 0.066, 0.062), section(k, a, 0.348, 0.067, 0.063),
    section(k, a, 0.365, 0.065, 0.061), section(k, a, 0.443, 0.064, 0.057),
    section(k, a, 0.56, 0.059, 0.052), section(k, a, 0.665, 0.051, 0.047),
    section(k, a, 0.735, 0.046, 0.043), section(k, a, 0.776, 0.047, 0.044),
    section(k, a, 0.805, 0.043, 0.040), section(k, a, 0.834, 0.046, 0.043),
    section(k, a, 0.872, 0.044, 0.042), section(k, a, 0.898, 0.048, 0.045, 0.08),
    section(k, a, 0.921, 0.046, 0.042, 0.18), section(k, a, 0.963, 0.051, 0.045, 0.44),
    section(k, a, 1, 0.047, 0.045, 0.75), section(k, a, 1.07, 0.037, 0.040, 1),
  ], rig.bones.indexOf(knee), rig.bones.indexOf(ankle), "boot");
  // Stiffer cuff above the calf, then softer leather drawn into short
  // transverse folds at the ankle. The back seam follows the same skin.
  const shaftUv = shaft.getAttribute("uv");
  const shaftDye = new THREE.Color("#1b181a");
  const turnover = new THREE.Color(["#272224", "#562629", "#291e1e", "#151e31"][(seed >>> 9) & 3]);
  const dye = new THREE.Color(), welt = new THREE.Color("#897769"), pigment: number[] = [];
  for (let i = 0; i < shaftUv.count; i++) {
    const ring = Math.floor(i / LIMB_SIDES);
    const meridian = shaftUv.getX(i);
    dye.copy(ring < 16 ? turnover : shaftDye);
    if (ring === 3 || ring === 15) dye.lerp(welt, 0.27);
    if (ring === 5 || ring === 17 || meridian === 0.5) dye.multiplyScalar(0.49);
    if (ring === 36 || ring === 42 || ring === 48) dye.multiplyScalar(0.53);
    if (ring === 34 || ring === 39 || ring === 45) dye.lerp(welt, 0.042);
    if (ring > 16 && Math.abs(meridian - 0.5) < 0.06) dye.lerp(welt, 0.032);
    pigment.push(dye.r, dye.g, dye.b);
  }
  shaft.setAttribute("color", new THREE.Float32BufferAttribute(pigment, 3));
  // Measure the printed bands over the shoulder. The first four sections
  // are fitted to the actual armhole after setting the print coordinates.
  const yoke = (x: number, y: number, z: number, radius: number) => ({
    centre: new THREE.Vector3(x, y, limb.side * z).applyQuaternion(rig.chest.quaternion).add(rig.chest.position),
    depth: radius, width: radius * 0.92, distal: 0,
  });
  // Ease the fabric around the elbow. The inside of a sharp miter would
  // cross over itself as the rider follows the neck down the stretch.
  const turn = new THREE.QuadraticBezierCurve3(e.clone().lerp(s, 0.34), e, e.clone().lerp(wrist, 0.36));
  const fold = (t: number, radius: number): CrossSection => ({
    centre: turn.getPoint(t), depth: radius, width: radius, distal: THREE.MathUtils.smoothstep(t, -0.06, 1.06),
  });
  const arm = articulatedCloth([
    yoke(-0.089, 0.439, 0.107, 0.034), yoke(-0.065, 0.464, 0.139, 0.064),
    yoke(-0.024, 0.475, 0.153, 0.077), section(s, e, 0.094, 0.076, 0.070),
    section(s, e, 0.29, 0.071, 0.067), section(s, e, 0.46, 0.066, 0.062),
    section(s, e, 0.59, 0.059, 0.055),
    fold(0, 0.054), fold(0.25, 0.051), fold(0.5, 0.05), fold(0.75, 0.052), fold(1, 0.053),
    section(e, wrist, 0.49, 0.052, 0.050, 1), section(e, wrist, 0.66, 0.046, 0.043, 1),
    section(e, wrist, 0.80, 0.040, 0.040, 1), section(e, wrist, 0.86, 0.043, 0.042, 1),
    section(e, wrist, 0.89, 0.036, 0.035, 1), section(e, wrist, 0.92, 0.037, 0.036, 1),
    section(e, wrist, 1.01, 0.035, 0.035, 1), section(e, wrist, 1.03, 0.033, 0.033, 1),
  ], rig.bones.indexOf(shoulder), rig.bones.indexOf(elbow), "sleeve");
  sewSleeve(torso, arm, rig.chest, limb.side);
  const armIndex = arm.getAttribute("skinIndex"), armWeights = arm.getAttribute("skinWeight");
  const uv = arm.getAttribute("uv"), chest = rig.bones.indexOf(rig.chest);
  for (let i = 0; i < uv.count; i++) {
    const weight = THREE.MathUtils.smootherstep(uv.getY(i), 0.277, 0.387);
    if (!weight) continue;
    armIndex.setZ(i, chest);
    armWeights.setXYZW(i, 1 - weight, 0, weight, 0);
  }
  gatherSleeve(arm, limb.side, seed);
  openPrintSeam(arm, SLEEVE_SIDES);
  return {thigh, shaft, arm};
}

function fitBootAndGlove(limb: JockeySide, mat: Materials, mesh: MeshFactory, seed: number) {
  const {tread, grip, side} = limb;
  // The ball of the foot is (0,0,0). The sole is tangent to the top of the
  // iron there; flexion takes place about this point, including at the break.
  const boot = contour([
    [-0.184, 0.071, 0.030, 0.019], [-0.173, 0.088, 0.021, 0.039],
    [-0.139, 0.113, 0.017, 0.047], [-0.107, 0.109, 0.018, 0.047],
    [-0.081, 0.087, 0.017, 0.044], [-0.061, 0.066, 0.014, 0.044],
    [-0.034, 0.058, 0.008, 0.048], [0, 0.051, 0.005, 0.048],
    [0.033, 0.047, 0.009, 0.044], [0.068, 0.045, 0.013, 0.036],
    [0.080, 0.039, 0.016, 0.025], [0.086, 0.031, 0.019, 0.013],
  ], 24);
  // Separate heel stack, welt and toe box. A fine roll above the outsole
  // catches light without lifting the sole off the iron.
  const sole = contour([
    [-0.185, 0.029, 0.020, 0.017], [-0.174, 0.032, 0.017, 0.040],
    [-0.129, 0.030, 0.016, 0.047], [-0.098, 0.031, 0.017, 0.044],
    [-0.062, 0.025, 0.010, 0.046], [-0.022, 0.018, 0.002, 0.050],
    [0, 0.016, 0, 0.050], [0.057, 0.023, 0.007, 0.041],
    [0.080, 0.027, 0.012, 0.027], [0.087, 0.026, 0.016, 0.012],
  ], 16);
  const heel = contour([
    [-0.182, 0.024, 0.005, 0.018], [-0.177, 0.026, 0.002, 0.036],
    [-0.155, 0.028, 0.001, 0.044], [-0.121, 0.029, 0.001, 0.046],
    [-0.117, 0.028, 0.002, 0.041], [-0.114, 0.024, 0.005, 0.019],
  ], 12);
  for (const g of [boot, sole, heel]) {
    const pos = g.getAttribute("position"), colors: number[] = [];
    const leather = new THREE.Color(g === boot ? "#1d1917" : "#161312");
    const edge = new THREE.Color("#5b493e");
    for (let i = 0; i < pos.count; i++) {
      const rolled = g === sole && (i % 8 === 4);
      const dye = rolled ? edge : leather;
      colors.push(dye.r, dye.g, dye.b);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    tread.add(mesh(g, mat.shaft));
  }
  for (const part of racingGlove(side, !!(seed & 0x1000))) grip.add(mesh(part, mat.shaft));
}

function makeJacket(rig: JockeyArticulation, mat: Materials, mesh: MeshFactory) {
  const torso = mesh(contour([
    JACKET_HEM, [-0.132, 0.116, -0.081, 0.153], [-0.115, 0.117, -0.084, 0.148],
    [-0.093, 0.116, -0.084, 0.143], [-0.045, 0.134, -0.105, 0.144],
    [0.065, 0.147, -0.117, 0.160], [0.15, 0.130, -0.111, 0.165], [0.19, 0.105, -0.097, 0.138],
    [0.235, 0.059, -0.068, 0.072],
  ], BREECHES_SIDES).rotateZ(Math.PI / 2), mat.silk);
  torso.position.y = 0.278;
  torso.scale.set(1.03, 1.23, 1.05);
  rig.chest.add(torso);
  const pos = torso.geometry.getAttribute("position"), normals = torso.geometry.getAttribute("normal");
  const atlas = torso.geometry.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const around = (i % BREECHES_SIDES) / BREECHES_SIDES;
    const height = THREE.MathUtils.clamp((y - JACKET_HEM[0]) / (0.235 - JACKET_HEM[0]), 0, 1);
    atlas.setXY(i, around, 0.405 + 0.59 * height);
    const waist = Math.exp(-(((y + 0.096) / 0.063) ** 2));
    const underArm = Math.exp(-(((y - 0.083) / 0.085) ** 2)) * Math.abs(z) * 5.1;
    const scapula = Math.exp(-(((y - 0.044) / 0.139) ** 2)) * THREE.MathUtils.smoothstep(-x, 0, 0.12);
    // The waistband is pinned to the trousers. Material pulled toward
    // the shoulder gathers just above it and clears the chest panel.
    const slack = THREE.MathUtils.smoothstep(y, -0.137, -0.109) * waist
      * (1 - THREE.MathUtils.smoothstep(x, 0, 0.090));
    const tuck = Math.sin(89 * y - 2.3 * Math.cos(15 * z) + 0.7 * Math.sin(31 * z));
    const crease = Math.sin(y * 103 + z * 30 + x * 15) * (0.001 + 0.003 * waist) + slack * (0.011 + 0.008 * tuck)
      + 0.004 * underArm * Math.sin(115 * y - 37 * x + 1.3 * Math.cos(32 * z))
      + scapula * (0.003 * Math.cos(35 * y + 44 * Math.abs(z)) - 0.009 * Math.exp(-((z * 27) ** 2)));
    pos.setXYZ(i, x + normals.getX(i) * crease, y + normals.getY(i) * crease, z + normals.getZ(i) * crease);
  }
  cutArmholes(torso.geometry);
  torso.geometry.computeVertexNormals();
  openPrintSeam(torso.geometry, BREECHES_SIDES);
  const collar = mesh(contour([
    [-0.038, 0.084, -0.078, 0.084], [-0.021, 0.081, -0.074, 0.086],
    [0.002, 0.078, -0.076, 0.081], [0.029, 0.074, -0.072, 0.077],
    [0.035, 0.076, -0.074, 0.079], [0.038, 0.073, -0.071, 0.076],
    [0.036, 0.066, -0.066, 0.069],
  ], 36).rotateZ(Math.PI / 2), mat.trim);
  collar.position.set(0.014, 0.558, 0); rig.chest.add(collar);
  const placket = mesh(piping([[0.088, 0.536, 0], [0.112, 0.49, 0], [0.117, 0.441, 0]], 0.0044), mat.trim);
  rig.chest.add(placket);
  // A pressed return along the collar edge and the shaded side of the
  // placket. Use the same trim material so these can still be batched.
  mat.trim.vertexColors = true;
  mat.trim.onBeforeCompile = centroidColors;
  for (const piece of [collar, placket]) {
    const p = piece.geometry.getAttribute("position");
    const pigment = new THREE.Float32BufferAttribute(p.count * 3, 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const roll = Math.exp(-(((y - 0.026) / 0.0038) ** 2));
      const tuck = Math.exp(-(((y + 0.025) / 0.007) ** 2));
      const front = THREE.MathUtils.smoothstep(x, -0.075, 0.079);
      // The folded neckband rests in the shadow of the jaw. Small waves
      // are fixed to the binding rather than following the view angle.
      const rib = Math.sin(112 * z + 83 * x + 24 * y);
      const edge = THREE.MathUtils.smoothstep(y, 0.017, 0.036);
      const light = piece === collar ? (0.77 - 0.17 * roll - 0.25 * tuck - 0.29 * front)
        * (1 - 0.25 * edge + 0.081 * rib) : 0.72 - 0.39 * THREE.MathUtils.smoothstep(Math.abs(z), 0, 0.0044);
      pigment.setXYZ(i, light, light, light);
      if (piece === collar) p.setY(i, y - 0.004 * front + 0.0016 * Math.sin(96 * z + 75 * y) + 0.001 * edge * rib);
    }
    piece.geometry.setAttribute("color", pigment);
  }
  collar.geometry.computeVertexNormals();
  return torso;
}

// One piece of cartilage, from the rolled helix into the concha.
function earShape(side: number, size: number) {
  const ear = new THREE.SphereGeometry(1, 36, 24);
  const p = ear.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, y);
    const helix = Math.exp(-(((r - 0.83) / 0.12) ** 2)) * THREE.MathUtils.smoothstep(y, -0.80, 0.1);
    const bowl = Math.exp(-(((x - 0.17) / 0.42) ** 2 + ((y + 0.12) / 0.34) ** 2));
    const fold = Math.exp(-(((x + 0.34 - 0.84 * y * y) / 0.17) ** 2 + (y / 0.56) ** 2));
    const fork = Math.exp(-(((y - 0.20 - 0.28 * x) / 0.11) ** 2 + (x / 0.32) ** 2));
    const tragus = Math.exp(-(((x - 0.58) / 0.15) ** 2 + ((y + 0.23) / 0.19) ** 2));
    const relief = 0.005 * helix - 0.007 * bowl + 0.005 * fold + 0.003 * fork + 0.006 * tragus;
    const out = THREE.MathUtils.smoothstep(z * side, 0, 0.42);
    p.setXYZ(i, 0.0178 * x * (1 + y * 0.24) - 0.0038 * y, 0.0295 * size * y,
      0.011 * z + side * out * (relief - 0.0025 * x + 0.0015 * y) - side * 0.003 * Math.max(0, -y));
  }
  ear.computeVertexNormals();
  return ear;
}

function fitHead(rig: JockeyArticulation, mat: Materials, mesh: MeshFactory, seed: number) {
  const head = new THREE.Group();
  head.position.set(-0.343, -0.425, 0);
  rig.head.add(head);
  const helmet = new THREE.Group();
  helmet.name = "rider-helmet"; helmet.position.set(0.076, 0.314, 0);
  rig.head.add(helmet);
  // A tapered neck widens just below the ears. Ear pieces are batched
  // into the head, so their rest coordinates are well above the neck.
  mat.skin.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, noise3DUniform());
    const surface = "varying vec3 vNape; varying float vHair;\n";
    shader.vertexShader = surface + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n vNape = position; vHair = step(1.5, uv.x);");
    shader.fragmentShader = NOISE3D_GLSL + surface + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      float ear = step(0.3, vNape.y);
      float shade = 0.61 + 0.34 * smoothstep(0.017, 0.081, vNape.y) - 0.25 * smoothstep(0.035, 0.077, vNape.x);
      float cartilage = 0.41 + 0.51 * smoothstep(0.087, 0.099, abs(vNape.z));
      vec2 bowl = (vNape.xy - vec2(0.407, 0.533)) / vec2(0.006, 0.009);
      cartilage *= 1.0 - 0.61 * exp(-dot(bowl, bowl)) * (1.0 - smoothstep(0.094, 0.097, abs(vNape.z)));
      cartilage *= 1.0 - 0.39 * smoothstep(0.542, 0.563, vNape.y);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.13, 0.88, 0.79), ear);
      float pores = noise3(vNape * 7.2).g - 0.5;
      diffuseColor.rgb *= mix(shade, cartilage, ear) * (1.0 + 0.23 * pores);
      if (vHair > 0.5) {
        vec3 comb = vec3(vNape.x - 0.33 * vNape.y, vNape.y, vNape.z);
        vec2 locks = noise3(comb * vec3(8.6, 1.2, 7.2)).rg;
        float fringe = 1.0 - smoothstep(0.525, 0.562, vNape.y);
        diffuseColor.rgb = vec3(0.023, 0.015, 0.011) * (0.18 + 0.96 * locks.x + 0.64 * locks.y)
          * (0.38 + 0.62 * fringe);
      }
    `);
  };
  rig.nape.add(mesh(sweptForm([
    [-0.025, -0.031, 0, 0.059, 0.061], [0.002, 0.001, 0, 0.061, 0.061],
    [0.032, 0.051, 0, 0.060, 0.056], [0.057, 0.080, 0, 0.060, 0.063],
    [0.081, 0.112, 0, 0.055, 0.058],
  ], 32), mat.skin));
  function addShape(g: THREE.BufferGeometry, m: THREE.Material, position: Point) {
    const part = mesh(g, m); part.position.set(...position); head.add(part); return part;
  }
  // A separate UV tile lets the hair share the ear draw call and shadow.
  function hairSurface(g: THREE.BufferGeometry) {
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + 2);
    return mesh(g, mat.skin);
  }
  // The relief and shader share the same jaw width, lip tension and chin
  // projection. The texture underneath can vary without moving the features.
  const features = mat.face.features.value;
  features.set(((seed >>> 5) % 19 - 9) / 9, ((seed >>> 7) % 107 - 53) / 53, ((seed >>> 21) % 63 - 31) / 31);
  // Skull depth and the fit of the cap vary separately from the colour of the silks.
  const profile = features.z;
  const earSize = 1 + 0.12 * profile;
  const complexion = ((seed >>> 13) % 127 - 63) / 63;
  mat.face.color.setRGB(1 + complexion * 0.30, 1 + complexion * 0.37, 1 + complexion * 0.40);
  if (mat.skin instanceof THREE.MeshStandardMaterial) mat.skin.color.multiply(mat.face.color);
  mat.lens.transparent = true;
  mat.lens.depthWrite = false;
  mat.lens.opacity = 0.50 - 0.17 * features.x;
  const face = addShape(faceShape(features), mat.face, [0.429, 0.54, 0]);
  face.rotation.z = -0.12;
  const helmetCenter: Point = [0.420, 0.593, 0];
  const cap = addShape(helmetCover(), mat.cap, helmetCenter);
  const brimSides = 24;
  const visor = addShape(contour([
    [0.034, 0.015, 0.002, 0.102], [0.084, 0.016, 0.001, 0.112],
    [0.133, 0.010, -0.002, 0.099], [0.166, 0.003, -0.005, 0.060],
    [0.175, 0.000, -0.006, 0.034], [0.178, -0.002, -0.005, 0.002],
  ], brimSides), mat.cap, helmetCenter);
  const brim = visor.geometry.getAttribute("position");
  for (let i = 0; i < brim.count; i++) {
    brim.setY(i, brim.getY(i) + 0.004 - 0.016 * (brim.getZ(i) / 0.112) ** 2);
  }
  visor.geometry.computeVertexNormals();
  visor.rotation.z = -0.018 - 0.014 * ((seed >>> 7) % 4);
  cap.rotation.z = -0.015;
  cap.scale.y = 0.96 + 0.062 * profile;
  helmet.scale.x = 1.0 + 0.042 * profile;
  // Trace the actual widest point on either side of every brim section.
  // An independently fitted arc leaves daylight under the binding in profile.
  const peak: Point[] = [];
  for (let row = 0; row < brim.count; row += brimSides) {
    const i = row + brimSides / 4;
    peak.push([brim.getX(i), brim.getY(i), brim.getZ(i)]);
  }
  for (let i = peak.length - 1; i >= 0; i--) {
    const [x, y, z] = peak[i];
    peak.push([x, y, -z]);
  }
  const binding = addShape(piping(peak, 0.002, 6), mat.boot, helmetCenter);
  binding.rotation.copy(visor.rotation);
  // Woven panels meet at the covered button. The lining and piping remain
  // visible against light-coloured caps in a head-on camera.
  const fittings: THREE.Object3D[] = [cap, visor, binding,
    addShape(helmetElastic(), mat.boot, helmetCenter),
    addShape(oval(0.016, 0.008, 0.015), mat.cap, [0.419, helmetCenter[1] + 0.139 * cap.scale.y, 0]),
    addShape(oval(0.124, 0.036, 0.113), mat.boot, [0.416, 0.590, 0])];
  for (const side of [-1, 1]) {
    const edge: Point[] = [];
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI * i / 20;
      const x = 0.420 - 0.133 * Math.cos(a), z = side * 0.120 * Math.sin(a);
      const y = 0.583 - 0.013 * Math.cos(a) - 0.005 * Math.sin(a) ** 2;
      edge.push([x, y, z]);
    }
    fittings.push(mesh(piping(edge, 0.0028, 6), mat.boot));
  }
  for (const part of fittings) {
    // Mark the cover, peak and button separately from the horse's bridle
    // trim, which shares this material and the racing colour.
    if (part instanceof THREE.Mesh && part.material === mat.cap) {
      const uv = part.geometry.getAttribute("uv");
      // Keep the original panel coordinate on the shell. Projecting
      // back from a pitched, oval helmet shifts the stitches off the seam.
      for (let i = 0; i < uv.count; i++) uv.setX(i, part === cap ? -2 - uv.getX(i) : -1);
    }
    part.position.add(head.position).sub(helmet.position);
    helmet.add(part);
  }
  head.add(mesh(piping([[0.526, 0.567, -0.026], [0.532, 0.575, 0], [0.526, 0.567, 0.026]], 0.009), mat.boot));
  for (const s of [-1, 1]) {
    const side = (x: number, y: number, z: number): Point => [x, y, s * z];
    const p = (points: Point[], radius: number, m: THREE.Material) => head.add(mesh(piping(points, radius), m));
    // Cropped hair runs down behind the ear and into the nape.
    const hair = oval(0.048, 0.035, 0.031);
    const fringe = hair.getAttribute("position");
    for (let i = 0; i < fringe.count; i++) {
      const x = fringe.getX(i), y = fringe.getY(i), z = fringe.getZ(i);
      const lock = Math.sin(478 * z + 103 * x) * THREE.MathUtils.smoothstep(-y, 0.004, 0.03);
      fringe.setXYZ(i, x + 0.002 * lock, y + 0.004 * lock, z);
    }
    hair.computeVertexNormals();
    const locks = hairSurface(hair);
    locks.position.set(...side(0.357, 0.545 + 0.006 * profile, 0.042));
    locks.rotation.z = 0.29;
    head.add(locks);
    const ear = addShape(earShape(s, earSize), mat.skin, side(0.404, 0.537, 0.084));
    p([side(0.319, 0.561, 0.051), side(0.345, 0.561, 0.076),
      side(0.379, 0.562, 0.086), side(0.383, 0.535, 0.082)], 0.012, mat.boot);
    const goggle = racingGoggle(s);
    const lens = addShape(goggle.lens, mat.lens, side(0.508, 0.558, 0.048));
    lens.rotation.y = -s * (0.56 + 0.052 * features.x);
    lens.rotation.z = -0.065 * profile;
    lens.scale.y = 0.975 + 0.095 * profile;
    lens.castShadow = false;
    const gasket = addShape(goggle.gasket, mat.boot, side(0.508, 0.558, 0.048));
    gasket.rotation.copy(lens.rotation);
    gasket.scale.copy(lens.scale);
    addShape(goggleStud(0.0059), mat.shaft, side(0.473, 0.565, 0.100));
    // Flat elastic, a folded keeper and the two snaps beside each lens.
    head.add(mesh(sweptForm([
      [0.488, 0.563, 0.085 * s, 0.014, 0.006], [0.465, 0.566, 0.099 * s, 0.014, 0.006],
      [0.426, 0.570, 0.102 * s, 0.013, 0.004], [0.374, 0.572, 0.092 * s, 0.013, 0.004],
      [0.335, 0.573, 0.071 * s, 0.013, 0.004],
    ], 10), mat.boot));
    addShape(goggleStud(0.0038), mat.shaft, side(0.459, 0.566, 0.105));
    p([side(0.441, 0.557, 0.101), side(0.441, 0.568, 0.106), side(0.444, 0.581, 0.102)], 0.0022, mat.boot);
    const drop = features.z * 0.006, fit = features.x * 0.006;
    // Wide webbing under tension lies flat along the jaw and turns under
    // the chin. Keep it clear of the earlobe on the way to the keeper.
    const strap = mesh(sweptForm([
      [0.374, 0.577, 0.093 * s, 0.008, 0.003], [0.387, 0.510, 0.087 * s, 0.008, 0.003],
      [0.420, 0.478, (0.084 + fit) * s, 0.008, 0.003], [0.441, 0.460, (0.073 + fit) * s, 0.008, 0.003],
      [0.457, 0.441 - drop, (0.048 + fit) * s, 0.009, 0.003], [0.463, 0.431 - drop, 0, 0.009, 0.003],
    ], 10), mat.boot);
    // A short second strap stabilises the helmet behind the ear.
    const rear = mesh(sweptForm([
      [0.330, 0.562, 0.079 * s, 0.007, 0.003], [0.347, 0.513, 0.075 * s, 0.007, 0.003],
      [0.389, 0.482, 0.075 * s, 0.007, 0.003], [0.420, 0.477, (0.083 + fit) * s, 0.007, 0.003],
    ], 10), mat.boot);
    head.add(strap, rear);
    if (s > 0) fitRiderContact(face, [gasket, strap, rear, ear]);
    addShape(oval(0.013, 0.010, 0.005), mat.boot, side(0.420, 0.477, 0.085 + fit)).rotation.z = -0.75;
    addShape(goggleStud(0.0046), mat.shaft, side(0.420, 0.477, 0.090 + fit));
  }
}

/** Four continuous limbs, driven by one palette per rider. Boots, helmet and
 * grip details are rigid at their actual contact joints. */
export function dressJockey(jockey: THREE.Group, mat: Materials, mesh: MeshFactory, seed = 0): JockeyRig {
  const rig = new JockeyArticulation(jockey, seed);
  // Cut the garments on a flexed rider. This keeps the crotch and sleeve folds
  // rounded across the larger range of racing poses instead of baking a
  // standing rider's crease into the neutral shape.
  rig.pose({phase: 0, speed: 11, effort: 0.45, bodyLift: 0, bodyPitch: 0, neckPitch: 0.78});
  const torso = makeJacket(rig, mat, mesh);
  shadeClothes(rig, torso, mat.silk, mat.breeches);
  fitHead(rig, mat, mesh, seed);
  const clothes = rig.sides.map(limb => {
    fitBootAndGlove(limb, mat, mesh, seed);
    return fitClothes(rig, limb, seed, torso);
  });
  jockey.updateWorldMatrix(true, true);
  const skeleton = new THREE.Skeleton(rig.bones);
  let sleeveShape: number[];
  for (const [key, material] of [["thigh", mat.breeches], ["shaft", mat.shaft], ["arm", mat.silk]] as const) {
    const halves = clothes.map(side => side[key]);
    const g = key === "thigh" ? makeBreeches(rig, torso, halves) : mergeGeometries(halves)!;
    halves.forEach(part => part.dispose());
    const skin = new THREE.SkinnedMesh(g, material);
    if (key === "arm") sleeveShape = skin.morphTargetInfluences!;
    if (key === "thigh") skin.name = "rider-breeches";
    skin.castShadow = skin.receiveShadow = true;
    // A runner can be seeking directly into a different gait on the next frame.
    // Bound the garment to the full jockey instead of the bind-pose limb.
    skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.20, 2.12, 0), 1.05);
    jockey.add(skin);
    skin.bind(skeleton, jockey.matrixWorld);
  }
  rig.pose({phase: 0, speed: 0, effort: 0, bodyLift: 0, bodyPitch: 0, neckPitch: 0.95});
  function pose(input: JockeyPoseInput) {
    rig.pose(input);
    // With both hands on the reins, the shoulder-to-wrist span measures
    // how much slack has returned to the sleeves. No frame history needed.
    const [left, right] = rig.sides;
    const reach = 0.5 * (left.shoulder.position.distanceTo(left.wrist) + right.shoulder.position.distanceTo(right.wrist));
    sleeveShape[0] = 1 - THREE.MathUtils.smoothstep(reach, 0.26, 0.40);
    const exertion = THREE.MathUtils.smoothstep(input.speed, 2.5, 15);
    const draw = 0.5 + 0.5 * Math.sin(input.phase * 0.37 + (seed % 41));
    // Shoulder rotation pulls the jacket tight while the elbow gathers the
    // sleeve. Evaluate from the stride itself to make replays deterministic.
    const flexion = Math.sin(input.phase - 0.43 + rig.sides[0].elbow.position.y * 0.13);
    mat.silk.strain.value.set(exertion * (0.45 + 0.55 * input.effort) * flexion, exertion * draw);
    poseRiderFace(mat.face.expression.value, seed, input);
  }
  return {torso, hips: rig.hips.position, head: rig.head, hands: rig.hands, sides: rig.sides, pose, dispose: () => skeleton.dispose()};
}

/** Front relief and pigment on a single face keep the mouth, nostrils and eye
 * sockets attached to the skull even when viewed from the other rail. */
function faceShape(features: THREE.Vector3) {
  const g = contour([
    [-0.106, -0.018, -0.061, 0.021], [-0.101, 0.022, -0.078, 0.036], [-0.092, 0.051, -0.084, 0.052],
    [-0.080, 0.069, -0.085, 0.065], [-0.068, 0.083, -0.086, 0.073], [-0.060, 0.090, -0.089, 0.076],
    [-0.053, 0.095, -0.091, 0.078], [-0.046, 0.098, -0.092, 0.080], [-0.033, 0.101, -0.093, 0.083],
    [-0.025, 0.102, -0.093, 0.085], [-0.017, 0.103, -0.092, 0.087],
    [-0.009, 0.104, -0.091, 0.089], [0.001, 0.103, -0.089, 0.090], [0.017, 0.102, -0.088, 0.091],
    [0.032, 0.106, -0.087, 0.09], [0.05, 0.106, -0.09, 0.086], [0.073, 0.089, -0.088, 0.082], [0.10, 0.071, -0.068, 0.066],
  // Concentrate the same number of meridians over the nose and lips.
  // The front of the skull is at pi before rotating into the rider frame.
  ], 72, undefined, (_x, _top, _bottom, a) => a + 0.54 * Math.sin(a)).rotateZ(Math.PI / 2);
  const pos = g.getAttribute("position"), colors: number[] = [];
  const color = new THREE.Color(), flesh = new THREE.Color("#c68f7e"), lips = new THREE.Color("#875149"), stubble = new THREE.Color("#997c73");
  const { x: boneWidth, y: mouthSet, z: projection } = features;
  const feature = (y: number, z: number, cy: number, cz: number, sy: number, sz: number) => Math.exp(-(((y - cy) / sy) ** 2 + ((z - cz) / sz) ** 2));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = Math.abs(pos.getZ(i));
    const front = THREE.MathUtils.smoothstep(x, 0.02, 0.083);
    const noseTip = feature(y, z, -0.015 - 0.003 * projection, 0, 0.013, 0.017 + boneWidth * 0.003);
    const bridge = feature(y, z, 0.009, 0, 0.031, 0.013 + 0.003 * boneWidth);
    const wing = feature(y, z, -0.018, 0.016 + 0.002 * boneWidth, 0.009, 0.008);
    const socket = feature(y, z, 0.026, 0.045, 0.014, 0.021), cheek = feature(y, z, -0.01, 0.056, 0.026, 0.023);
    const lipHeight = -0.052 - (1.3 + projection * 1.6) * z * z + mouthSet * 0.042 * pos.getZ(i);
    const upperLip = feature(y, z, lipHeight + 0.004, 0.008, 0.004, 0.021);
    const lowerLip = feature(y, z, lipHeight - 0.005, 0, 0.005, 0.026);
    const mouth = feature(y, z, lipHeight, 0, 0.0029, 0.031);
    const nostril = feature(y, z, -0.024 - 0.002 * projection, 0.014 + 0.002 * boneWidth, 0.0034, 0.006);
    const smileLine = feature(y, z - 0.32 * (-y - 0.019), -0.04, 0.025, 0.024, 0.006);
    const jaw = feature(y, z, -0.084, 0.017, 0.014, 0.041);
    const philtrum = feature(y, z, -0.035, 0, 0.010, 0.005);
    const hollow = feature(y, z, -0.040, 0.061, 0.024, 0.024);
    const nose = (0.017 + 0.002 * projection) * noseTip + (0.014 + 0.002 * projection) * bridge
      + 0.009 * wing - 0.003 * nostril - 0.0015 * philtrum;
    const maxilla = feature(y, z, -0.043, 0, 0.020, 0.025);
    const midFace = 0.0055 * maxilla - 0.009 * socket + (0.010 + 0.004 * boneWidth) * cheek - 0.003 * smileLine
      - (0.005 + 0.003 * mouthSet) * hollow;
    const chin = (0.007 + projection * 0.003) * jaw + (0.0045 - 0.0015 * mouthSet) * upperLip
      + (0.004 + 0.0015 * mouthSet) * lowerLip - 0.002 * mouth;
    pos.setX(i, x + front * (nose + midFace + chin));
    const lower = THREE.MathUtils.smoothstep(-y, 0.012, 0.076);
    pos.setZ(i, pos.getZ(i) * (1 + 0.083 * boneWidth * lower - (0.050 + 0.032 * mouthSet) * hollow));
    pos.setY(i, y + front * (0.0025 * mouthSet * lower - 0.009 * projection * THREE.MathUtils.smoothstep(-y, 0.064, 0.10)));
    color.copy(flesh).lerp(stubble, front * THREE.MathUtils.smoothstep(-y, 0.042, 0.105) * 0.48);
    color.lerp(lips, front * Math.min(1, upperLip * 0.75 + lowerLip * 0.68 + mouth));
    color.multiplyScalar(1 - front * (0.15 * socket + nostril * 0.67 + mouth * 0.50 + smileLine * 0.12)); colors.push(color.r, color.g, color.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3)); g.computeVertexNormals(); return g;
}

const fabricDepth = { cap: 0.14, silk: 1, breeches: 1, saddlecloth: 0.32 };

/** Filtered twill and folds read at paddock distance and average out in a wide shot. */
export function wovenFabric(
  material: THREE.MeshStandardMaterial, cut: keyof typeof fabricDepth,
  { uSand, uSpray, uGroom }: Pick<CoatUniforms, "uSand" | "uSpray" | "uGroom">,
) {
  const relief = fabricDepth[cut];
  material.customProgramCacheKey = () => "woven-" + cut;
  const strain = new THREE.Uniform(new THREE.Vector2());
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, noise3DUniform(), { uGather: { value: relief }, uStrain: strain, uSand, uSpray, uGroom });
    const panel = "centroid varying vec2 vPanel; centroid varying vec3 vClothPoint;\n";
    shader.vertexShader = panel + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPanel = uv; vClothPoint = position;');
    const uniforms = "uniform float uGather; uniform vec2 uStrain; uniform vec2 uSand; uniform float uSpray; uniform vec3 uGroom;\n";
    shader.fragmentShader = '#define WEAVE_' + cut.toUpperCase() + '\n' + NOISE3D_GLSL + panel + uniforms + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 cp = vClothPoint;
      vec2 threads = noise3(cp * vec3(3.7, 9.1, 4.3)).rg - 0.5;
      float wrinkles = cp.y * 91.0 + 5.0 * sin(cp.x * 9.0) + 2.2 * sin(cp.z * 17.0 + cp.x * 4.0)
        + 0.94 * sin(24.0 * cp.x - cp.y * 17.0);
      float tension = 0.5 + 0.5 * sin(cp.x * 30.0 + cp.y * 16.0 + cp.z * 9.0);
      float fold = pow(0.5 + 0.5 * cos(wrinkles + 2.0 * tension), 5.0) * (0.18 + 0.82 * tension);
      fold *= uGather * (1.0 - smoothstep(0.5, 2.5, fwidth(wrinkles)));
      // Longer diagonal creases show at broadcast distance. A tight return
      // fold rises beside the shadow, like satin bunching under tension.
      float bias = 46.0 * cp.y - 29.0 * cp.x + 2.4 * sin(23.0 * cp.z + 16.0 * cp.x + cp.y * 6.0);
      float bunch = 0.5 + 0.5 * sin(bias);
      float pinch = pow(bunch, 4.0) * (0.44 + 0.56 * tension) * uGather;
      float distanceFade = 1.0 - smoothstep(0.56, 2.70, fwidth(bias));
      pinch *= distanceFade;
      // Filter the two thread directions in texture space, including
      // the shoulder and the curved cap where a single projected weave aliases.
      vec2 twill = noise3(cp * vec3(6.4, 8.1, 7.7)).rg - 0.5;
      float fibres = 1.0 - smoothstep(0.001, 0.006, length(fwidth(cp)));
      // Retain some broad folds beneath the tailored sleeve pattern.
      #if defined(WEAVE_SILK)
        fold *= 0.30;
        pinch *= 0.45;
      #elif defined(WEAVE_BREECHES)
        fold = 0.0;
        pinch = 0.0;
      #elif defined(WEAVE_SADDLECLOTH)
        fibres = 1.0;
      #endif
      diffuseColor.rgb *= 0.978 - 0.25 * fold - 0.27 * pinch + 0.13 * threads.r + 0.25 * twill.g * fibres;
      float ridge = 0.0;
      float finish = 0.0;
      #ifdef WEAVE_SADDLECLOTH
        // Occlusion from the cantle and skirt on the number cloth.
        float cantle = smoothstep(1.64, 1.80, cp.y) * smoothstep(-0.54, -0.32, cp.x);
        float flap = smoothstep(0.00, 0.13, cp.x) * smoothstep(1.51, 1.68, cp.y);
        diffuseColor.rgb *= 1.0 - 0.44 * max(cantle, flap);
        // Fold the cut edges under the two rows of topstitching. Both
        // sides have their own UV orientation; measure from the nearer edge.
        float edge = min(0.712 * min(vPanel.x, 1.0 - vPanel.x), 0.55 * vPanel.y);
        float pixel = max(0.0007, 0.57 * length(fwidth(cp)));
        float welt = 1.0 - smoothstep(0.002, 0.006 + pixel, abs(edge - 0.006));
        float inset = 1.0 - smoothstep(0.0, 0.004 + pixel, abs(edge - 0.022));
        float binding = (1.0 - smoothstep(0.004, 0.018, pixel)) * (1.0 - smoothstep(0.91, 1.0, vPanel.y));
        float roll = (welt - inset) * binding;
        diffuseColor.rgb *= 1.0 + 0.21 * roll;
        ridge -= 0.83 * roll;
        // The number print shares the deformation and remains matte.
        float ink = smoothstep(0.36, 0.82, dot(diffuseColor.rgb, vec3(0.25,0.62,0.13)));
        // 鞍の下から後ろの裾に扇状に広がる折り目。インクと布は同じ面に沿う。
        float pull = smoothstep(-0.06, 0.44, -cp.x) * (1.0 - smoothstep(0.74, 0.95, vPanel.y));
        float fan = atan(vPanel.y * 0.48 - 0.37, max(0.03, 0.14 - cp.x));
        float dart = 31.0 * fan + 0.68 * sin(17.0 * cp.x + 4.0 * fan) + 2.0 * uGroom.z;
        float resolve = pull * (1.0 - smoothstep(0.7, 2.4, fwidth(dart)));
        float pinchLine = resolve * pow(0.5 + 0.5 * sin(dart), 6.0);
        float rolledEdge = resolve * pow(0.5 + 0.5 * sin(dart - 1.45), 3.0);
        ridge += 1.18 * pinchLine - 0.85 * rolledEdge;
        diffuseColor.rgb *= 1.0 - 0.24 * pinchLine + 0.13 * rolledEdge;
        finish = 0.09 * ink - 0.10 * welt * binding - 0.12 * rolledEdge;
      #elif defined(WEAVE_CAP)
        // The peak, button and bridle trim share this material but only
        // the shell carries six bias-cut panels. Follow the original UVs
        // so the stitching stays centred even over the gathered cloth.
        float shell = 1.0 - step(-1.5, vPanel.x);
        float radial = 6.2831853 * (vPanel.x + 2.5);
        float crown = shell * (1.0 - smoothstep(0.73, 0.94, vPanel.y));
        float join = abs(sin(radial * 3.0));
        float aa = fwidth(join);
        float cord = (1.0 - smoothstep(0.01, 0.092 + aa, join)) * crown * min(1.0, 0.19 / max(0.001, aa));
        // Paired stitching beside each seam and short, irregular gathers
        // in the cloth where it tucks under the helmet elastic.
        float thread = (1.0 - smoothstep(0.0, 0.028 + aa, abs(join - 0.112))) * crown;
        thread *= 1.0 - smoothstep(0.014, 0.095, aa);
        float low = shell * (1.0 - smoothstep(0.10, 0.41, vPanel.y));
        float pucker = 29.0 * radial + 0.73 * sin(17.0 * radial + 69.0 * cp.y);
        float gathers = pow(0.5 + 0.5 * sin(pucker), 4.0) * low * (1.0 - smoothstep(0.9, 2.7, fwidth(pucker)));
        diffuseColor.rgb *= 1.0 - 0.38 * cord - 0.13 * (1.0 - shell) - 0.24 * gathers - 0.14 * thread;
        ridge = 0.27 * cord - 0.12 * thread + 0.31 * gathers;
        if (vPanel.x < -0.5) {
          // Tension eases into broad flutes between the stitched panels.
          // The bottom edge folds inward behind the black elastic.
          float flute = cos(12.0 * radial + 1.9 * sin(7.0 * radial + 24.0 * cp.y));
          float fluteAA = 1.0 - smoothstep(0.38, 2.3, 12.0 * fwidth(radial));
          float roll = low * (0.25 + 0.12 * flute * fluteAA) + 0.16 * (1.0 - shell);
          float button = shell * smoothstep(0.88, 0.97, vPanel.y);
          diffuseColor.rgb *= 0.63 * (1.0 - roll - 0.29 * button);
          ridge += 1.45 * roll + 0.28 * cord;
        }
        finish = 0.065;
      #elif defined(WEAVE_SILK)
        // A white warp shows through saturated dyes. Keep the original
        // colours while leaving headroom for the sun on a tight shoulder.
        float dye = dot(diffuseColor.rgb, vec3(0.213, 0.715, 0.072));
        float saturation = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b) - dye;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dye), 0.12 + 0.09 * saturation)
          * (0.84 - 0.17 * dye - 0.09 * saturation);
        // Tension fans radiate from the sleeve head and the tucked waist.
        // Follow the cut panels, including the cloth attached to the elbow.
        float jacket = step(0.40, vPanel.y);
        float along = mix((0.39 - vPanel.y) * 2.591, (vPanel.y - 0.405) * 1.695, jacket);
        float angle = vPanel.x * 6.2831853;
        float side = abs(sin(angle));
        float elbow = 1.0 - smoothstep(0.0, 0.25, abs(along - 0.60));
        float waist = 1.0 - smoothstep(0.10, 0.49, along);
        float shoulder = (1.0 - jacket) * (1.0 - smoothstep(0.04, 0.36, along));
        float gathering = mix(0.29 + 0.70 * elbow + 0.31 * shoulder, 0.22 + 0.60 * waist + 0.34 * side, jacket);
        float tensionPull = uStrain.x * (1.0 - 2.0 * jacket);
        // The cuff and collar are sewn shut. Only the loose span responds
        // to the hand returning, so folds cannot scroll over either edge.
        float slack = sin(3.14159265 * along);
        float arc = along * mix(79.0, 62.0, jacket) + slack * (1.16 * tensionPull + 0.47 * uStrain.y)
          + 4.1 * sin(2.0 * angle + along * 5.5) + 1.35 * sin(angle + along * 21.0)
          + 0.56 * sin(5.0 * angle + along * 16.0);
        float gate = (1.0 - smoothstep(0.85, 2.8, fwidth(arc))) * gathering;
        float pleat = gate * pow(0.5 + 0.5 * cos(arc), 4.0);
        ridge = pleat - 0.63 * gate * pow(0.5 + 0.5 * cos(arc - 1.65), 3.0);
        float shade = jacket * smoothstep(0.03, 0.11, cp.x) * (0.27 + 0.20 * side);
        // The underside of the curved sleeve catches light reflected off
        // the body, while a broad fold falls back from the sleeve head.
        float underArm = (1.0 - jacket) * (1.0 - smoothstep(-0.91, 0.22, cos(angle)));
        shade += underArm * (0.10 + 0.22 * shoulder);
        float axilla = smoothstep(0.50, 0.83, along) * smoothstep(0.45, 0.97, side);
        shade += jacket * (0.28 * axilla + 0.24 * smoothstep(0.87, 1.0, along));
        // The raised sleeve screens the shirt from skylight beneath the arm.
        vec2 cap = (cp.xy - vec2(-0.026, 0.131)) / vec2(0.084, 0.078);
        float contact = jacket * smoothstep(0.075, 0.140, abs(cp.z))
          * (1.0 - smoothstep(1.0, 1.55, length(cap)));
        shade += contact * (0.16 + 0.18 * smoothstep(-0.012, 0.065, cp.x));
        float aa = max(0.001, fwidth(along));
        float seam = shoulder * (1.0 - smoothstep(0.0, 0.009 + aa, along)) * min(1.0, 0.014 / aa);
        float cuff = (1.0 - jacket) * abs(along - 0.928);
        float trim = (1.0 - jacket) * (1.0 - smoothstep(0.0, 0.006 + aa, cuff)) * min(1.0, 0.008 / aa);
        float fillet = shoulder * (1.0 - smoothstep(0.001, 0.004 + aa, abs(along - 0.015))) * min(1.0, 0.007 / aa);
        shade += 0.54 * seam + 0.27 * trim - 0.18 * fillet;
        ridge += 0.41 * seam + 0.29 * trim - 0.21 * fillet;
        // Bias-cut sleeves taper from the upper arm to a gathered cuff.
        // Stitching runs along the inside edge of the flattened seam.
        float under = cos(angle) + 0.49 - 0.16 * sin(5.7 * along - 1.4);
        float roll = max(fwidth(under), 0.001);
        float tape = (1.0 - jacket) * smoothstep(0.18, 0.25, along) * (1.0 - smoothstep(0.90, 0.93, along));
        float facing = tape * (1.0 - smoothstep(0.02, 0.105 + roll, abs(under))) * min(1.0, 0.15 / roll);
        float stitch = tape * (1.0 - smoothstep(0.0, 0.023 + roll, abs(under - 0.068))) * min(1.0, 0.04 / roll);
        float thread = smoothstep(-0.53, 0.2, cos(798.0 * along)) * (1.0 - smoothstep(0.001, 0.003, aa));
        float cuffRib = (1.0 - jacket) * smoothstep(0.929, 0.946, along) *
          (0.5 + 0.5 * cos(42.0 * angle)) * (1.0 - smoothstep(0.015, 0.09, fwidth(angle)));
        shade += 0.23 * facing + 0.20 * cuffRib - 0.31 * stitch * thread;
        ridge += 0.39 * facing + 0.12 * cuffRib - 0.11 * stitch;
        // Bias folds taper out of the armhole as the hand reaches. Their
        // crest catches a narrower reflection than the shaded valley.
        float sleevePull = cos(angle) * 2.25 + 0.57 * sin(3.0 * angle) - along * (8.0 + 1.3 * tensionPull);
        float crossBack = 6.4 * cos(angle) + along * (6.3 + slack * tensionPull) + 0.49 * sin(31.0 * cp.y);
        float pull = mix(sleevePull, crossBack, jacket);
        float biasFold = 3.8 * pull + 0.64 * sin(5.8 * pull + 6.0 * along);
        float backPanel = jacket * (0.31 + 0.23 * side) * smoothstep(0.0, 0.22, along);
        float drape = (shoulder * smoothstep(0.0, 0.035, along) + backPanel) * (1.0 - smoothstep(0.58, 1.65, fwidth(biasFold)));
        float trough = drape * pow(0.5 + 0.5 * sin(biasFold), 5.0);
        float crest = drape * pow(0.5 + 0.5 * sin(biasFold - 1.4), 4.0);
        // Long folds lead from the armpit to the waistband and from the
        // elbow towards the wrist, anchored to the ends of each panel.
        float biasCut = 3.5 * angle + along * mix(-4.5, 6.8, jacket);
        float fan = 2.0 * biasCut + sin(2.0 * angle + 7.0 * along) + 1.4 * slack * tensionPull;
        float loose = slack * (0.42 + 0.48 * gathering) * (1.0 - smoothstep(0.87, 2.8, fwidth(fan)));
        float valley = loose * pow(0.5 + 0.5 * cos(fan), 5.0);
        float lip = loose * pow(0.5 + 0.5 * cos(fan - 1.26), 3.0);
        ridge += 1.15 * valley - 0.86 * lip;
        diffuseColor.rgb *= 1.0 - 0.27 * valley + 0.13 * lip;
        ridge += 0.78 * trough - 0.53 * crest;
        diffuseColor.rgb *= 1.0 - 0.33 * trough + 0.12 * crest;
        finish = 0.012 + 0.084 * gathering + 0.055 * pleat - 0.066 * crest + 0.10 * valley - 0.095 * lip;
        diffuseColor.rgb *= (1.0 - min(0.88, shade)) * (1.0 - 0.37 * pleat + 0.095 * gate * sin(arc));
      #elif defined(WEAVE_BREECHES)
        // Damp cotton at the knee. Filter the paired outseam before it
        // becomes sub-pixel, keeping the white fabric clean in a long shot.
        float knee = smoothstep(0.26, 0.419, vPanel.x);
        float outside = smoothstep(0.105, 0.167, abs(cp.z));
        float panel = outside * (1.0 - knee) * smoothstep(-0.075, 0.024, vPanel.x);
        float seam = vPanel.y + 0.008 * sin(13.5 * vPanel.x) - 0.015;
        float edge = abs(abs(seam) - 0.004);
        float aa = max(0.00025, fwidth(seam));
        float welt = (1.0 - smoothstep(0.0, 0.0018 + aa, edge)) * min(1.0, 0.0028 / aa);
        // The stretch panel lies taut along the thigh. Short oblique folds
        // fan out beside the knee and under the waistband as the leg flexes.
        float upper = (1.0 - smoothstep(0.022, 0.149, abs(vPanel.x - 0.026)));
        float pull = 0.86 * knee + 0.42 * upper;
        float arc = 143.0 * vPanel.x + (42.0 + 105.0 * upper) * vPanel.y
          + 1.9 * sin(38.0 * vPanel.y + 7.0 * vPanel.x) - 1.6 * sin(31.0 * vPanel.x + 14.0 * cp.z);
        float resolved = 1.0 - smoothstep(0.74, 3.0, fwidth(arc));
        float tuck = pull * resolved * pow(0.5 + 0.5 * sin(arc), 5.0);
        // Longer folds run along the quadriceps and break up at the
        // outseam. The inside of the bent knee gathers into finer darts.
        float diagonal = 69.0 * vPanel.x - 112.0 * vPanel.y + 1.8 * sin(28.0 * vPanel.x + 7.0 * vPanel.y);
        float crease = (1.0 - smoothstep(0.54, 2.7, fwidth(diagonal))) * (1.0 - 0.37 * upper) *
          (0.44 + 0.44 * sin(14.0 * vPanel.y + 12.0 * vPanel.x)) * outside;
        float dart = crease * pow(0.5 + 0.5 * cos(diagonal), 5.0);
        float piping = 1.0 - smoothstep(0.0, 0.004 + aa, abs(seam));
        diffuseColor.rgb *= 0.76 * (1.0 - 0.42 * panel * welt - 0.34 * tuck - 0.24 * dart)
          * (1.0 - 0.43 * (1.0 - outside)) * (1.0 - knee * (0.15 + 0.15 * threads.g));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.76, 0.73, 0.69), upper * (1.0 - smoothstep(0.01, 0.08, seam)));
        ridge = 0.93 * tuck - 0.32 * panel * piping + 0.31 * panel * welt + 0.81 * dart;
        finish = 0.064;
      #endif
      // Accumulated kickback is shared with the muzzle. Sample the fabric
      // before skinning so the flecks remain on the same folds in replays.
      if (uSand.x > 0.0) {
        float wet = uSand.y;
        #if defined(WEAVE_SADDLECLOTH)
          float hem = 1.0 - smoothstep(0.0, 0.34, vPanel.y);
          float load = uSand.x * (0.04 + 0.42 * hem) + 0.32 * uSpray;
        #elif defined(WEAVE_BREECHES)
          float load = uSpray * (0.51 + 0.65 * knee) + 0.16 * knee * uSand.x;
        #elif defined(WEAVE_SILK)
          float load = uSpray * (0.83 - 0.52 * jacket);
        #else
          float load = 0.29 * uSpray;
        #endif
        vec4 mud = noise3(cp * vec3(6.1, 4.7, 5.1) + uGroom);
        float speck = 1.0 - smoothstep(0.025, 0.20, mud.b - 0.13 * mud.a + 0.35 * threads.g);
        float spray = smoothstep(0.44, 0.66, mud.r + 0.49 * twill.r);
        float stain = 0.044 + 0.23 * spray + 0.28 * smoothstep(0.18, 0.38, twill.g + threads.r);
        float deposit = min(0.93, load * (stain + (0.37 + 0.69 * wet) * speck * (0.48 + 0.75 * spray)));
        vec3 earth = mix(vec3(0.34, 0.232, 0.136), vec3(0.095, 0.058, 0.036), wet);
        diffuseColor.rgb = mix(diffuseColor.rgb, earth * (0.51 + mud.g), deposit);
        finish -= 0.24 * deposit * wet;
      }
    `).replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      #if defined(WEAVE_SILK) && defined(USE_SHEEN)
        // Light grazing the dyed filaments takes on the racing colour.
        material.sheenColor *= (0.38 + 0.55 * sqrt(max(vec3(0.0), diffuseColor.rgb))) * (1.0 - 0.49 * shade);
        material.sheenRoughness = clamp(0.69 + 0.14 * trough - 0.12 * crest + 0.07 * twill.r, 0.50, 0.91);
      #endif
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + 0.12 * threads.g + uGather * (0.13 * fold - 0.09 * tension) + finish, 0.39, 0.97);
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
      vec3 tx = cross(dy, normal), ty = cross(normal, dx);
      float det = dot(dx, tx);
      // Relief varies with the cut of the garment and fades to flat in a long shot.
      float height = -0.0023 * ridge + 0.0036 * fold - 0.0040 * pinch + fibres * (0.00024 * threads.r + 0.00022 * twill.r);
      normal = normalize(max(abs(det), 1e-12) * normal - sign(det) * (tx * dFdx(height) + ty * dFdy(height)));
    `);
  };
  return Object.assign(material, { strain });
}
