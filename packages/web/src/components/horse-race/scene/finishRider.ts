import * as THREE from "three";
import type { JockeyRig } from "./horseRider";
import type { Reins } from "./horseTack";

export type HandSide = -1 | 1;
const smooth = THREE.MathUtils.smootherstep;

/** Pose after the riding pose, so the palm seeks the moving horse or the other rider. */
export class FinishRider {
  private active = false;
  private neckRest = 0;
  private headRest = 0;
  private readonly target = new THREE.Vector3();
  private readonly local = new THREE.Vector3();
  private readonly reinHands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];

  constructor(private readonly rider: JockeyRig, private readonly seat: THREE.Group,
    private readonly neck: THREE.Object3D, private readonly horseHead: THREE.Object3D, private readonly reins: Reins) {}

  /** Undo the horse's head carriage. The rider's joints are posed afresh every frame. */
  reset() {
    if (!this.active) return;
    this.active = false;
    this.neck.rotation.z = this.neckRest;
    this.horseHead.rotation.z = this.headRest;
  }

  private begin() {
    if (this.active) return;
    this.active = true;
    this.neckRest = this.neck.rotation.z;
    this.headRest = this.horseHead.rotation.z;
  }

  private reach(side: HandSide, world: THREE.Vector3, amount: number, elbowLift = 0) {
    this.seat.updateWorldMatrix(true, false);
    this.rider.articulation.reach(side, this.seat.worldToLocal(this.local.copy(world)), amount, elbowLift);
    // Both reins pass through the hand that stays at the withers.
    const holding = this.rider.hands[side < 0 ? 1 : 0];
    this.reinHands[0].copy(holding).z -= 0.009;
    this.reinHands[1].copy(holding).z += 0.009;
    this.reins.pose(this.neck, this.horseHead, this.reinHands);
  }

  salute(seconds: number) {
    const pet = smooth(seconds, 0.48, 1.38) * (1 - smooth(seconds, 2.97, 3.47));
    const fist = smooth(seconds, 3.28, 3.91) * (1 - smooth(seconds, 4.98, 5.57));
    if (pet + fist === 0) return;
    this.begin();
    const stroke = 0.5 - 0.5 * Math.cos((seconds - 1.38) * Math.PI * 2 / 0.79);
    this.neck.rotation.z += (1.15 - this.neck.rotation.z) * pet;
    this.horseHead.rotation.z -= 0.34 * pet;
    const rig = this.rider.articulation;
    rig.bendTorso(-0.29 * pet, 0, 0.43 * fist - 0.15 * pet);
    rig.turnHead(0, -0.27 * pet - 0.30 * fist);
    if (pet > fist) {
      // Brush from the poll towards the near cheek and slide back between the ears.
      this.horseHead.updateWorldMatrix(true, false);
      this.horseHead.localToWorld(this.target.set(-0.105 + 0.113 * stroke, 0.043 + 0.037 * stroke, -0.105 - 0.035 * stroke));
      this.reach(-1, this.target, pet);
      return;
    }
    const pump = Math.sin(Math.PI * smooth(seconds, 4.12, 4.63));
    rig.chest.updateWorldMatrix(true, false);
    rig.chest.localToWorld(this.target.set(0.34, 0.91 - 0.14 * pump, -0.31));
    this.reach(-1, this.target, fist, 0.75);
  }

  turnToPartner(side: HandSide, weight: number) {
    this.begin();
    const rig = this.rider.articulation;
    rig.bendTorso(side * 0.20 * weight, -side * 0.34 * weight, 0.23 * weight);
    rig.turnHead(-side * 0.49 * weight, 0);
  }

  shoulderPosition(side: HandSide, out: THREE.Vector3) {
    const limb = this.rider.articulation.sides[side < 0 ? 0 : 1];
    limb.shoulder.updateWorldMatrix(true, false);
    return limb.shoulder.getWorldPosition(out);
  }

  shake(side: HandSide, contact: THREE.Vector3, amount: number) {
    this.reach(side, contact, amount);
  }
}
