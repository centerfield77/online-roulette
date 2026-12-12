import * as THREE from "three";
import { NAKAYAMA_DIRT } from "../../../utils/trackPath";
import { pavilion, serviceOffset } from "./infieldLayout";
import { createConcreteMaterial } from "./props";
import type { CourseUniforms } from "./surfaceCommon";

// The roof terrace on the infield side, the low service buildings beyond it
// and the enclosure beside the maintenance loop. Distinct layers in the
// telephoto shots, but only two batches of opaque architecture.
export function createInfield(groundAt: (x: number, z: number) => number, uniforms: CourseUniforms) {
  const group = new THREE.Group();
  const unit = new THREE.BoxGeometry();
  const material = createConcreteMaterial(uniforms, { color: "#ffffff", joints: true, jointSpacing: 2.9 });
  const rail = new THREE.MeshStandardMaterial({ roughness: 0.64 });
  const glass = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.52 });
  const windows: THREE.Matrix4[] = [];
  const pose = new THREE.Object3D();
  const matrices: THREE.Matrix4[] = [], colors: THREE.Color[] = [];
  const light = "#e0ddd2", fascia = "#c4c8bd", shadow = "#414c4e";
  const teal = "#36716a", green = "#305a49";
  const meshes: THREE.InstancedMesh[] = [];
  function box(x: number, y: number, z: number, w: number, h: number, d: number,
    tint: string | typeof glass, yaw = 0, pitch = 0, roll = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(pitch, yaw, roll, "YXZ");
    pose.scale.set(w, h, d);
    pose.updateMatrix();
    if (typeof tint !== "string") {
      windows.push(pose.matrix.clone());
      return;
    }
    matrices.push(pose.matrix.clone());
    colors.push(new THREE.Color(tint));
  }
  function flush(name: string, finish: THREE.Material) {
    const mesh = new THREE.InstancedMesh(unit, finish, matrices.length);
    mesh.name = name;
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, colors[i]);
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    meshes.push(mesh);
    group.add(mesh);
    matrices.length = colors.length = 0;
  }

  const {x, z, width, depth} = pavilion;
  const edge = z - depth / 2;
  box(x, 1.79, z, width, 4.0, depth, "#303b3d");
  box(x, 0.32, z, width + 3, 0.68, depth + 3, fascia);
  box(x, 3.71, z, width + 5, 0.4, depth + 5, light);
  box(x, 4.02, z, width + 5.15, 0.22, depth + 5.15, teal);
  box(x, 4.18, z, width + 4.9, 0.10, depth + 4.9, fascia);
  box(x, 3.48, edge-1.21, width+4.8, 0.08, 2.45, shadow);
  box(x, 3.55, edge-2.48, width+5, 0.12, 0.15, green);
  box(x, 0.65, edge-0.91, width+2, 0.09, 0.75, shadow);
  // Open stairwells at either end and a raised clerestory over the hall.
  for (const sign of [-1, 1]) {
    const tower = x + sign * (width / 2 - 5);
    box(tower, 3.8, z, 8.8, 7.8, 13, fascia);
    box(tower, 6.86, z, 9, 1.27, 13.2, glass);
    box(tower, 7.72, z, 9.9, 0.45, 14.2, light);
    box(tower, 7.99, z, 10.1, 0.14, 14.4, green);
    for (let j = -3; j <= 3; j++) box(tower+j*1.22, 6.88, z-6.63, 0.12, 1.26, 0.15, light);
    for (let step = 0; step < 18; step++) {
      const rise = 4.24 * (step + 1) / 18;
      const sx = tower - sign * (17.2 - step * 0.43);
      box(sx, rise / 2, edge - 3.57, 0.45, rise, 2.7, fascia);
      if (step % 3 === 0 || step === 17) box(sx, rise + 0.46, edge - 4.87, 0.06, 0.98, 0.06, shadow);
    }
    box(tower - sign * 13.54, 3.16, edge - 4.87, 8.82, 0.075, 0.085, shadow, 0, 0, sign * 0.50);
    box(tower - sign * 10.6, 4.08, edge - 2.41, 2.9, 0.3, 5.2, light);
  }
  box(x, 5.22, z+3, width - 32, 2.03, 7.9, glass);
  box(x, 6.39, z+3, width - 30, 0.31, 8.8, fascia);
  box(x, 6.59, z+3, width - 29.8, 0.11, 8.98, teal);
  for (let i = 0; i <= 40; i++) {
    const dx = width * (i / 40 - 0.5);
    box(x+dx, 2.08, edge-0.65, 0.31, 3, 0.49, fascia);
    if (i < 40) {
      box(x+dx+1.45, 1.94, edge-0.02, 2.78, 2.47, 0.06, glass);
      box(x+dx+1.45, 1.88, edge-0.09, 0.065, 2.43, 0.07, fascia);
      box(x+dx+1.45, 2.62, edge-0.09, 2.78, 0.07, 0.07, fascia);
      box(x+dx+1.45, 3.06, edge-0.58, 2.7, 0.32, 0.13, i % 8 < 4 ? teal : "#808f86");
      box(x+dx+1.45, 3.26, edge-1.01, 2.78, 0.06, 0.9, shadow);
      box(x+dx, 3.22, edge-1.49, 0.12, 0.2, 2.04, "#758480");
    }
    box(x+dx, 4.81, edge-2.33, 0.079, 1.18, 0.079, shadow);
    if (Math.abs(dx) < 41) box(x+dx, 5.27, z-0.99, 0.14, 1.94, 0.24, light);
  }
  for (const height of [4.66, 5.39]) box(x, height, edge-2.33, width, 0.078, 0.085, light);

  // Light tensile shade canopies over the end bays. A dark soffit and slim
  // rafters keep their outline legible at long focal lengths.
  for (const side of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const centre = x + side * (18 + 8 * j);
      for (const sign of [-1, 1]) {
        box(centre + sign * 1.98, 8.14, edge + 2.3, 4.17, 0.16, 8.3, light, 0, -0.03, -sign * 0.27);
        box(centre + sign * 1.98, 7.98, edge - 1.71, 4.12, 0.10, 0.12, shadow, 0, 0, -sign * 0.27);
      }
      box(centre - side * 4, 5.92, edge - 1.42, 0.145, 3.58, 0.145, light);
      box(centre, 5.98, edge + 5.62, 0.15, 3.62, 0.15, light);
    }
    box(x + side*46, 5.92, edge-1.42, 0.145, 3.58, 0.145, light);
  }
  for (const [cx, cz, span] of [[-3, 157, 33], [61, 206, 28], [319, 215, 48], [353, 132, 34]]) {
    box(cx, 1.48, cz, span, 3.24, 8, "#939d95");
    box(cx, 2.22, cz, span + 0.09, 1.39, 8.08, glass);
    for (const sign of [-1,1]) {
      box(cx, 3.69, cz+sign*2.35, span+1.63, 0.26, 4.89, sign < 0 ? teal : green, 0, sign*0.235);
    }
    for (let i = -span/2; i <= span/2; i += 3.2) {
      box(cx+i, 1.63, cz-4.06, 0.21, 3.31, 0.25, light);
    }
  }
  flush("Nakayama infield terrace", material);
  for (const window of windows) {
    const x = window.elements[12];
    const shaded = 0.6 + 0.18 * Math.sin(0.69 * x) + 0.17 * Math.sin(7.4 * x);
    matrices.push(window);
    colors.push(new THREE.Color("#56747b").multiplyScalar(shaded));
  }
  flush("Infield glazing", glass);

  // The steeplechase enclosures have their own low white rail. Leave long
  // gaps at the patrol tower, pedestrian crossings and vehicle turnouts.
  const path = NAKAYAMA_DIRT;
  const segment = 4;
  const at = (s: number) => path.pointAt(s, serviceOffset + 3.64);
  let a = at(0), y = groundAt(a.x,a.z), previous = false;
  for (let s = segment; s < path.circumference; s += segment) {
    const b = at(s), h = groundAt(b.x,b.z);
    const enclosed = s % 120 > 15 && (s < 44 || s > 174) && Math.abs(s - 288) > 7;
    if (enclosed || previous) box(a.x, y+0.44, a.z, 0.111, 1.03, 0.111, green);
    if (enclosed) {
      const dx = b.x - a.x, dz = b.z - a.z, span = Math.hypot(dx,dz);
      box((a.x+b.x)/2, (y+h)/2+0.89, (a.z+b.z)/2, span+0.045, 0.112, 0.1, light,
        Math.atan2(-dz,dx), 0, Math.atan2(h-y,span));
    }
    previous = enclosed;
    a = b;
    y = h;
  }
  if (previous) box(a.x, y+0.44, a.z, 0.111, 1.03, 0.111, green);
  flush("Chase course return rail", rail);
  return { group, dispose() {
    for (const resource of [...meshes, unit, material, glass, rail]) resource.dispose();
  } };
}
