import * as THREE from "three";
import { makeCanvas, toSignTexture } from "./courseSignTextures";

/** The clock occupies the upper square of the atlas. The smaller circle
 * below it covers the lens assemblies on both timing platforms. */
function timingFaces() {
  const { canvas, ctx } = makeCanvas(384, 512);
  ctx.fillStyle = "#38473f";
  ctx.fillRect(0, 0, 384, 512);
  ctx.translate(192, 192);
  const disc = (r: number, paint: string | CanvasGradient) => {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.fill();
  };
  const casePaint = ctx.createLinearGradient(0, -192, 0, 192);
  casePaint.addColorStop(0, "#c4c3b6");
  casePaint.addColorStop(0.18, "#f5f1e9");
  casePaint.addColorStop(0.74, "#b5b6a7");
  casePaint.addColorStop(1, "#73796e");
  disc(188, casePaint);
  ctx.fillStyle = "#9b2732";
  ctx.font = "bold 25px sans-serif";
  ctx.textAlign = "center";
  ctx.save();
  ctx.rotate(-0.525);
  for (const letter of "NAKAYAMA") {
    ctx.fillText(letter, 0, -153);
    ctx.rotate(0.15);
  }
  ctx.restore();
  disc(147, "#72786d");
  disc(142, "#172426");
  const dial = ctx.createLinearGradient(0, -138, 0, 138);
  dial.addColorStop(0, "#627c82");
  dial.addColorStop(0.12, "#a1aaa6");
  dial.addColorStop(0.51, "#cecec4");
  dial.addColorStop(1, "#929d90");
  disc(137, dial);
  ctx.fillStyle = "#132630";
  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    ctx.fillRect(major ? -4 : -1, -132, major ? 8 : 2, major ? 26 : 10);
    ctx.rotate(Math.PI / 30);
  }
  disc(15, "#243b45");
  ctx.translate(0, 256);
  disc(64, "#1b242b");
  disc(58, "#707c82");
  disc(53, "#192325");
  disc(42, "#454947");
  const reflection = ctx.createLinearGradient(0, -36, 0, 36);
  reflection.addColorStop(0, "#aabdce");
  reflection.addColorStop(0.35, "#214052");
  reflection.addColorStop(0.51, "#081423");
  reflection.addColorStop(1, "#314239");
  disc(36, reflection);
  disc(17, "#101b26");
  ctx.translate(12, -19);
  disc(7, "#b8ceda");
  return toSignTexture(canvas);
}

function housing(radius: number, depth: number, lens: boolean) {
  const drum = new THREE.CylinderGeometry(radius, radius, depth, lens ? 16 : 48).rotateX(Math.PI / 2);
  const { position, uv, normal } = drum.attributes;
  const scale = (lens ? 64 : 192) / radius, y = lens ? 64 : 320;
  for (let i = 0; i < position.count; i++) {
    if (normal.getZ(i) > 0.99) {
      uv.setXY(i, (192 + position.getX(i) * scale) / 384, (y + position.getY(i) * scale) / 512);
    } else uv.setXY(i, 0, 0);
  }
  return drum;
}

