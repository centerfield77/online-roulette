import * as THREE from "three";

/** Continue the upper arm's gathered shape around the bent elbow. The silk
 * stretches over the point of the elbow and folds on the inside. The print
 * coordinates measure distance along the sleeve from the shoulder seam. */
export function shapeElbow(sleeve: THREE.BufferGeometry, side: -1 | 1) {
  const { position, normal, uv } = sleeve.attributes;
  const [bent] = sleeve.morphAttributes.position!;
  const [bentNormal] = sleeve.morphAttributes.normal!;
  const point = new THREE.Vector3(), n = new THREE.Vector3();
  const { smoothstep } = THREE.MathUtils;
  const fold = (d: number) => 0.0064 * Math.exp(-((d / 0.025) ** 2))
    - 0.0041 * Math.exp(-(((d - 0.031) / 0.018) ** 2));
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
    const slack = span * (0.35 + 0.65 * sidePanel)
      * (0.0027 + fold(upper) + fold(-lower) + 0.0018 * Math.cos(phase));
    point.fromBufferAttribute(position, i).addScaledVector(n.fromBufferAttribute(normal, i), slack);
    position.setXYZ(i, point.x, point.y, point.z);
    const displacement = slack + span * (0.006 * volume + inside * (0.006 * ridge - 0.005 * tuck));
    point.fromBufferAttribute(bent, i).addScaledVector(n.fromBufferAttribute(bentNormal, i), displacement);
    bent.setXYZ(i, point.x, point.y, point.z);
  }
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
  shape.dispose();
}
