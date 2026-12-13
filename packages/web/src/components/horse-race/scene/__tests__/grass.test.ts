import * as THREE from "three";
import { DIRT_CHUTE, DIRT_1200_TURF_END, NAKAYAMA_OUTER } from "../../../../utils/trackPath";
import { GrassField } from "../grass";
import { GroundContact } from "../groundContact";
import { createCourseUniforms } from "../surfaceCommon";

jest.mock("../noise3d", () => ({ getNoise3D: () => null, NOISE3D_GLSL: "" }));

it("leaves the short dirt start at its original cut and restores the full turf without rebuilding the field", () => {
  const contact = new GroundContact();
  const height = { value: 0.068 };
  const wear = new THREE.Texture();
  const field = new GrassField(createCourseUniforms(new THREE.Vector3(0,1,0)), {
    count: 64, contact, wear, period: 112, stripePeriod: 16, finishX: 260, trackHalfWidth: 13.5,
    bladeWidth: 0.01, bladeHeight: height, color: "#68763d",
  });
  try {
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" } as THREE.WebGLProgramParametersWithUniforms;
    const material = field.mesh.material as THREE.MeshStandardMaterial;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.uTurfWear.value).toBe(wear);
    const { uFullTurf, uTurfEnd, uBladeHeight, uTrackSamples, uStripStart } = shader.uniforms;
    const geometry = field.mesh.geometry as THREE.InstancedBufferGeometry;
    const roots = geometry.getAttribute("aBlade");
    field.setCenter(0, NAKAYAMA_OUTER, Infinity);
    expect(uFullTurf.value).toBe(1);
    height.value = 0.028;
    field.setCenter(DIRT_1200_TURF_END-7, DIRT_CHUTE, DIRT_1200_TURF_END);
    expect(uFullTurf.value).toBe(0);
    expect(uTurfEnd.value).toBe(DIRT_1200_TURF_END);
    expect(uBladeHeight.value).toBe(0.028);
    for (let i = 0; i < uTrackSamples.value.length; i++) {
      expect(uTrackSamples.value[i].y).toBe(DIRT_CHUTE.pointAt(uStripStart.value + 4*i).y);
    }
    height.value = 0.068;
    field.setCenter(0, NAKAYAMA_OUTER, Infinity);
    expect(uFullTurf.value).toBe(1);
    expect(uBladeHeight.value).toBe(0.068);
    expect(geometry.instanceCount).toBe(64);
    expect(geometry.getAttribute("aBlade")).toBe(roots);
    expect(material.depthWrite).toBe(false);
  } finally {
    field.dispose();
    wear.dispose();
    contact.dispose();
  }
});
