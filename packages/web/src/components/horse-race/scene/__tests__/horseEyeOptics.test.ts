import * as THREE from "three";
import { eyeMaterial } from "../horseEyeOptics";

jest.mock("../noise3d", () => ({ NOISE3D_GLSL: "", noise3DUniform: () => ({}) }));

function optics(body: string, dapple = false, variation = 0.5) {
  const controls = {
    uGroom: { value: new THREE.Vector3(0.2, variation, 0.8) }, uLid: { value: 0 }, uFlare: { value: 0 }, uJaw: { value: 0 },
  };
  const track = new THREE.Vector4(0, 0, 0, 0), ring = track.clone();
  const material = eyeMaterial(controls, { body, dapple }, track, ring);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  material.dispose();
  return { shader, controls, track, ring, pigment: shader.uniforms.uIrisPigment.value as THREE.Color };
}

it("keeps the eyes brown on a silver coat and varies pigment across chestnut and black runners", () => {
  const grey = optics("#c4c2bb",true).pigment;
  const black = optics("#27242a").pigment;
  const chestnut = optics("#a26740").pigment;
  for (const {r,g,b} of [grey, black, chestnut]) {
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  }
  expect(grey.r).toBeLessThan(0.04);
  expect(chestnut.r / chestnut.b).toBeGreaterThan(black.r / black.b);
  expect(optics("#77432a", false, 0.7).pigment.r).toBeGreaterThan(optics("#77432a", false, 0.1).pigment.r);
});

it("uses one moving lid profile for corneal reflections, iris shading and the waterline", () => {
  const { controls, shader, pigment } = optics("#794632");
  const original = pigment.clone();
  controls.uLid.value = 0.83;
  expect(shader.uniforms.uLid.value).toBe(0.83);
  expect(shader.vertexShader).toContain("lidProfile(p.x)");
  expect(shader.fragmentShader).toContain("lidProfile(p.x)");
  expect(shader.fragmentShader).toContain("uIrisPigment");
  expect(shader.fragmentShader).toContain("reflect(-view, n)");
  expect(pigment).toEqual(original);
});

it("moves the two paddock rails and the racing rail with the runner, without changing the iris", () => {
  const { shader, track, ring } = optics("#482a21");
  const other = optics("#482a21");
  ring.set(186, -148, 27, 21);
  expect(shader.uniforms.uRing.value).toBe(ring);
  expect(other.shader.uniforms.uRing.value.w).toBe(0);
  ring.setScalar(0);
  track.set(0, 1 / 14, -0.75, 1.04);
  expect(shader.uniforms.uTrack.value).toBe(track);
  expect(shader.uniforms.uRing.value.w).toBe(0);
  expect(other.shader.uniforms.uTrack.value.length()).toBe(0);
  expect(shader.fragmentShader).toContain("standLight(site, ray, footprint)");
  expect(shader.fragmentShader).toContain("paddockRails(site, ray, footprint)");
});
