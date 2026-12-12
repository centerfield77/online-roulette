import * as THREE from "three";
import type { GroundContact } from "./groundContact";

// The translucent contact mesh shades bare soil, but is hidden underneath
// the grass. Reproject the same instances into a single-channel, 32 m
// patch for the blades. Snap to a world grid so the map cannot swim with
// the camera. The turf outside the moving strip has no raised blades.
const SIZE = 512;
const SCALE = 16;

export class TurfContact {
  private readonly data = new Uint8Array(SIZE * SIZE);
  readonly texture = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RedFormat);
  readonly transform = new THREE.Vector3(0, 0, SCALE / SIZE);

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
  }

  update(contact: GroundContact, x: number, z: number) {
    const { mesh } = contact;
    const m = mesh.instanceMatrix.array;
    // On a diagonal turn the whole pack may be on the same side of the
    // centreline. Follow their actual positions, limiting the influence
    // of stragglers far outside the visible grass strip.
    let left = x, right = x, near = z, far = z;
    for (let i = 0; i < mesh.count; i++) {
      const px = m[16 * i + 12], pz = m[16 * i + 14];
      left = Math.min(left, px);
      right = Math.max(right, px);
      near = Math.min(near, pz);
      far = Math.max(far, pz);
    }
    x = THREE.MathUtils.clamp((left + right) * 0.5, x - 6, x + 6);
    z = THREE.MathUtils.clamp((near + far) * 0.5, z - 6, z + 6);
    const ox = SIZE / 2 - Math.round(x * SCALE);
    const oz = SIZE / 2 - Math.round(z * SCALE);
    this.transform.set(ox / SIZE, oz / SIZE, SCALE / SIZE);
    const strength = mesh.geometry.getAttribute("strength");
    this.data.fill(0);
    for (let i = 0; i < mesh.count; i++) {
      const j = 16 * i;
      // Project both axes of the tilted ellipse onto the horizontal plane.
      const ax = m[j] * SCALE * 0.5, az = m[j + 2] * SCALE * 0.5;
      const bx = m[j + 8] * SCALE * 0.5, bz = m[j + 10] * SCALE * 0.5;
      const cx = ox + m[j + 12] * SCALE - 0.5, cz = oz + m[j + 14] * SCALE - 0.5;
      const dx = Math.abs(ax) + Math.abs(bx), dz = Math.abs(az) + Math.abs(bz);
      const det = ax * bz - az * bx;
      if (Math.abs(det) < 1e-6) continue;
      const x0 = Math.max(1, Math.ceil(cx - dx)), x1 = Math.min(SIZE - 2, Math.floor(cx + dx));
      const z0 = Math.max(1, Math.ceil(cz - dz)), z1 = Math.min(SIZE - 2, Math.floor(cz + dz));
      // Fade the last two metres, leaving an empty texel at the clamped edge.
      const weight = strength.getX(i) * THREE.MathUtils.smoothstep(Math.min(cx, cz, SIZE - cx, SIZE - cz), 0, SCALE * 2);
      if (weight <= 0) continue;
      for (let v = z0; v <= z1; v++) {
        for (let u = x0; u <= x1; u++) {
          const a = ((u - cx) * bz - (v - cz) * bx) / det;
          const b = ((v - cz) * ax - (u - cx) * az) / det;
          const falloff = 1 - a * a - b * b;
          if (falloff <= 0) continue;
          const pixel = v * SIZE + u;
          this.data[pixel] += (255 - this.data[pixel]) * weight * falloff * falloff;
        }
      }
    }
    this.texture.needsUpdate = true;
  }
}
