import * as THREE from "three";
import { faceShape } from "../jockeyFace";

it.each([-1, 0, 1])("moves the jaw and cheeks independently on rider profile %i", profile => {
  const face = faceShape(new THREE.Vector3(profile, -profile, profile));
  const mesh = new THREE.Mesh(face, new THREE.MeshBasicMaterial());
  const weights = mesh.morphTargetInfluences!;
  expect(weights).toHaveLength(2);
  const { position, normal } = face.attributes;
  const [breath, push] = face.morphAttributes.position!;
  const [openNormal, pushNormal] = face.morphAttributes.normal!;
  const delta = new THREE.Vector3(), rest = new THREE.Vector3();
  let lip = 0, cheek = 0, hinge = 0, still = 0, lipTurn = 0, cheekTurn = 0;
  weights[0] = weights[1] = 1;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = Math.abs(position.getZ(i));
    mesh.getVertexPosition(i, delta);
    delta.sub(rest.fromBufferAttribute(position, i));
    if (y > 0.01) still = Math.max(still, delta.length());
    if (x < -0.025) hinge = Math.max(hinge, Math.abs(breath.getY(i) - y));
    // Include the hinge of the lower lip at the fitted mouth line.
    if (x > 0.080 && z < 0.01 && y < -0.050 && y > -0.065) {
      lip = Math.max(lip, y - breath.getY(i));
      lipTurn = Math.max(lipTurn, Math.abs(openNormal.getY(i) - normal.getY(i)));
    }
    if (y < -0.019 && y > -0.046 && z > 0.035) {
      cheek = Math.max(cheek, push.getY(i) - y);
      cheekTurn = Math.max(cheekTurn, Math.abs(pushNormal.getZ(i) - normal.getZ(i)));
    }
  }
  expect(still).toBeLessThan(0.0002);
  expect(hinge).toBeLessThan(0.0001);
  expect(lip).toBeGreaterThan(0.006);
  expect(cheek).toBeGreaterThan(0.003);
  expect(lipTurn).toBeGreaterThan(0.04);
  expect(cheekTurn).toBeGreaterThan(0.04);
  face.dispose();
  mesh.material.dispose();
});
