import * as THREE from "three";
import { createInfield } from "../infield";
import { pavilion } from "../infieldLayout";
import { createCourseUniforms } from "../surfaceCommon";

jest.mock("../environment", () => ({ POND: { x: 117, z: 90.5, radiusX: 55, radiusZ: 16 } }));

const uniforms = createCourseUniforms(new THREE.Vector3(-0.53, 0.45, -0.47));
const hall = createInfield(() => 0, uniforms);
const walls = hall.group.getObjectByName("Nakayama infield terrace") as THREE.InstancedMesh;
const glazing = hall.group.getObjectByName("Infield glazing") as THREE.InstancedMesh;
const edge = pavilion.z - pavilion.depth / 2;

function bounds(mesh: THREE.InstancedMesh) {
  const matrix = new THREE.Matrix4();
  mesh.geometry.computeBoundingBox();
  return Array.from({ length: mesh.count }, (_, index) => {
    mesh.getMatrixAt(index, matrix);
    return mesh.geometry.boundingBox!.clone().applyMatrix4(matrix);
  });
}

afterAll(() => hall.dispose());

it("一階の窓は外壁から出し、すべての窓台を柱とガラスの間に収める", () => {
  const panes = bounds(glazing).filter(box => Math.abs(box.max.z - edge) < 0.02);
  const sills = bounds(walls).filter(box => Math.abs(box.max.z - edge) < 0.02 && box.min.y > 0.66 && box.max.y < 0.8);
  expect(panes).toHaveLength(40);
  expect(sills).toHaveLength(panes.length);
  for (const [i, pane] of panes.entries()) {
    expect(pane.min.z).toBeLessThan(edge);
    expect(pane.max.z).toBeGreaterThan(edge);
    expect(sills[i].min.x).toBeCloseTo(pane.min.x, 4);
    expect(sills[i].max.x).toBeCloseTo(pane.max.x, 4);
    expect(sills[i].min.z).toBeLessThan(pane.min.z);
    expect(sills[i].max.y).toBeGreaterThanOrEqual(pane.min.y);
  }
});

it("左右の階段の段鼻が屋上の高さまで続き、下の観客通路に張り出さない", () => {
  const parts = bounds(walls);
  for (const side of [-1, 1]) {
    const noses = parts.filter(box => Math.abs(box.max.z - box.min.z - 2.4) < 0.01 && box.max.z < edge - 2.58
      && side * (box.min.x - pavilion.x) > 0);
    expect(noses).toHaveLength(18);
    for (let i = 1; i < noses.length; i++) {
      expect(noses[i].max.y - noses[i - 1].max.y).toBeCloseTo(4.23 / 18, 4);
      expect(Math.abs(noses[i].min.x - noses[i - 1].min.x)).toBeCloseTo(0.43, 4);
    }
    expect(noses[17].max.y).toBeCloseTo(4.23, 4);
    const opening = pavilion.x + side * 44.95;
    const passage = new THREE.Box3(
      new THREE.Vector3(opening - 1.3, 4.24, edge - 4.68),
      new THREE.Vector3(opening + 1.3, 6.24, edge - 1.7),
    );
    expect(parts.some(part => part.intersectsBox(passage))).toBe(false);
    const onLanding = new THREE.Vector3(opening, 4.22, edge - 3.57);
    expect(parts.some(part => part.containsPoint(onLanding))).toBe(true);
  }
  expect(Math.min(...parts.map(box => box.min.z))).toBeGreaterThan(edge - 5.1);
});

it("天候と視点に合わせて一つの不透明な窓材で反射と室内を描き分ける", () => {
  const material = glazing.material as THREE.MeshStandardMaterial;
  expect(material.transparent).toBe(false);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.uniforms.uSkyHorizon).toBe(uniforms.uSkyHorizon);
  expect(shader.uniforms.uWetness).toBe(uniforms.uWetness);
  expect(shader.vertexShader).toContain("modelMatrix * instanceMatrix");
  expect(shader.vertexShader).toContain("pane - cameraPosition");
  expect(shader.fragmentShader).toContain("fwidth(vWindow)");
  expect(shader.fragmentShader).toContain("#include <fog_fragment>");
});
