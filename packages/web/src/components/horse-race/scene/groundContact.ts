import { MAX_HORSES } from "@tainakanchu/roulette-core";
import * as THREE from "three";
import type { CoursePath } from "../../../utils/trackPath";
import type { HorseModel } from "./horseModel";
import { gradeAt, HEEL, TOE } from "./hoofSupport";
import { UpperBodyPose } from "./limbMotion";

type ContactSource = Pick<HorseModel, "root" | "getHoofPosition" | "getUpperBodyPose">;

// Indirect light blocked by the haunches, chest and neck, plus the lower
// leg and shoe of each limb. The shadow map handles direct sunlight.
const CAPACITY = MAX_HORSES * (3 + 4 * 2);
// Leave one sixth of the bearing length between the shadow core and the rim.
const ROLL_TRAVEL = (TOE - HEEL) / 3;

export class GroundContact {
  private readonly strength = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly hoof = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly joint = new THREE.Vector3();
  private readonly pose = new UpperBodyPose();
  private readonly matrix = new THREE.Matrix4();
  private readonly sample = { x: 0, y: 0, z: 0, dirX: 1, dirZ: 0 };
  readonly mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry().rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -2,
      vertexShader: `
        attribute float strength;
        varying vec2 p;
        varying float opacity;
        void main() {
          p = (uv - 0.5) * 2.0;
          opacity = strength;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 p;
        varying float opacity;
        void main() {
          float falloff = max(0.0, 1.0 - dot(p, p));
          gl_FragColor = vec4(0.004, 0.006, 0.009, opacity * falloff * falloff * falloff);
        }`,
    }),
    CAPACITY,
  );

  constructor() {
    this.mesh.geometry.setAttribute("strength", this.strength);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.mesh.count = 0;
  }

  begin() {
    this.mesh.count = 0;
  }

  /** The orientation is shared by every contact on the same runner. */
  ellipse(x: number, y: number, z: number, c: number, s: number, length: number, width: number, opacity: number, grade = 0) {
    if (this.mesh.count >= CAPACITY) return;
    this.matrix.set(
      c * length, 0, s * width, x,
      grade * length, 1, 0, y,
      -s * length, 0, c * width, z,
      0, 0, 0, 1,
    );
    const index = this.mesh.count++;
    this.mesh.setMatrixAt(index, this.matrix);
    this.strength.setX(index, opacity);
  }

  end() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  // As a blocker rises, the same patch of sky is hidden over a larger
  // area at lower intensity. The dimensions here are full diameters.
  private bodyShade(
    origin: THREE.Vector3, c: number, s: number, grade: number, y: number, x: number, z: number,
    height: number, length: number, width: number, strength: number,
  ) {
    const scale = THREE.MathUtils.clamp(1 + 0.55 * (height - x * grade - 1.6), 0.80, 1.55);
    this.ellipse(origin.x + c * x + s * z, y + grade * x, origin.z - s * x + c * z,
      c, s, length * scale, width * scale, Math.min(0.48, strength / (scale * scale)), grade);
  }

  update(horses: readonly ContactSource[], path: CoursePath, along: readonly number[], lateral: readonly number[], paddock: boolean) {
    this.begin();
    for (let i = 0; i < horses.length; i++) {
      const horse = horses[i];
      if (!horse.root.visible) continue;
      const { position, rotation } = horse.root;
      const x = along[i], z = lateral[i];
      // Match the local tangent of the slope instead of clipping through hills.
      const grade = paddock ? 0 : gradeAt(path, x, z, this.sample);
      const c = Math.cos(rotation.y), s = Math.sin(rotation.y);
      const y = position.y + (paddock ? 0.003 : 0.008);
      horse.getUpperBodyPose(this.pose);
      const { chest, croup, poll, muzzle } = this.pose;
      const shade = paddock ? 0.68 : 1;
      // Overlap the two main masses underneath the rib cage. Their heights
      // change independently during recovery and at the break from the gate.
      this.bodyShade(position, c, s, grade, y, 0.71 * croup.x + 0.29 * chest.x, croup.z,
        croup.y, 3.12, 1.83, 0.33 * shade);
      this.bodyShade(position, c, s, grade, y, 0.23 * croup.x + 0.77 * chest.x, chest.z,
        chest.y, 3.02, 1.76, 0.36 * shade);
      this.bodyShade(position, c, s, grade, y, 0.34 * chest.x + 0.39 * poll.x + 0.27 * muzzle.x,
        0.5 * (chest.z + muzzle.z), 0.5 * (poll.y + muzzle.y), 2.28, 1.35, 0.16 * shade);
      for (let j = 0; j < 4; j++) {
        this.axis.set(1, 0, 0);
        const p = horse.getHoofPosition(j, this.hoof, this.joint, this.axis);
        // The heel rises first at breakover. Follow the part of the shoe
        // nearest the turf, allowing the pressure patch to recede with lift.
        const tilt = grade * this.axis.x - this.axis.y;
        const roll = Math.sign(tilt) * THREE.MathUtils.smoothstep(Math.abs(tilt), 0.03, 0.26)
          * (1 - THREE.MathUtils.smoothstep(p.y - grade * p.x, 0.02, 0.10));
        const center = p.x + ROLL_TRAVEL * roll * this.axis.x;
        const lift = Math.max(0, p.y - grade * p.x - ROLL_TRAVEL * roll * tilt);
        // The folded cannon still shields the grass when the shoe is clear.
        // Only a loaded hoof should reach the turf compression threshold.
        const reach = paddock ? 0.38 : 0.58;
        const mid = (center + this.joint.x) * 0.5;
        const side = (p.z + this.joint.z) * 0.5;
        const height = Math.max(0, 0.5 * (lift + this.joint.y - grade * this.joint.x));
        const span = Math.abs(center - this.joint.x);
        const occluded = (1 - THREE.MathUtils.smoothstep(height, 0.16, 0.92)) * shade;
        this.ellipse(position.x + c * mid + s * side, y + grade * mid, position.z - s * mid + c * side,
          c, s, 0.43 + 1.42 * span + height, 0.40 + height, 0.22 * occluded, grade);
        if (lift >= reach) continue;
        const length = 0.435 - 0.10 * Math.abs(roll) + lift * 1.85;
        const width = 0.35 + lift * 1.65;
        // Give a lifting hoof a wider penumbra all the way to toe-off.
        const occlusion = (paddock ? 0.72 : 0.94) * (1 - lift / reach) ** 2 / (1 + 15 * lift);
        this.ellipse(position.x + c * center + s * p.z, y + grade * center, position.z - s * center + c * p.z,
          c, s, length, width, occlusion, grade);
      }
    }
    this.end();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
