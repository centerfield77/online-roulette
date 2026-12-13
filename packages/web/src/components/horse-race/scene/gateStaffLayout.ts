import * as THREE from "three";

export const attendantPhase = (index: number) => 0.58 + 2.4 * index;

/** Positions relative to the gate. Keep the wing staff first so they keep
 * the same build and stance when the field size changes. */
export function gateStaffLayout(lanes: number[], laneWidth: number, halfWidth: number) {
  const staff: THREE.Matrix4[] = [];
  if (!lanes.length) return staff;
  function stand(x: number, z: number, yaw: number, floor = 0) {
    staff.push(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, floor, z));
  }
  const left = lanes[0] + laneWidth / 2;
  const right = lanes[lanes.length - 1] - laneWidth / 2;
  // One official watches the starter. The others check the last stalls,
  // one from the non-slip deck at the rear of the frame.
  if (halfWidth - Math.abs(left) > 1.95) stand(0.62, left + 1.42, 1.20);
  if (halfWidth - Math.abs(left) > 1.49) stand(-3.42, left + 0.74, 1.27, 0.487);
  if (halfWidth - Math.abs(right) > 2.04) stand(0.74, right - 1.48, Math.PI - 1.43);
  if (halfWidth - Math.abs(right) > 2.19) stand(-0.96, right - 1.45, Math.PI - 1.98);

  // The rear attendants have stepped away from the centre of each pair
  // of stalls. Their sightlines cross the partitions rather than the runners.
  for (let i = 0; i < lanes.length; i += 2) {
    const z = i + 1 < lanes.length ? (lanes[i] + lanes[i+1])/2 : lanes[i];
    const dir = i % 4 === 0 ? -1 : 1;
    const yaw = Math.PI / 2 + 0.44 * Math.sin(attendantPhase(staff.length));
    stand(-3.08 - (i % 3) * 0.26, z + dir * 0.27, yaw);
  }
  return staff;
}
