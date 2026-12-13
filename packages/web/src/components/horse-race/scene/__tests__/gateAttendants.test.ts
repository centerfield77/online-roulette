import * as THREE from "three";
import { GateAttendants } from "../gateAttendants";
import { GateContact } from "../gateContact";
import { gateStaffLayout } from "../gateStaffLayout";
import { axleHeight, axleOffset } from "../gateWheel";

function vertices(crew: GateAttendants, elapsed: number) {
  crew.watchStart(4 + elapsed, elapsed);
  crew.updateMatrixWorld(true);
  return Array.from({length: crew.geometry.attributes.position.count}, (_, index) =>
    crew.getVertexPosition(index, new THREE.Vector3()));
}

it("anchors a contact to each boot on the grass and the raised platform, even after the start", () => {
  const stations = gateStaffLayout([2.55, 0.85, -0.85, -2.55], 1.7, 13.5);
  const crew = new GateAttendants(new THREE.Texture(), stations);
  const patch = crew.children.find((child): child is GateContact => child instanceof GateContact)!;
  expect(patch.count).toBe(3 * stations.length);
  expect(patch.castShadow).toBe(false);
  const points = vertices(crew, 1.4);
  const floors = stations.map(s => s.elements[13]);
  expect(floors.some(y => y > 0)).toBe(true);
  const soles = points.filter(p => floors.some(y => Math.abs(p.y - y) < 0.00001));
  const ring = soles.length / (2 * stations.length);
  expect(ring).toBeGreaterThan(0);
  const matrix = new THREE.Matrix4();
  for (const [i, floor] of floors.entries()) {
    for (const foot of [1, 2]) {
      patch.getMatrixAt(3 * i + foot, matrix);
      const center = new THREE.Vector3().setFromMatrixPosition(matrix);
      expect(center.y - floor).toBeGreaterThan(0);
      expect(center.y - floor).toBeLessThan(floor ? 0.01 : 0.03);
      // Each leg ends in one ring. Adjacent boot shadows can overlap.
      const start = (i * 2 + foot - 1) * ring;
      const under = soles.slice(start, start + ring);
      const mid = under.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(under.length);
      expect(mid.x).toBeCloseTo(center.x, 4);
      expect(mid.z).toBeCloseTo(center.z, 4);
      const inverse = matrix.clone().invert();
      for (const p of under) {
        const local = p.clone().applyMatrix4(inverse);
        expect(Math.hypot(local.x, local.z)).toBeLessThan(0.5);
      }
    }
  }
  crew.dispose();
});

it("moves rear handlers clear of the stalls with alternating supports and matching boot shadows", () => {
  const lanes = Array.from({length: 18},(_,i) => 0.5+(8.5-i)*4/3);
  const stations = gateStaffLayout(lanes,4/3,13.5).filter(s => s.elements[12] < -4);
  expect(stations).toHaveLength(lanes.length);
  const crew = new GateAttendants(new THREE.Texture(),stations);
  const patch = crew.children.find((child): child is GateContact => child instanceof GateContact)!;
  const start = vertices(crew,0);
  const soles = start.flatMap((p,i) => p.y < 0.0001 ? [i] : []);
  const ring = soles.length / (2*stations.length);
  let lifted = 0;
  for (const elapsed of [1.94,2.32,2.71,3.15,3.6,0]) {
    const points = vertices(crew,elapsed);
    expect(Math.max(...points.map(p => Math.abs(p.z)))).toBeLessThan(13.4);
    expect(Math.max(...points.map(p => p.x))).toBeLessThan(-3.68);
    for (const [i,station] of stations.entries()) {
      let supports = 0;
      for (let foot=0;foot<2;foot++) {
        const a = (i*2 + foot)*ring;
        const sole = soles.slice(a,a+ring);
        const z = sole.reduce((sum,j) => sum+points[j].z,0)/ring;
        const shadow = 3*i + foot+1;
        expect(patch.instanceMatrix.getComponent(shadow,14)).toBeCloseTo(z,4);
        const boot = points[sole[0]];
        if (boot.y < 0.00001) supports++;
        if (boot.y > 0.05) {
          expect(patch.geometry.attributes.profile.getX(shadow)).toBeLessThan(0.5);
          lifted |= 1 << foot;
        }
        if (elapsed === 0) expect(boot.distanceTo(start[sole[0]])).toBeLessThan(0.0001);
        if (elapsed > 3.5) {
          expect((boot.z - start[sole[0]].z)*Math.sign(station.elements[14])).toBeGreaterThan(1);
        }
      }
      expect(supports).toBeGreaterThanOrEqual(1);
    }
  }
  expect(lifted).toBe(3);
  crew.dispose();
});

it("keeps the boots planted and the crew out of the path of the horses and wheels as they turn", () => {
  for (const [count, half] of [[2, 13.5], [8, 11.5], [11, 11.5], [12, 11.5], [16, 13.5], [18, 13.5]]) {
    const pitch = Math.min(1.7, (half * 2 - 3) / count);
    const centre = 0.5;
    const lanes = Array.from({length: count}, (_, i) => ((count - 1)/2 - i)*pitch + centre);
    const stations = gateStaffLayout(lanes, pitch, half);
    const crew = new GateAttendants(new THREE.Texture(), stations);
    const start = vertices(crew, 0);
    let planted = 0, moved = 0, rail = Infinity, wheel = Infinity, stall = Infinity;
    for (const elapsed of [0.15, 0.30, 0.65, 1.5]) {
      for (const [i, v] of vertices(crew, elapsed).entries()) {
        const outside = Math.abs(v.z - centre) - count * pitch / 2;
        rail = Math.min(rail, half - Math.abs(v.z));
        stall = Math.min(stall, Math.max(outside, -2.3 - v.x));
        if (Math.abs(outside - axleOffset) < 0.19) {
          wheel = Math.min(wheel, Math.hypot(Math.abs(v.x) - 2.3, v.y - axleHeight) - axleHeight);
        }
        if (start[i].y < 0.51) planted = Math.max(planted, start[i].distanceTo(v));
        if (start[i].y > 1.60) moved = Math.max(moved, start[i].distanceTo(v));
      }
    }
    expect(planted).toBeLessThan(0.00001);
    expect(moved).toBeGreaterThan(0.05);
    expect(rail).toBeGreaterThan(0.10);
    expect(stall).toBeGreaterThan(0.15);
    expect(wheel).toBeGreaterThan(0.08);
    crew.dispose();
  }
});
