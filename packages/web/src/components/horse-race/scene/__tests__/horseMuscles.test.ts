import * as THREE from "three";
import { shapeRacehorse } from "../horseMuscles";

it.each(["GLB", "fallback"])("anchors the sternum while each %s shoulder still follows its own leg", format => {
  const geometry = new THREE.BufferGeometry();
  // Chest centre, outer foreleg, neck transition, distal limb, mirrored shoulders.
  const points = [
    0.61, 0.96, 0,   0.62, 0.96, 0.24,   0.853, 1.485, 0.124,
    0.62, 0.61, 0.22,   0.605, 1.61, 0.28,   0.605, 1.61, -0.28,
  ];
  const normals = [0,-1,0, 0,0,1, 1,0,0, 0,0,1, 0,0,1, 0,0,-1];
  const ids = [0,8,9,10, 0,11,12,13, 0,11,12,13, 0,11,12,13, 0,1,0,0, 0,1,0,0];
  const values = [2,253,0,0, 2,253,0,0, 187,68,0,0, 0,71,184,0, 255,0,0,0, 255,0,0,0];
  const position = new THREE.Float32BufferAttribute(points, 3);
  const normal = new THREE.Float32BufferAttribute(normals, 3);
  const index = new THREE.Uint16BufferAttribute(ids, 4);
  const weight = format === "GLB"
    ? new THREE.Uint8BufferAttribute(values, 4, true)
    : new THREE.Float32BufferAttribute(values.map(v => v / 255), 4);
  geometry.setAttribute("position", position).setAttribute("normal", normal)
    .setAttribute("skinIndex", index).setAttribute("skinWeight", weight);
  shapeRacehorse(geometry);

  expect(weight.getX(0)).toBe(1);
  expect(index.getY(1)).toBe(11);
  expect(weight.getY(1)).toBeGreaterThan(0.98);
  expect(index.getZ(2)).toBe(1);
  expect(weight.getZ(2)).toBeGreaterThan(0);
  expect(index.getZ(3)).toBe(12);
  expect(weight.getZ(3)).toBeCloseTo(184 / 255);
  expect(position.getZ(4)).toBeGreaterThan(0.295);
  expect(position.getZ(4)).toBeCloseTo(-position.getZ(5));
  for (let i = 0; i < position.count; i++) {
    expect(new THREE.Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 6);
    expect(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i)).toBeCloseTo(1, 6);
  }
});
