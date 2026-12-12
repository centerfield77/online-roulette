import * as THREE from "three";
import { fitRiderContact, goggleStud, helmetElastic, poseRiderFace } from "../jockeyHeadgear";

const racing = { phase: 3, speed: 16, effort: 1, bodyLift: 0, bodyPitch: 0, neckPitch: 0.9, raceElapsed: 1.7 };

it("keeps the expression tied to the rider and replay time, including the final drive", () => {
  const out = new THREE.Vector4();
  const drive = poseRiderFace(out, 597, racing).clone();
  expect(poseRiderFace(out, 597, { ...racing, runOut: 1 }).y).toBeLessThan(drive.y);
  expect(poseRiderFace(out, 13, racing).x).not.toBeCloseTo(drive.x);
  expect(poseRiderFace(out, 597, { ...racing, raceElapsed: -2, speed: 0 }).x).toBe(0);
  expect(poseRiderFace(out, 597, racing)).toEqual(drive);
});

it("blinks briefly and continues to breathe without requiring a change in the stride", () => {
  const out = new THREE.Vector4();
  let closed = 0, parting = 0, narrow = 1;
  for (let i = 0; i < 600; i++) {
    poseRiderFace(out, 597, { ...racing, raceElapsed: i / 60 });
    closed += Number(out.z > 0.95);
    narrow = Math.min(narrow, out.x);
    parting = Math.max(parting, out.x);
  }
  expect(closed).toBeGreaterThan(0);
  expect(closed).toBeLessThan(15);
  expect(parting - narrow).toBeGreaterThan(0.2);
});

it("shades the skin symmetrically only near the fitted headgear in head space", () => {
  const face = new THREE.Mesh(new THREE.BufferGeometry());
  face.geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    0.08, 0, 0.05, 0.08, 0, -0.05, 0, 0, 0.05,
  ], 3));
  face.position.set(0.4, 0.54, 0);
  face.rotation.z = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.SphereGeometry(0.003, 8, 6));
  rim.position.set(0.4, 0.62, 0.054);
  fitRiderContact(face, [rim]);
  expect(Array.from(face.geometry.getAttribute("contact").array)).toEqual([1, 1, 0]);
  face.geometry.dispose();
  rim.geometry.dispose();
});

it("keeps the woven band joined across the peak and facing outwards", () => {
  const band = helmetElastic();
  const positions = band.getAttribute("position");
  const normal = band.getAttribute("normal");
  const point = new THREE.Vector3(), outward = new THREE.Vector3();
  let front = 0;
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    if (point.x < 0.135 || Math.abs(point.z) > 0.001) continue;
    expect(outward.fromBufferAttribute(normal, i).x).toBeGreaterThan(0);
    front++;
  }
  expect(front).toBeGreaterThan(1);
  band.dispose();
});

it("keeps the goggle hardware in its own tint when batched", () => {
  const stud = goggleStud(0.006);
  const colours = stud.getAttribute("color");
  expect(colours.count).toBe(stud.getAttribute("position").count);
  expect(Math.min(...colours.array)).toBeGreaterThan(0);
  expect(Math.max(...colours.array)).toBeLessThan(1);
  stud.dispose();
});
