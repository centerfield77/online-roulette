import { MAX_HORSES } from "@tainakanchu/roulette-core";
import * as THREE from "three";
import type { CoursePath } from "../../../utils/trackPath";
import type { HorseModel } from "./horseModel";

type ContactSource = Pick<HorseModel, "root" | "getHoofPosition">;

// Skylight occlusion is independent of the direction of the sun. Project one
// broad lobe below the barrel and a smaller, height-dependent one per hoof.
const CAPACITY = MAX_HORSES * 5;

export class GroundContact {
  private readonly strength = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly hoof = new THREE.Vector3();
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

  update(horses: readonly ContactSource[], path: CoursePath, along: readonly number[], lateral: readonly number[], paddock: boolean) {
    this.mesh.count = 0;
    for (let i = 0; i < horses.length; i++) {
      const horse = horses[i];
      if (!horse.root.visible) continue;
      const { position, rotation } = horse.root;
      const x = along[i], z = lateral[i];
      // Match the local tangent of the slope instead of clipping through hills.
      const grade = paddock ? 0 : (path.pointAt(x + 1, z, this.sample).y - path.pointAt(x - 1, z, this.sample).y) * 0.5;
      const c = Math.cos(rotation.y), s = Math.sin(rotation.y);
      // The rubber walking ring is 2 cm above the plaza.
      const y = position.y + (paddock ? 0.023 : 0.008);
      for (let j = -1; j < 4; j++) {
        const barrel = j === -1;
        const p = barrel ? this.hoof.set(0.04, 0, 0) : horse.getHoofPosition(j, this.hoof);
        const lift = Math.max(0, p.y - grade * p.x);
        if (lift >= 0.38) continue;
        const length = barrel ? 3.62 : 0.42 + lift * 1.55;
        const width = barrel ? 1.85 : 0.32 + lift * 1.42;
        this.matrix.set(
          c * length, 0, s * width, position.x + c * p.x + s * p.z,
          grade * length, 1, 0, y + grade * p.x,
          -s * length, 0, c * width, position.z - s * p.x + c * p.z,
          0, 0, 0, 1,
        );
        const index = this.mesh.count++;
        this.mesh.setMatrixAt(index, this.matrix);
        this.strength.setX(index, barrel ? 0.31 : 0.72 * (1 - lift / 0.38) ** 3);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
