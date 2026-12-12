import * as THREE from "three";

const { lerp, smoothstep, smootherstep } = THREE.MathUtils;
const TAU = 2 * Math.PI;
const STANCE = 0.58;
const STRIDE = 1.28;
const forward = new THREE.Vector3(1, 0, 0);
const direction = new THREE.Vector3();

function limb() {
  return {
    thigh: new THREE.Bone(), shin: new THREE.Bone(), shoe: new THREE.Bone(),
    sleeve: new THREE.Bone(), forearm: new THREE.Bone(), glove: new THREE.Bone(),
  };
}

/** Solve the flexion plane through a chosen lateral coordinate. Both bones
 * point down their local +X, with a forward knee and a trailing elbow. */
function hinge(upper: THREE.Bone, lower: THREE.Bone, end: THREE.Vector3,
  length: number, distal: number, z: number, sign: 1 | -1) {
  const start = upper.position, dx = end.x - start.x, dy = end.y - start.y;
  const reach = Math.hypot(dx, dy);
  const a = length ** 2 - (z - start.z) ** 2, b = distal ** 2 - (z - end.z) ** 2;
  const along = (reach * reach + a - b) / (2 * reach);
  const fold = sign * Math.sqrt(Math.max(0, a - along * along));
  lower.position.set(start.x + (along * dx - fold * dy) / reach, start.y + (along * dy + fold * dx) / reach, z);
  upper.quaternion.setFromUnitVectors(forward, direction.subVectors(lower.position, start).normalize());
  lower.quaternion.setFromUnitVectors(forward, direction.subVectors(end, lower.position).normalize());
}

export class GroomGait {
  readonly pelvis = new THREE.Bone();
  readonly chest = new THREE.Bone();
  readonly head = new THREE.Bone();
  readonly left = limb();
  readonly right = limb();
  readonly bones = [this.pelvis, this.chest, this.head, ...Object.values(this.left), ...Object.values(this.right)];
  readonly grip = new THREE.Vector3();
  readonly slack = new THREE.Vector3();
  private cycle = 0;
  private effort = 0;
  private time = 0;

  constructor() {
    this.pose(0, 0, 0);
  }

  /** Distance advances the stride. Idle breathing and checking on the horse
   * continue once the marshal has stopped the procession. */
  walk(distance: number, speed: number, dt: number, scale: number, seed: number, bitHeight: number) {
    this.time += dt;
    this.cycle = (this.cycle + distance / (STRIDE * scale)) % 1;
    this.effort = lerp(this.effort, smoothstep(speed, 0.02, 0.74), 1 - Math.exp(-dt * 10));
    this.pose((this.cycle + seed * 0.618) % 1, this.effort, this.time + seed * 1.76, bitHeight);
  }

  pose(phase: number, amount: number, time: number, bitHeight = 1.25) {
    const a = phase * TAU;
    const step = Math.cos(a) * amount, lateral = Math.sin(a) * amount;
    const hip = this.pelvis.position.set(0, lerp(0.914, 0.878 - 0.026 * Math.cos(2 * a), amount), -0.026 * lateral);
    this.pelvis.rotation.set(0.037 * lateral, -0.092 * step, 0);
    this.chest.position.copy(hip);
    this.chest.rotation.set(-0.043 * lateral, 0.088 * step - 0.073, -0.044 * amount + 0.007 * Math.sin(time * 2));
    this.head.position.set(-0.004, 0.531, 0).applyQuaternion(this.chest.quaternion).add(hip);
    const glance = smootherstep(Math.sin(1.25 * time), 0.51, 1.0);
    this.head.rotation.set(-0.024 * lateral, -0.054 - 0.33 * glance + 0.044 * step,
      -0.034 - 0.045 * glance + 0.018 * amount * Math.sin(2 * a + 1.1));

    for (const side of [-1, 1]) {
      const { thigh, shin, shoe, sleeve, forearm, glove } = side < 0 ? this.left : this.right;
      thigh.position.set(0, 0, 0.093 * side).applyQuaternion(this.pelvis.quaternion).add(hip);
      const t = side < 0 ? phase : (phase + 0.5) % 1;
      const swing = Math.max(0, (t - STANCE) / (1 - STANCE));
      // In support the planted shoe moves backwards at the exact walking rate.
      // Roll from heel to toe, then clear the surface on the return swing.
      const x = t <= STANCE ? (STANCE / 2 - t) * STRIDE
        : (smoothstep(swing, 0, 1) - 0.5) * STANCE * STRIDE;
      const pitch = t <= STANCE ? 0.16 * (1 - smoothstep(t, 0, 0.13)) - 0.46 * smoothstep(t, 0.40, STANCE)
        : lerp(-0.46, 0.16, smoothstep(swing, 0.16, 0.85));
      const roll = pitch * amount;
      const lift = Math.max(0.064 * Math.sin(roll), -0.187 * Math.sin(roll));
      shoe.position.set(x * amount, 0.078 * Math.cos(roll) + lift + 0.073 * amount * Math.sin(Math.PI * swing),
        side * (0.098 - 0.026 * amount));
      shoe.rotation.set(0, -0.068 * side, roll, "YXZ");
      hinge(thigh, shin, shoe.position, 0.433, 0.426, side * 0.087 + hip.z * 0.7, 1);

      sleeve.position.set(0.005, 0.438, 0.174 * side).applyQuaternion(this.chest.quaternion).add(hip);
      const lead = side > 0;
      const height = lead ? 1.184 + THREE.MathUtils.clamp(bitHeight - 1.25, -0.30, 0.32) * 0.21 : 1.014;
      glove.position.set((lead ? 0.308 : 0.202) + side * step * (lead ? 0.036 : 0.064),
        height + (hip.y - 0.914) * 0.55 - 0.012 * lateral, lead ? 0.295 : -0.168);
      hinge(sleeve, forearm, glove.position, 0.292, 0.258, side * 0.245 + hip.z, -1);
      glove.rotation.set(lead ? -0.32 : 0.14, lead ? -0.35 : 0.32, lead ? 0.16 : -0.32);
      const grip = lead ? this.grip : this.slack;
      grip.set(0.071, 0, 0).applyQuaternion(glove.quaternion).add(glove.position);
    }
  }
}

/** One skinned draw per person. All bone transforms are in the same frame
 * as the two rope attachments, including on the first visible frame. */
export class Groom {
  readonly group = new THREE.Group();
  readonly gait = new GroomGait();
  readonly skeleton = new THREE.Skeleton(this.gait.bones);

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, female: boolean, readonly seed: number) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.18);
    mesh.add(...this.gait.bones);
    mesh.bind(this.skeleton);
    this.group.add(mesh);
    this.group.scale.setScalar((female ? 1.018 : 1.086) + 0.018 * Math.sin(seed * 1.42));
  }

  dispose() {
    this.skeleton.dispose();
  }
}
