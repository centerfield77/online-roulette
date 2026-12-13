import { Vector3 } from "three";
import { raceViewerShape } from "../raceViewerShape";
import { gestures } from "../spectatorMotion";

it.each([true, false])("keeps portrait coordinates aligned with the nose and jaw (detailed=%s)", detailed => {
  const geometry = raceViewerShape("cheer", detailed);
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("surface");
  let nose = -Infinity, brow = -Infinity, chin = Infinity;
  for (let i = 0; i < position.count; i++) {
    if (surface.getW(i) !== 3) continue;
    const y = position.getY(i);
    expect(surface.getY(i)).toBeCloseTo((1.595 - y) / 0.101, 5);
    if (surface.getZ(i) < 0.99) continue;
    if (y > 1.54 && y < 1.57) nose = Math.max(nose, position.getZ(i));
    if (y > 1.59) brow = Math.max(brow, position.getZ(i));
    chin = Math.min(chin, y);
  }
  expect(nose - brow).toBeGreaterThan(0.017);
  expect(nose - brow).toBeLessThan(0.035);
  expect(chin).toBeCloseTo(1.49, 2);
});

it.each(gestures)("lights the %s sleeves using the normals of the raised pose", gesture => {
  const geometry = raceViewerShape(gesture, true);
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("surface");
  const lift = geometry.getAttribute("lift");
  const resting = geometry.getAttribute("normal").clone();
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, position.getX(i) + lift.getX(i), position.getY(i) + lift.getY(i), position.getZ(i) + lift.getZ(i));
  }
  geometry.computeVertexNormals();
  const raised = geometry.getAttribute("normal");
  const reference = new Vector3(), packed = new Vector3();
  let changed = 0, maxError = 0;
  for (let i = 0; i < position.count; i++) {
    if (surface.getW(i) !== 7) continue;
    packed.fromBufferAttribute(surface, i);
    reference.fromBufferAttribute(raised, i);
    maxError = Math.max(maxError, packed.distanceTo(reference));
    if (packed.dot(reference.fromBufferAttribute(resting, i)) < 0.99) changed++;
  }
  expect(changed).toBeGreaterThan(10);
  expect(maxError).toBeLessThan(0.0001);
});
