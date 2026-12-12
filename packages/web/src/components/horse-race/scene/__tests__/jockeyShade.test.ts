import * as THREE from "three";
import { JockeyArticulation } from "../jockeyPose";
import { jockeyShade } from "../jockeyShade";

it("keeps jacket, sleeves and head in one frame during a turn and a replay seek", () => {
  const owner = new THREE.Group();
  owner.position.set(131, 4, -53);
  owner.rotation.set(0.12, 1.82, 0.04);
  const rig = new JockeyArticulation(owner, 92);
  const torso = new THREE.Mesh();
  torso.position.y = 0.278;
  torso.scale.set(1.03, 1.23, 1.05);
  rig.chest.add(torso);
  const { uChest, uShell, uLimbs, uSkull } = jockeyShade(rig, torso);
  const sample = (phase: number) => {
    rig.pose({ phase, speed: 16, effort: 1, turnLean: 0.11, bodyLift: -0.034, bodyPitch: 0.018, neckPitch: 0.48 });
    owner.updateMatrixWorld();
    const jacket = new THREE.Matrix4().multiplyMatrices(uChest.value, uShell.value);
    const world = (p: THREE.Vector3) => p.clone().applyMatrix4(owner.matrixWorld);
    const panel = new THREE.Vector3(-0.086, 0.113, 0.15);
    const cheek = new THREE.Vector3(0.086, 0.115, 0);
    expect(world(panel.clone().applyMatrix4(jacket)).distanceTo(torso.localToWorld(panel))).toBeLessThan(1e-8);
    expect(world(cheek.clone().applyMatrix4(uSkull.value)).distanceTo(rig.head.localToWorld(cheek))).toBeLessThan(1e-8);
    const joints = rig.sides.flatMap(({ hip, knee, shoulder, elbow, grip }) => [hip, knee, shoulder, elbow, grip]);
    expect(uLimbs.value).toHaveLength(joints.length);
    for (const [i, bone] of joints.entries()) {
      expect(world(uLimbs.value[i]).distanceTo(bone.getWorldPosition(new THREE.Vector3()))).toBeLessThan(1e-8);
    }
    return uLimbs.value.map(p => p.clone());
  };
  const reach = sample(1.68);
  expect(sample(4.07)[3].distanceTo(reach[3])).toBeGreaterThan(0.005);
  expect(sample(1.68)).toEqual(reach);
});
