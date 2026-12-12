import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VISION_WIDTH, VISION_HEIGHT, VISION_CENTER_Y } from "./visionDimensions";
import { takeNode } from "./models";
import { createConcreteMaterial } from "./props";
import { createRustyMetalMaterial } from "./rust";
import type { CourseUniforms } from "./surfaceCommon";

// ターフビジョンの構造物（筐体・枠・柱・キャットウォーク・背面パネル）。
// Blender で作った public/models/turf-vision.glb を、シーン側のマテリアルに差し替えて置く。
// 柱・縁・開口を別々に合わせて、筐体の厚みや保守通路の奥行きを維持する。
const half = VISION_WIDTH / 2;
const sill = VISION_CENTER_Y - VISION_HEIGHT / 2;
const lintel = sill + VISION_HEIGHT;
const rim = 0.55;

function fitHousing(geometry: THREE.BufferGeometry) {
  // GLB の開口は x = ±18、y = 5..19、左右と上下の枠幅は 1.2 m。
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const u = Math.abs(x);
    const edge = u <= 18 ? u * half / 18 : half + (u - 18) * rim / 1.2;
    const height = y < 3.8 ? y * (sill - rim) / 3.8
      : y < 5 ? sill + (y - 5) * rim / 1.2
      : y <= 19 ? sill + (y - 5) * VISION_HEIGHT / 14
      : lintel + (y - 19) * rim / 1.2;
    position.setXY(i, Math.sign(x) * edge, height);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// 正面のアルミ外装をパネルごとに分ける。縁の影、通風口、点検台もまとめて 1 回で描く。
function serviceHardware() {
  const parts: { transform: THREE.Matrix4; color: string }[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, pitch = 0) => {
    const transform = new THREE.Matrix4().makeScale(w, h, d);
    if (pitch) transform.premultiply(new THREE.Matrix4().makeRotationX(pitch));
    parts.push({ transform: transform.setPosition(x, y, z), color });
  };
  const seal = "#191c20", cap = "#747e81", steel = "#a3a9a9", enamel = "#305c59";
  const span = VISION_WIDTH + rim * 2;
  const pitch = span / 21;
  for (let j = 0; j < 21; j++) {
    const x = -span / 2 + pitch * (j + 0.5);
    const color = ["#4d5355", "#484d51", "#484e50", "#4a4f52"][j % 4];
    for (const y of [lintel + rim / 2, sill - rim / 2]) {
      box(x, y, 0.168, pitch - 0.025, 0.43, 0.038, color);
      for (const dx of [-0.89, 0.89]) box(x + dx, y + 0.13, 0.203, 0.035, 0.035, 0.028, cap);
    }
    // 雨除けの折り返し、奥の暗い開口、手前に傾けた通風羽根。
    box(x, lintel + 0.24, 0.195, 1.42, 0.20, 0.018, seal);
    box(x, lintel + 0.348, 0.244, 1.45, 0.03, 0.14, "#676d70", 0.16);
    for (let k = 0; k < 3; k++) box(x, lintel + 0.17 + 0.058 * k, 0.224, 1.38, 0.02, 0.066, "#575e60", 0.4);
    box(x, sill - 0.365, 0.198, 0.36, 0.07, 0.024, seal);
  }
  for (const side of [-1, 1]) {
    const x = side * (half + rim / 2);
    for (let i = 0; i < 8; i++) {
      const y = sill + (i + 0.5) * VISION_HEIGHT / 8;
      box(x, y, 0.17, 0.42, VISION_HEIGHT / 8 - 0.032, 0.05, "#42494e");
      box(x + side * 0.12, y + 0.43, 0.203, 0.102, 0.184, 0.034, seal);
      box(x + side * 0.12, y + 0.46, 0.233, 0.066, 0.078, 0.034, cap);
    }
    box(side * (half + 0.045), VISION_CENTER_Y, 0.126, 0.089, VISION_HEIGHT, 0.22, seal);
    box(side * (half + 0.104), VISION_CENTER_Y, 0.216, 0.028, VISION_HEIGHT, 0.074, "#646d72");
    box(side * (half + 0.495), VISION_CENTER_Y, 0.231, 0.044, VISION_HEIGHT + 0.88, 0.078, cap);
  }
  box(0, lintel + 0.04, 0.205, span - 0.09, 0.08, 0.36, seal);
  box(0, lintel + 0.078, 0.379, span - 0.09, 0.041, 0.042, "#4d5354", 0.22);
  box(0, sill - 0.036, 0.121, span - 0.12, 0.072, 0.26, seal);
  box(0, lintel + rim, 0.17, span + 0.12, 0.081, 0.48, cap);
  box(0, lintel + rim - 0.052, 0.323, span + 0.06, 0.061, 0.12, seal);

  // 柱の奥に設備室の通気面を納める。斜材の手前に壁を立てると、
  // 支柱と奥のルーバーとの距離が失われるので、背面寄りに置く。
  const underside = sill - rim;
  const plinth = "#575e5c", recess = "#1d282a";
  box(0, 0.12, -1.11, span + 0.21, 0.54, 2.51, plinth);
  box(0, underside / 2, -2.01, span - 0.16, underside + 0.36, 0.26, recess);
  box(0, underside - 0.12, -0.19, span - 0.06, 0.19, 0.47, seal);
  box(0, underside - 0.075, 0.69, span, 0.092, 0.93, "#323c3f");
  for (let i = 0; i < 21; i++) {
    const x = -span / 2 + pitch * (i + 0.5);
    // 内側の影を残し、外側に下がる羽根の先端だけが光を拾う。
    for (let j = 0; j < 6; j++) {
      box(x, underside - 0.26 - 0.23 * j, -1.82, pitch - 0.063, 0.07, 0.23, "#475858", 0.43);
    }
    box(x - pitch / 2 + 0.022, underside / 2, -1.78, 0.06, underside, 0.21, "#394a4c");
    box(x, underside - 0.18, 0.45, 0.062, 0.071, 1.32, "#596466", -0.2);
  }
  for (const side of [-1, 1]) {
    const x = side * (span / 2 - 0.16);
    box(x, underside / 2, -1.05, 0.19, underside + 0.08, 2.21, "#3f4b50");
    box(x, underside / 2, 0.05, 0.24, underside, 0.11, cap);
    box(x, 0.49, -0.77, 0.48, 0.29, 1.99, plinth);
  }
  // GLBの4本の柱を抱く梁受け。コンクリートの台座は地表より下まで延ばす。
  for (const column of [-15, -5, 5, 15]) {
    const x = column * half / 18;
    box(x, sill - 0.63, -0.58, 1.52, 0.16, 0.58, "#363f42");
    box(x, sill - 0.73, -0.65, 1.18, 0.095, 0.44, "#555f63");
    box(x, 0.19, -1.15, 2.65, 0.81, 2.58, "#85877f");
    box(x, 0.62, -1.15, 2.48, 0.07, 2.46, "#b1aea0");
    for (const sign of [-1, 1]) box(x + 0.52 * sign, 1.21, -0.69, 0.089, 1.18, 0.22, "#80888a");
  }
  // 左袖に張り出す保守用の踊り場。手すりは庇の陰と日なたで塗色を分ける。
  const left = -span / 2 - 1.22;
  for (const dx of [-1.03, 1.03]) {
    for (const z of [-2.18, -0.11]) box(left + dx, 4.74, z, 0.129, 9.48, 0.129, enamel);
    box(left + dx, 7.55, 0.12, 0.052, 1, 0.052, steel);
  }
  for (const y of [2.07, 4.51, 7.04]) {
    box(left, y, -1, 2.54, 0.16, 2.57, enamel);
    for (const dy of [0.62, 1.02]) box(left, y + dy, 0.134, 2.37, 0.049, 0.049, steel);
    for (let i = -3; i <= 3; i++) box(left + i * 0.34, y + 0.54, 0.13, 0.031, 1, 0.032, cap);
  }
  box(left, 9.44, -1, 2.93, 0.17, 3.04, enamel);
  box(left, 9.29, -1, 2.71, 0.13, 2.81, "#22363a");
  box(left, 5.1, -1.96, 2, 8.2, 0.2, "#334846");
  for (const dx of [-0.38, 0.38]) box(left + dx, 3.85, -0.8, 0.052, 7.64, 0.052, cap);
  for (let i = 1; i < 23; i++) box(left, i * 0.305, -0.8, 0.74, 0.039, 0.039, steel);

  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ metalness: 0.26, roughness: 0.49 }), parts.length,
  );
  parts.forEach(({ transform, color }, i) => {
    mesh.setMatrixAt(i, transform);
    mesh.setColorAt(i, new THREE.Color(color));
  });
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