// Detached from the permanent arch, so the equipment never intersects
// its crest. Both platforms stand behind the flower beds (-Z).
export function createFinishTiming() {
  const group = new THREE.Group();
  const block = new THREE.BoxGeometry();
  const paint = new THREE.MeshStandardMaterial({ roughness: 0.52, metalness: 0.17 });
  const mountX = 2.52;
  const pieces: [number, number, number, number, number, number, string, number?][] = [];
  // Behind the lip of the arch, tie the timing column to the lintel.
  pieces.push([0, 4.27, 0.13, 0.34, 0.13, 0.25, "#385954"]);
  for (const side of [-1, 1]) {
    const x = 0.93 * side;
    pieces.push(
      [x, 0.34, 0.36, 0.492, 0.36, 0.50, "#203841"],
      [x, 0.53, 0.36, 0.502, 0.038, 0.51, "#a0aaab"],
    );
  }
  const map = timingFaces();
  const enamel = new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.14 });
  const barrel = housing(0.119, 0.119, true);
  const rigs = [[-1.86, 3.45, 0.64], [mountX, 4.43, 1.09]];
  const lenses = new THREE.InstancedMesh(barrel, enamel, rigs.length);
  lenses.receiveShadow = true;
  group.add(lenses);
  for (const [index, [x, height, span]] of rigs.entries()) {
    const z = -1.57;
    const steps = Math.round(height / 0.91);
    for (const side of [-1, 1]) {
      pieces.push(
        [x + side * span / 2, height / 2, z, 0.086, height, 0.18, "#a0abab"],
        [x + side * span / 2, height / 2, z - 0.34, 0.065, height, 0.11, "#889492"],
        [x + side * span / 2, height / 2, z - 0.17, 0.09, 0.051, 0.52, "#9da8ab"],
        [x + side * span / 2, 0.13, z, 0.21, 0.42, 0.52, "#6b7876"],
      );
    }
    const rise = height / steps;
    for (let i = 0; i < steps; i++) {
      pieces.push([x, (i + 0.5) * rise, z, 0.058, Math.hypot(rise, span), 0.071,
        "#9cacaf", (i % 2 ? 1 : -1) * Math.atan2(span, rise)]);
      if (i > 0) {
        const leg = x + (i % 2 ? 1 : -1) * span / 2;
        pieces.push([leg, i * rise, z + 0.06, 0.114, 0.131, 0.082, "#7b8b8f"]);
      }
    }
    // Deck, mounting plate, motor, hood and lens behind the hood lip.
    pieces.push(
      [x, height, z, span + 0.32, 0.135, 0.94, "#abb2ae"],
      [x, height + 0.081, z, span + 0.34, 0.04, 0.99, "#657577"],
      [x, height + 0.129, z, 0.441, 0.061, 0.48, "#47545a"],
      [x, height + 0.195, z, 0.215, 0.11, 0.29, "#839194"],
      [x, height + 0.256, z, 0.355, 0.043, 0.46, "#313a3e"],
      [x, height + 0.42, z - 0.02, 0.46, 0.31, 0.79, "#bcc2be"],
      [x, height + 0.572, z, 0.48, 0.023, 0.83, "#4a555b"],
      [x, height + 0.608, z + 0.069, 0.52, 0.053, 1.02, "#c1cdcf"],
      [x, height + 0.425, z + 0.39, 0.375, 0.245, 0.089, "#343b3e"],
    );
    lenses.setMatrixAt(index, new THREE.Matrix4().makeTranslation(x, height + 0.423, z + 0.47));
  }
  const equipment = new THREE.InstancedMesh(block, paint, pieces.length);
  const matrix = new THREE.Matrix4(), size = new THREE.Vector3();
  pieces.forEach(([x, y, z, w, h, d, tint, angle = 0], i) => {
    equipment.setMatrixAt(i, matrix.makeRotationZ(angle).scale(size.set(w, h, d)).setPosition(x, y, z));
    equipment.setColorAt(i, new THREE.Color(tint));
  });
  equipment.castShadow = equipment.receiveShadow = true;
  group.add(equipment);

  const drum = housing(0.812, 0.31, false);
  const clock = new THREE.Mesh(drum, enamel);
  clock.position.set(mountX, 3.54, -1.32);
  clock.castShadow = clock.receiveShadow = true;
  group.add(clock);
  const hands = new THREE.InstancedMesh(block, paint, 2);
  hands.setColorAt(0, new THREE.Color("#171e25"));
  hands.setColorAt(1, new THREE.Color("#20262c"));
  hands.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.18), 0.53);
  clock.add(hands);
  // Local afternoon venue time, independent of the race stopwatch.
  let second = -1;
  function update(elapsed: number) {
    if (second === Math.floor(elapsed)) return;
    second = Math.floor(elapsed);
    const hour = 15 + 39 / 60 + second / 3600;
    for (let i = 0; i < 2; i++) {
      const a = -Math.PI * 2 * (i ? hour : hour / 12);
      const length = i ? 0.57 : 0.39;
      const pivot = length * 0.5 - 0.07;
      hands.setMatrixAt(i, matrix.makeRotationZ(a).scale(size.set(i ? 0.036 : 0.055, length, 0.017))
        .setPosition(-pivot * Math.sin(a), pivot * Math.cos(a), 0.17 + i * 0.018));
    }
    hands.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { group, update, dispose() {
    equipment.dispose(); hands.dispose(); lenses.dispose(); barrel.dispose(); drum.dispose(); block.dispose();
    map.dispose(); enamel.dispose(); paint.dispose();
  } };
}
