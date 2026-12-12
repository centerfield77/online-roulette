import * as THREE from "three";
import { fitCoatUV } from "../coatProjection";
import { barrel } from "../horseAnatomy";

it("keeps the shoulder and croup on the same coat landmarks on both sides", () => {
  const mesh = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([
    -0.65, 1.45, -0.30, -0.65, 1.45, 0.30, 0.52, 1.45, -0.29,
    1.20, 2.1, -0.26, -0.67, 0.41, 0.23, 0.52, 1.45, 0,
  ], 3));
  const uv = fitCoatUV(mesh).getAttribute("coatProjection");
  expect(uv.getX(0)).toBeCloseTo(338 / 1536);
  expect(uv.getX(2)).toBeCloseTo(1176 / 1536);
  expect(uv.getX(0)).toBe(uv.getX(1));
  expect(uv.getY(0)).toBe(uv.getY(1));
  expect(uv.getY(2)).toBeCloseTo(1 - 444 / 1024);
  expect([0, 1, 2, 3, 4, 5].map(i => uv.getZ(i))).toEqual([1, 1, 1, 0, 0, 0]);
  mesh.dispose();
});

it("attaches bounded coordinates without moving vertices or changing saddle UVs", () => {
  const mesh = barrel();
  const position = mesh.getAttribute("position").array.slice();
  const original = mesh.getAttribute("uv").array.slice();
  const uv = fitCoatUV(mesh).getAttribute("coatProjection");
  expect(uv.count).toBe(position.length / 3);
  expect(uv.array.every(v => v >= 0 && v <= 1)).toBe(true);
  expect(mesh.getAttribute("position").array).toEqual(position);
  expect(mesh.getAttribute("uv").array).toEqual(original);
  mesh.dispose();
});

it("blends the shoulder into the throat without double exposing the two plates", () => {
  const mesh = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([
    0.12, 1.42, 0.32, 0.78, 1.58, 0.24, 1.07, 1.91, 0.18, 1.07, 1.91, -0.18,
  ], 3));
  const coat = fitCoatUV(mesh).getAttribute("coatProjection");
  const neck = mesh.getAttribute("neckProjection");
  expect(neck.getZ(0)).toBe(0);
  expect(neck.getZ(1)).toBeGreaterThan(0);
  expect(neck.getZ(2)).toBe(1);
  expect(neck.getX(2)).toBe(neck.getX(3));
  expect(neck.getY(2)).toBe(neck.getY(3));
  for (let i = 0; i < neck.count; i++) {
    expect(neck.getZ(i) + coat.getZ(i)).toBeLessThanOrEqual(1.000001);
  }
  mesh.dispose();
});
