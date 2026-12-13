import * as THREE from "three";
import { DIRT_CHUTE, DIRT_1200_TURF_END, NAKAYAMA_OUTER } from "../../../../utils/trackPath";
import { createTurfMaterial, GrassField } from "../grass";
import { GroundContact } from "../groundContact";
import { createCourseUniforms } from "../surfaceCommon";

jest.mock("../noise3d", () => {
  const volume = {};
  return { getNoise3D: () => volume, NOISE3D_GLSL: "" };
});

function inspect(material: THREE.Material) {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.uniforms;
}

function createField(stripePeriod = 16) {
  const contact = new GroundContact();
  const weather = createCourseUniforms(new THREE.Vector3(0, 1, 0));
  const height = { value: 0.068 };
  const wear = new THREE.Texture();
  const field = new GrassField(weather, {
    count: 64, contact, wear, period: 112, stripePeriod,
    bladeWidth: 0.01, bladeHeight: height, color: "#68763d",
  });
  const material = field.mesh.material as THREE.MeshStandardMaterial;
  return { field, material, weather, wear, height, dispose() {
    field.dispose();
    wear.dispose();
    contact.dispose();
  } };
}

it("keeps the mowing passes, wear and daylight aligned on the blade tips and the cut surface", () => {
  const stripePeriod = 12;
  const { material, weather, wear, dispose } = createField(stripePeriod);
  const map = new THREE.Texture();
  const cut = createTurfMaterial(map, weather, stripePeriod, wear);
  try {
    const surface = inspect(cut);
    const tips = inspect(material);
    expect(surface.uNoise3D.value).toBe(tips.uNoise3D.value);
    weather.uCloudCover.value = 0.93;
    weather.uWetness.value = 1;
    for (const shader of [surface, tips]) {
      expect(shader.uStripePeriod.value).toBe(stripePeriod);
      expect(shader.uTurfWear.value).toBe(wear);
      expect(shader.uCloudCover.value).toBe(0.93);
      expect(shader.uWetness.value).toBe(1);
    }
  } finally {
    dispose();
    cut.dispose();
    map.dispose();
  }
});

it("leaves the short dirt start at its original cut and restores the full turf without rebuilding the field", () => {
  const { field, material, height, dispose } = createField();
  try {
    const { uFullTurf, uTurfEnd, uBladeHeight, uTrackSamples, uStripStart } = inspect(material);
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
    dispose();
  }
});
