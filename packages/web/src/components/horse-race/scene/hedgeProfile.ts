import * as THREE from "three";

// The six-metre model has a cross section every 30 cm. Each row is a
// different planting rhythm. Low points sit between neighbouring crowns.
const crowns = [
  [0, 2, 4, -1, -10, -5, 3, 6, 7, 3, -7, -13, -3, 4, 2, -5, -6, 1, 5, 4, 0],
  [0, -6, -9, -3, 4, 7, 6, 3, -6, -2, 4, 1, -6, -12, -4, 0, 4, 6, 3, -2, 0],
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
    const side = THREE.MathUtils.smoothstep(Math.abs(z), 0.24, 0.62);
    const shoulder = THREE.MathUtils.smoothstep(3 - Math.abs(x), 0, 0.74) * side;
    // Stagger the shoots on opposite faces so each low point does not
    // turn into a groove all the way across the top of the row.
    const reach = shoulder * Math.sin(3.2 * x + 4.1 * z + variant * 2.7);
    const height = (crowns[variant][section] ?? 0) * 0.01 + 0.046 * reach;
    if (y > 0) {
      pos.setY(i, y + height - 0.11 * shoulder);
      pos.setZ(i, z * (1 + 0.71 * height + 0.062 * shoulder + 0.063 * reach));
    }
    // The recesses see less sky. Keep a cool fill even at the darkest roots.
    const light = 1 + Math.min(0, height) * 2.8 + Math.max(0, height) * 1.3;
    tint.setXYZ(i, light * (1 + height), light, 0.33 + light * 0.67);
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