/**
 * turf-vision.glb の構造物を作る。ノードが欠けていたら例外にして、呼び出し側で簡易な枠のままにする
 * @returns 原点（画面の中心の真下の地面）を基準にしたグループ。+Z が画面の向く側
 */
export const createVisionStructure = (gltf: GLTF, uniforms: CourseUniforms) => {
  const node = takeNode(gltf, "TurfVisionStructure");
  if (!node?.parts.length) throw new Error("turf-vision.glb: TurfVisionStructure not found");
  const disposables: Array<{ dispose: () => void }> = [];
  const materials = new Map<string, THREE.Material>();
  const material = (name: string) => {
    const cached = materials.get(name);
    if (cached) return cached;
    let created: THREE.Material;
    switch (name) {
      case "FrameDark":
        created = createRustyMetalMaterial({ paint: "#26282c", rust: 0.08, scale: 1.2, roughness: 0.45, metalness: 0.4 });
        break;
      case "SteelGrey":
        created = createRustyMetalMaterial({ paint: "#a7abb0", rust: 0.16, scale: 1.4, roughness: 0.5, metalness: 0.4 });
        break;
      case "PanelBack":
        created = createRustyMetalMaterial({ paint: "#bfc2c5", rust: 0.1, scale: 1.2, roughness: 0.55, metalness: 0.3 });
        break;
      case "Concrete":
        created = createConcreteMaterial(uniforms, { color: "#b9b4ab" });
        break;
      case "Lamp":
        // 航空障害灯。ブルームで少し光って見える明るさ
        created = new THREE.MeshStandardMaterial({ color: "#ff2a1a", emissive: "#ff1a10", emissiveIntensity: 2.5 });
        break;
      default:
        created = new THREE.MeshStandardMaterial({ color: "#808080", roughness: 0.6 });
    }
    materials.set(name, created);
    disposables.push(created);
    return created;
  };

  const group = new THREE.Group();
  for (const part of node.parts) {
    fitHousing(part.geometry);
    const mesh = new THREE.Mesh(part.geometry, material(part.materialName));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(part.geometry);
  }
  const hardware = serviceHardware();
  group.add(hardware);
  disposables.push(hardware, hardware.material, hardware.geometry);
  return { group, dispose: () => disposables.forEach((d) => d.dispose()) };
};
