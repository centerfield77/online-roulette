import * as THREE from "three";
import { GateAttendants } from "../gateAttendants";
import { gateStaffLayout } from "../gateStaffLayout";
import { axleHeight, axleOffset } from "../gateWheel";

function vertices(crew: GateAttendants, elapsed: number) {
  crew.watchStart(4 + elapsed, elapsed);
  crew.updateMatrixWorld(true);
  return Array.from({length: crew.geometry.attributes.position.count}, (_, index) =>
    crew.getVertexPosition(index, new THREE.Vector3()));
}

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
