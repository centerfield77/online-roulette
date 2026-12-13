import * as THREE from "three";
import { createFinishTiming } from "../finishTiming";

it("keeps the timekeepers' rigs behind the flowers, leaving the sight line open as the clock advances", () => {
  const context = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createLinearGradient: () => ({ addColorStop() {} }), translate() {}, fillRect() {},
    beginPath() {}, arc() {}, fill() {}, rotate() {}, fillText() {}, save() {}, restore() {},
  } as unknown as CanvasRenderingContext2D);
  try {
    const timing = createFinishTiming();
    timing.group.updateMatrixWorld();
    const hits = (x: number, y: number) => new THREE.Raycaster(
      new THREE.Vector3(x, y, 8), new THREE.Vector3(0, 0, -1)
    ).intersectObject(timing.group);
    for (const y of [0.8, 2.4, 3.52, 4.15]) {
      for (const x of [-0.49, 0, 0.49]) expect(hits(x, y)).toEqual([]);
    }
    for (const [x, y] of [[2.52, 3.54], [2.52, 4.84], [-1.86, 3.87]]) {
      const targets = hits(x, y);
      expect(targets.length).toBeGreaterThan(0);
      expect(targets[0].point.z).toBeLessThan(-0.69);
    }
    const clock = hits(2.52, 3.54).find(h => h.object.children.length > 0)!.object;
    const hands = clock.children[0] as THREE.InstancedMesh;
    const pose = new THREE.Matrix4();
    hands.getMatrixAt(1, pose);
    const version = hands.instanceMatrix.version;
    timing.update(0.99);
    expect(hands.instanceMatrix.version).toBe(version);
    timing.update(60);
    const minute = new THREE.Matrix4();
    hands.getMatrixAt(1, minute);
    expect(Math.acos(new THREE.Vector3().setFromMatrixColumn(pose, 1).normalize()
      .dot(new THREE.Vector3().setFromMatrixColumn(minute, 1).normalize()))).toBeCloseTo(Math.PI / 30);
    timing.dispose();
  } finally {
    context.mockRestore();
  }
});
