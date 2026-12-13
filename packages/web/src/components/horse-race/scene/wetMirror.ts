import * as THREE from "three";
import { DIRT_CHUTE, DIRT_1200_TURF_END, type CoursePath } from "../../../utils/trackPath";
import { gradeAt } from "./hoofSupport";
import { LegPose, type MovingHorse, UpperBodyPose } from "./limbMotion";

const SIZE = 512;

// Visibility of the *reflected* sky on wet sand. A small world-space mask
// suffices for a rough water film. Only the dirt shader knows where there is
// water, so these shapes never darken dry clods or the grass at the start.
export class WetMirror {
  private readonly pixels = new Uint8Array(SIZE * SIZE);
  readonly texture = new THREE.DataTexture(this.pixels, SIZE, SIZE, THREE.RedFormat);
  readonly transform = new THREE.Vector3();
  readonly eye = new THREE.Vector3();
  private readonly sample = { x: 0, y: 0, z: 0, dirX: 1, dirZ: 0 };
  private readonly leg = new LegPose();
  private readonly body = new UpperBodyPose();
  private readonly normal = new THREE.Vector3();
  private readonly view = new THREE.Vector3();
  private readonly ground = new THREE.Vector3();

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
  }

  clear() {
    this.transform.set(0, 0, 0);
  }

  update(horses: readonly MovingHorse[], camera: THREE.Vector3, path: CoursePath,
    along: readonly number[], lateral: readonly number[]) {
    const start = path === DIRT_CHUTE ? DIRT_1200_TURF_END : -Infinity;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < horses.length; i++) {
      const { visible, position } = horses[i].root;
      if (!visible || along[i] < start) continue;
      minX = Math.min(minX, position.x);
      maxX = Math.max(maxX, position.x);
      minZ = Math.min(minZ, position.z);
      maxZ = Math.max(maxZ, position.z);
    }
    if (minX > maxX) return this.clear();

    // Fit the full field plus grazing reflections at both ends. Snap the
    // moving origin to the texel grid rather than following the camera.
    const scale = Math.min(20, SIZE / (Math.max(maxX - minX, maxZ - minZ) + 20));
    this.transform.set((SIZE / 2 - Math.round((minX + maxX) * 0.5 * scale)) / SIZE,
      (SIZE / 2 - Math.round((minZ + maxZ) * 0.5 * scale)) / SIZE, scale / SIZE);
    this.eye.copy(camera);
    this.pixels.fill(0);
    for (let i = 0; i < horses.length; i++) {
      const horse = horses[i];
      if (!horse.root.visible || along[i] < start) continue;
      this.ground.copy(horse.root.position);
      this.view.subVectors(camera, this.ground);
      const slope = gradeAt(path, along[i], lateral[i], this.sample);
      this.normal.set(-slope * this.sample.dirX, 1, -slope * this.sample.dirZ).normalize();
      const height = this.view.dot(this.normal);
      if (height <= 0) continue;
      for (let j = 0; j < 4; j++) {
        horse.getLegPose(j, this.leg);
        const { sole, fetlock, joint, root } = this.leg;
        for (const p of this.leg.points) this.project(p, horse.root.quaternion, height);
        this.stroke(sole, fetlock, 0.113);
        this.stroke(fetlock, joint, 0.091);
        this.stroke(joint, root, 0.14);
      }
      horse.getUpperBodyPose(this.body);
      const { croup, chest, poll, muzzle } = this.body;
      const rotation = horse.root.quaternion;
      this.project(croup, rotation, height);
      this.project(chest, rotation, height);
      this.project(poll, rotation, height);
      this.project(muzzle, rotation, height);
      this.stroke(croup, chest, 0.54);
      this.stroke(chest, poll, 0.29);
      this.stroke(poll, muzzle, 0.16);
    }
    this.texture.needsUpdate = true;
  }

  // Mirror each joint across the local tangent plane, then intersect the
  // ray from that virtual point to the camera with the same plane.
  private project(p: THREE.Vector3, rotation: THREE.Quaternion, height: number) {
    p.applyQuaternion(rotation);
    const lift = Math.max(0, p.dot(this.normal));
    const x = p.x, z = p.z;
    p.addScaledVector(this.normal, -2 * lift).lerp(this.view, lift / (height + lift));
    const spread = Math.hypot(p.x - x, p.z - z) + lift;
    p.set(((p.x + this.ground.x) * this.transform.z + this.transform.x) * SIZE - 0.5,
      spread, ((p.z + this.ground.z) * this.transform.z + this.transform.y) * SIZE - 0.5);
  }

  private stroke(from: THREE.Vector3, to: THREE.Vector3, radius: number) {
    const spread = (from.y + to.y) * 0.5;
    const softness = 0.035 * spread;
    // A distant runner can make one hoof narrower than a texel. Conserve
    // coverage as the footprint widens instead of producing black blocks.
    const texels = this.transform.z * SIZE;
    const r = Math.max(1.3, (radius + softness) * texels);
    const strength = 255 * radius * texels / r * (1 - THREE.MathUtils.smoothstep(spread, 3, 10));
    if (strength < 1) return;
    const dx = to.x - from.x, dz = to.z - from.z;
    const inv = 1 / Math.max(1e-6, dx * dx + dz * dz);
    const x0 = Math.max(1, Math.ceil(Math.min(from.x, to.x) - r));
    const x1 = Math.min(SIZE - 2, Math.floor(Math.max(from.x, to.x) + r));
    const z0 = Math.max(1, Math.ceil(Math.min(from.z, to.z) - r));
    const z1 = Math.min(SIZE - 2, Math.floor(Math.max(from.z, to.z) + r));
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const t = THREE.MathUtils.clamp(((x - from.x) * dx + (z - from.z) * dz) * inv, 0, 1);
        const u = x - from.x - t * dx, v = z - from.z - t * dz;
        const weight = Math.max(0, 1 - (u * u + v * v) / (r * r));
        const pixel = z * SIZE + x;
        this.pixels[pixel] = Math.max(this.pixels[pixel], strength * weight);
      }
    }
  }

  dispose() {
    this.texture.dispose();
  }
}
