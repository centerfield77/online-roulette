import * as THREE from "three";
import { addTerraceSpectators } from "../paddockSpectators";

function buildCrowd() {
  const crowd = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 1);
  const viewers = Array.from({length: 72}, (_, i) => {
    const heading = Math.max(0, i - 36) / 34;
    const x = i < 36 ? -i * 0.75 : -27 - Math.sin(heading) * 25;
    return [x, 0.45, -Math.cos(heading) * 25, Math.PI / 2 + heading] as const;
  });
  let seed = 937;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  addTerraceSpectators(crowd, viewers, {
    uTime: {value: 0}, uAmp: {value: 0.035}, uFinishSeconds: {value: -100},
  }, random);
  const batches = crowd.children.filter((child): child is THREE.InstancedMesh =>
    child instanceof THREE.InstancedMesh && child.geometry.hasAttribute("motion"));
  return { crowd, batches, viewers };
}

it("keeps the near crowd facing the ring from the straight through the bend", () => {
  const { crowd, batches, viewers } = buildCrowd();
  const matrix = new THREE.Matrix4(), facing = new THREE.Vector3();
  const placed = new Set<number>();
  for (const batch of batches) {
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, matrix);
      const [x, y, z] = new THREE.Vector3().setFromMatrixPosition(matrix).toArray();
      const spot = viewers.findIndex(([sx, sy, sz]) =>
        Math.abs(sx - x) < 0.01 && Math.abs(sy - y) < 0.01 && Math.abs(sz - z) < 0.01);
      expect(spot).toBeGreaterThanOrEqual(0);
      placed.add(spot);
      const heading = viewers[spot][3] - Math.PI / 2;
      facing.setFromMatrixColumn(matrix, 2).normalize();
      expect(facing.x * Math.sin(heading) + facing.z * Math.cos(heading)).toBeGreaterThan(0.9);
    }
  }
  expect(placed.size).toBe(viewers.length);
  crowd.dispose();
});

it("samples a complete face for every near spectator and distinguishes the back of the head", () => {
  const { crowd, batches } = buildCrowd();
  const faces = new Set<number>();
  for (const { geometry, count } of batches) {
    const portrait = geometry.getAttribute("portrait");
    expect(portrait.count).toBe(count);
    for (let i = 0; i < count; i++) {
      const x = portrait.getX(i), y = portrait.getY(i);
      const width = portrait.getZ(i), height = portrait.getW(i);
      faces.add(x);
      // Keep the cheeks and chin inside the same 256 x 512 atlas cell.
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(x % 256 - width).toBeGreaterThan(0);
      expect(x % 256 + width).toBeLessThan(256);
      expect(y % 512 - height * 0.86).toBeGreaterThan(0);
      expect(y % 512 + height).toBeLessThan(512);
    }
    const part = geometry.getAttribute("fabric"), surface = geometry.getAttribute("surface");
    const eyeLevel = [];
    for (let i = 0; i < part.count; i++) {
      if (part.getX(i) === 3 && Math.abs(surface.getY(i)) < 0.03) eyeLevel.push(surface.getZ(i));
    }
    expect(Math.max(...eyeLevel)).toBeGreaterThan(0.9);
    expect(Math.min(...eyeLevel)).toBeLessThan(-0.9);
  }
  expect(faces.size).toBeGreaterThan(1);
  crowd.dispose();
});
