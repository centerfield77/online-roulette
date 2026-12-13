import * as THREE from "three";

// The six-metre model has a cross section every 30 cm. Each row is a
// different planting rhythm. Low points sit between neighbouring crowns.
const crowns = [
  [0, 2, 4, -1, -10, -5, 3, 6, 7, 3, -7, -13, -3, 4, 2, -5, -6, 1, 5, 4, 0],
  [0, -6, -9, -3, 4, 6, 3, 1, 0, -2, -9, -13, -6, -2, 1, 4, 1, -3, -4, -2, 0],
];

/** Round the shoulders and let the exposed sides swell out under the new
 * growth. Matching end rings and roots keep the rows closed after rotation. */
export function clippedHedge(source: THREE.BufferGeometry, variant: number) {
  const bush = source.clone();
  const pos = bush.getAttribute("position");
  const tint = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const section = Math.round((x + 3) / 0.3);
    const edge = THREE.MathUtils.smoothstep(3 - Math.abs(x), 0, 0.74);
    const side = THREE.MathUtils.smoothstep(Math.abs(z), 0.24, 0.62);
    const shoulder = edge * side;
    // Stagger the shoots on opposite faces so each low point does not
    // turn into a groove all the way across the top of the row.
    const reach = shoulder * Math.sin(3.2 * x + 4.1 * z + variant * 2.7);
    const height = (crowns[variant][section] ?? 0) * 0.01 + 0.046 * reach;
    // The two bevel rings used to occupy just the top 23 cm of a
    // 1.60 m hedge. Drop the outer one into the flank to model another
    // tier of branches without adding triangles. The base, end sections
    // and clipped upper edge still use the original profile.
    const radius = Math.abs(z);
    const flank = radius > 0.55;
    const bevel = !flank && radius > 0.36;
    const face = Math.sign(z);
    const turn = (2.48 - variant * 0.87) * x + face * (1.23 + variant * 2.91);
    const branch = edge * (0.65 * Math.sin(turn) + 0.35 * Math.cos(5.37 * x - turn * 0.24));
    const lower = flank ? branch : height * 5.4;
    if (y > 0) {
      const drop = flank ? 0.52 - 0.13 * branch : bevel ? 0.14 : 0.01;
      const lift = flank ? 0.36 * height : height;
      const spread = flank ? 0.035 + 0.074 * branch : bevel ? 0.054 + 0.32 * height : 0.022 * reach;
      // Branches lean out from the stem rather than straight up. Leave
      // the end rings aligned and keep every section in the same order.
      pos.setX(i, x + 0.15 * edge * Math.sin(turn + y * 2.3));
      pos.setY(i, y + lift - drop * edge);
      pos.setZ(i, z + face * edge * spread);
    }
    // The underside of one tier is lit by the ground, the next catches
    // the sky. Don't continue each bright crown down as a vertical stripe.
    const exposure = y > 0 ? lower : -0.54;
    const light = 1 + Math.min(0, exposure) * 0.43 + Math.max(0, exposure) * 0.26;
    tint.setXYZ(i, light * (1 + exposure * 0.16), light, 0.34 + light * 0.66);
  }
  bush.setAttribute("color", tint);
  setHedgeNormals(bush, false);
  bush.computeBoundingBox();
  bush.computeBoundingSphere();
  return bush;
}

/** The bevels need a gradual lighting transition. Keep some outward normal
 * on the end caps to avoid interpolating through zero at their centres. */
export function setHedgeNormals(geometry: THREE.BufferGeometry, jump: boolean) {
  geometry.computeVertexNormals();
  const pos = geometry.getAttribute("position"), normals = geometry.getAttribute("normal");
  const n = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    n.fromBufferAttribute(normals, i);
    if (pos.getY(i) < 0.1) n.y = 0;
    if (!jump) n.x *= Math.abs(pos.getX(i)) > 2.99 ? 0.08 : 0.72;
    if (n.lengthSq() < 1e-8) n.set(0, 1, 0);
    n.normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
}
