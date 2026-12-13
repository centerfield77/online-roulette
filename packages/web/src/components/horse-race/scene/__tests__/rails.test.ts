import * as THREE from "three";
import { takeNode } from "../models";
import { createModelRails } from "../rails";
import { createCourseUniforms } from "../surfaceCommon";

jest.mock("../models", () => ({ takeNode: jest.fn() }));

function inspectMaterial(mesh: THREE.InstancedMesh) {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" } as THREE.WebGLProgramParametersWithUniforms;
  (mesh.material as THREE.MeshStandardMaterial).onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.uniforms;
}

it("keeps the fittings centred on the inner and outer pipes and shares the weathering volume", () => {
  jest.mocked(takeNode).mockImplementation((_, name) => {
    // Sample each beam at opposite ends of its section, plus one upright.
    const inner = name === "InnerRailSegment";
    const points = inner
      ? [0, 1.100, 0, 3, 1.037, 0.057]
      : [0, 1.100, 0, 3, 1.045, 0.055, 0, 0.584, 0, 3, 0.55, 0.034];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([...points, 0.041, 0.39, 0], 3));
    return { origin: new THREE.Vector3(), parts: [
      { geometry, materialName: "RailWhite", color: new THREE.Color() },
      { geometry: new THREE.BoxGeometry(0.07, 0.08, 0.08).translate(0, 1.045, 0), materialName: "RailBase", color: new THREE.Color() },
    ] };
  });
  const uniforms = createCourseUniforms(new THREE.Vector3(0, 1, 0));
  const atlas = new THREE.Texture();
  const matrix = new THREE.Matrix4().makeScale(0.625, 1, 1).setPosition(810, 0, 810);
  const rails = createModelRails({} as Parameters<typeof createModelRails>[0], uniforms,
    { inner: [matrix], outer: [matrix] }, () => 0, atlas);
  try {
    // One draw apiece for the beams, the hardware and the braces on each side.
    const meshes = rails.group.children as THREE.InstancedMesh[];
    expect(meshes).toHaveLength(6);
    const volumes = new Set();
    for (const mesh of meshes.filter(mesh => mesh.geometry.hasAttribute("verge"))) {
      const brace = inspectMaterial(mesh);
      expect(brace.uWetness).toBe(uniforms.uWetness);
      expect(brace.uSkyHorizon).toBe(uniforms.uSkyHorizon);
      expect(brace.uBladeAtlas.value).toBe(atlas);
      volumes.add(brace.uRailDetail.value);
    }
    const panels = meshes.filter(mesh => !mesh.geometry.hasAttribute("verge"));
    for (const [paint, fixing] of [[panels[0], panels[1]], [panels[2], panels[3]]]) {
      const tube = paint.geometry.getAttribute("aTube");
      const hardware = inspectMaterial(fixing);
      const finish = inspectMaterial(paint);
      expect(hardware.uWetness).toBe(uniforms.uWetness);
      expect(finish.uWetness).toBe(uniforms.uWetness);
      // Each full pitch still spans three physical metres, without
      // restarting the same dirt pattern at every upright on a straight.
      const frame: THREE.Matrix3 = finish.uRailFrame.value;
      const vertical = new THREE.Vector3(0, 3, 0).applyMatrix3(frame);
      expect(vertical.equals(new THREE.Vector3(0, 1, 0))).toBe(true);
      for (const pitch of [new THREE.Vector3(3, 0, 0), new THREE.Vector3(0, 0, 3)]) {
        const step = pitch.applyMatrix3(frame);
        expect(step.length()).toBeCloseTo(1, 6);
        expect(step.y).toBe(0);
        expect(step.distanceTo(step.clone().round())).toBeGreaterThan(0.25);
      }
      expect(finish.uRailDetail.value.generateMipmaps).toBe(true);
      expect(finish.uRailDetail.value.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      volumes.add(finish.uRailDetail.value);
      expect(fixing.instanceMatrix.array).toEqual(paint.instanceMatrix.array);
      for (let i = 0; i < tube.count - 1; i++) {
        expect(tube.getX(i)).toBeCloseTo(i < 2 ? hardware.uSaddleHeight.value.x : hardware.uSaddleHeight.value.y, 6);
        expect(tube.getY(i)).toBeGreaterThan(0);
      }
      expect(tube.getY(tube.count - 1)).toBeLessThan(0);
    }
    expect(volumes.size).toBe(1);
  } finally {
    rails.dispose();
    atlas.dispose();
  }
});
