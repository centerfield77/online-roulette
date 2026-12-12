import { MAX_HORSES } from "@tainakanchu/roulette-core";
import * as THREE from "three";
import type { CoursePath } from "../../../utils/trackPath";
import type { HorseModel } from "./horseModel";
import { gradeAt, HEEL, TOE } from "./hoofSupport";

type ContactSource = Pick<HorseModel, "root" | "getHoofPosition">;

// Skylight occlusion is independent of the direction of the sun. Project one
// broad lobe below the barrel and a smaller, height-dependent one per hoof.
const CAPACITY = MAX_HORSES * 5;
// Leave one sixth of the bearing length between the shadow core and the rim.
const ROLL_TRAVEL = (TOE - HEEL) / 3;

export class GroundContact {
  private readonly strength = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly hoof = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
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
      for (let j = -1; j < 4; j++) {
        const barrel = j === -1;
        this.axis.set(1, 0, 0);
        const p = barrel ? this.hoof.set(0.04, 0, 0) : horse.getHoofPosition(j, this.hoof, undefined, this.axis);
        // The heel rises first at breakover. Follow the part of the shoe
        // nearest the turf, allowing the pressure patch to recede with lift.
        const tilt = grade * this.axis.x - this.axis.y;
        const roll = barrel ? 0 : Math.sign(tilt) * THREE.MathUtils.smoothstep(Math.abs(tilt), 0.03, 0.26)
          * (1 - THREE.MathUtils.smoothstep(p.y - grade * p.x, 0.02, 0.10));
        const center = p.x + ROLL_TRAVEL * roll * this.axis.x;
        const lift = Math.max(0, p.y - grade * p.x - ROLL_TRAVEL * roll * tilt);
        const reach = paddock ? 0.38 : 0.58;
        if (lift >= reach) continue;
        const length = barrel ? (paddock ? 3.62 : 3.96) : 0.435 - 0.10 * Math.abs(roll) + lift * 1.85;
        const width = barrel ? 1.85 : 0.35 + lift * 1.65;
        // The belly blocks more light than a single foot in open shade.
        // Give a lifting hoof a wider penumbra all the way to toe-off.
        const occlusion = barrel ? (paddock ? 0.31 : 0.48)
          : (paddock ? 0.72 : 0.94) * (1 - lift / reach) ** 2 / (1 + 15 * lift);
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
