import { MAX_HORSES } from "@tainakanchu/roulette-core";
import * as THREE from "three";
import type { CoursePath } from "../../../utils/trackPath";
import type { HorseModel } from "./horseModel";
import { gradeAt } from "./hoofSupport";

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
        const p = barrel ? this.hoof.set(0.04, 0, 0) : horse.getHoofPosition(j, this.hoof);
        const lift = Math.max(0, p.y - grade * p.x);
        const reach = paddock ? 0.38 : 0.58;
        if (lift >= reach) continue;
        const length = barrel ? (paddock ? 3.62 : 3.96) : (paddock ? 0.42 : 0.53) + lift * 1.7;
        const width = barrel ? 1.85 : (paddock ? 0.32 : 0.42) + lift * 1.54;
        // The belly blocks more light than a single foot in open shade.
        // Give a lifting hoof a wider penumbra all the way to toe-off.
        const occlusion = barrel ? (paddock ? 0.31 : 0.48)
          : (paddock ? 0.72 : 0.94) * (1 - lift / reach) ** (paddock ? 3 : 2);
        this.ellipse(position.x + c * p.x + s * p.z, y + grade * p.x, position.z - s * p.x + c * p.z,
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
