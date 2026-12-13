import * as THREE from "three";
import { layWarp, SLEEVE_SIDES } from "./jockeySilks";

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

// Ease the one-row kinks between neighbouring darts. Work on each shape
// once, before computing normals. The rows are not equally spaced at the
// elbow, so use the cut length to place the point along the thread.
function easeSleeve(position: Attribute, uv: Attribute) {
  const sides = SLEEVE_SIDES;
  const source = position.clone();
  const point = new THREE.Vector3(), warp = new THREE.Vector3(), adjacent = new THREE.Vector3();
  for (let i = sides * 3; i < position.count - sides; i++) {
    const t = THREE.MathUtils.smoothstep(uv.getY(i), 0.055, 0.096);
    if (!t) continue;
    const before = uv.getY(i - sides), after = uv.getY(i + sides);
    const fraction = (before - uv.getY(i)) / Math.max(1e-6, before - after);
    warp.fromBufferAttribute(source, i - sides).lerp(adjacent.fromBufferAttribute(source, i + sides), fraction);
    const left = i % sides === 0 ? i + sides - 1 : i - 1;
    const right = (i + 1) % sides === 0 ? i + 1 - sides : i + 1;
    point.fromBufferAttribute(source, i).multiplyScalar(1 - 0.64 * t)
      .addScaledVector(warp, 0.39 * t)
      .addScaledVector(adjacent.fromBufferAttribute(source, left), 0.125 * t)
      .addScaledVector(adjacent.fromBufferAttribute(source, right), 0.125 * t);
    position.setXYZ(i, point.x, point.y, point.z);
  }
}

/** Continue the upper arm's gathered shape around the bent elbow. The silk
 * stretches over the point of the elbow and folds on the inside. The print
 * coordinates measure distance along the sleeve from the shoulder seam. */
export function shapeElbow(sleeve: THREE.BufferGeometry, side: -1 | 1) {
  const { position, normal, uv } = sleeve.attributes;
  const [bent] = sleeve.morphAttributes.position!;
  const [bentNormal] = sleeve.morphAttributes.normal!;
  const point = new THREE.Vector3(), n = new THREE.Vector3();
  const { smoothstep } = THREE.MathUtils;
  const fold = (d: number) => 0.009 * Math.exp(-((d / 0.026) ** 2))
    - 0.005 * Math.exp(-(((d - 0.031) / 0.018) ** 2));
  for (let i = 0; i < position.count; i++) {
    const along = (0.390 - uv.getY(i)) / 0.386;
    const span = smoothstep(along, 0.36, 0.51) * (1 - smoothstep(along, 0.68, 0.88));
    if (!span) continue;
    const a = uv.getX(i) * 2 * Math.PI;
    const across = side * Math.sin(a);
    const inside = smoothstep(Math.cos(a), -0.86, 0.72);
    // The folds fan from the crook across the side of the sleeve, becoming
    // wider and shallower towards the ulna. Keep its point rounded.
    const phase = (along - 0.596) * (53 + inside * 26) + 2.4 * across;
    const tuck = (0.5 + 0.5 * Math.cos(phase)) ** 3;
    const ridge = (0.5 + 0.5 * Math.cos(phase + 1.87)) ** 2;
    const volume = (1 - inside) * Math.exp(-(((along - 0.59) / 0.081) ** 2));
    // Even with the reins extended the rider keeps a bend in each arm.
    // Carry two folded edges out of the crook, on opposite biases. Avoid
    // adding bulk on the innermost ring, where neighbouring rows meet.
    const elbow = along - 0.585;
    const upper = elbow + 0.054 - 0.036 * Math.cos(a);
    const lower = elbow - 0.050 + 0.029 * Math.cos(a);
    const sidePanel = across * across;
    // Lift the outer panel clear of the arm. Leave the seam facing
    // the ribcage snug when the elbow passes close to the knee.
    const outer = smoothstep(across, -0.35, 0.62);
    const gathered = fold(upper) + fold(-lower);
    const forearm = fold(along - 0.754 - 0.08 * Math.cos(a));
    const slack = span * ((0.35 + 0.65 * sidePanel)
      * (0.0027 + gathered + 0.0013 * Math.cos(phase)) + (0.0052 + 0.54 * forearm) * outer);
    point.fromBufferAttribute(position, i).addScaledVector(n.fromBufferAttribute(normal, i), slack);
    position.setXYZ(i, point.x, point.y, point.z);
    const press = 0.006 * volume + inside * (0.006 * ridge - 0.005 * tuck);
    const displacement = slack + span * THREE.MathUtils.lerp(press, 0.001 + 0.86 * gathered, sidePanel * outer);
    point.fromBufferAttribute(bent, i).addScaledVector(n.fromBufferAttribute(bentNormal, i), displacement);
    bent.setXYZ(i, point.x, point.y, point.z);
  }
  easeSleeve(position, uv);
  easeSleeve(bent, uv);
  sleeve.computeVertexNormals();
  const shape = new THREE.BufferGeometry();
  shape.setIndex(sleeve.index);
  shape.setAttribute("position", bent);
  shape.computeVertexNormals();
  const flexed = shape.getAttribute("normal");
  // A single draw combines both sleeves. Each target leaves the opposite
  // sleeve in its rest pose, so the two elbows can take up slack separately.
  sleeve.morphAttributes.position = side < 0 ? [bent, position] : [position, bent];
  sleeve.morphAttributes.normal = side < 0 ? [flexed, normal] : [normal, flexed];
  layWarp(sleeve, SLEEVE_SIDES, side < 0 ? 0 : 1);
  shape.dispose();
}
