import * as THREE from "three";
import { CinematicBlurPass } from "../postprocess";

jest.mock("three/examples/jsm/postprocessing/Pass.js", () => ({
  Pass: class {},
  FullScreenQuad: class {
    render() {}
    dispose() {}
  },
}));

it.each([10, 16])("露光を等分した各区間の中央に1点ずつ置き、進行方向に偏らせない（%i点）", samples => {
  const depth = new THREE.Texture();
  const pass = new CinematicBlurPass(new THREE.PerspectiveCamera(), depth, samples);
  const pattern: Float32Array = pass["material"].uniforms.uAperture.value;
  const times = Array.from(pattern.filter((_, i) => i % 4 === 3)).sort((a, b) => a - b);
  expect(times).toHaveLength(samples);
  times.forEach((t, i) => expect(t).toBeCloseTo((i + 0.5) / samples, 6));
  pass.dispose();
  depth.dispose();
});

it.each([10, 16])("追走中の露光は描画間隔に追従し、カット時には軌跡も履歴も消す（%i点）", samples => {
  const camera = new THREE.PerspectiveCamera(6, 16 / 9, 0.1, 900);
  const depth = new THREE.Texture();
  const buffer = new THREE.WebGLRenderTarget(64, 36);
  const renderer = { setRenderTarget: jest.fn(), copyFramebufferToTexture: jest.fn() } as unknown as THREE.WebGLRenderer;
  const pass = new CinematicBlurPass(camera, depth, samples);
  pass.temporalSampling = true;
  const u = pass["material"].uniforms;
  const horse = {
    root: new THREE.Group(),
    getUpperBodyPose() {},
    getLegPose() {},
  };
  const draw = (dt: number, shutter = 0.56, runners = [horse], tracking = true, panShutter?: number) => {
    camera.updateMatrixWorld();
    pass.setSettings({ shutter, panShutter, tracking, focusDistance: 70, focusRange: 5, maxCoc: 0.009 });
    pass.setRunners(runners, dt);
    pass.render(renderer, buffer, buffer);
  };
  draw(1 / 60);
  expect(u.uShutter.value).toBe(0);
  expect(u.uPanShutter.value).toBe(0);
  expect(u.uTracking.value).toBe(0);
  horse.root.position.x += 0.6;
  draw(1 / 30);
  expect(u.uTracking.value).toBe(1);
  expect(u.uShutter.value).toBeCloseTo(0.28);
  expect(u.uPanShutter.value).toBeCloseTo(0.28);
  expect(u.uDelta.value[0].x).toBeCloseTo(0.6);
  expect(u.uHasHistory.value).toBe(true);
  draw(1 / 60);
  expect(u.uTracking.value).toBe(1);
  expect(u.uShutter.value).toBeCloseTo(0.56);
  pass.markCut();
  camera.position.set(70, 2, -5);
  horse.root.position.x += 25;
  draw(1 / 60, 0.23, [horse], true, 0.54);
  expect(u.uShutter.value).toBe(0);
  expect(u.uPanShutter.value).toBe(0);
  expect(u.uTracking.value).toBe(0);
  expect(u.uDelta.value[0].x).toBe(0);
  expect(u.uHasHistory.value).toBe(false);
  expect(u.uPrevViewProjection.value).toEqual(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  );
  for (const fps of [30, 60, 120]) {
    draw(1 / fps, 0.23, [horse], true, 0.54);
    expect(u.uTracking.value).toBe(1);
    expect(u.uShutter.value / fps).toBeCloseTo(0.23 / 60, 7);
    expect(u.uPanShutter.value / fps).toBeCloseTo(0.54 / 60, 7);
  }
  draw(1 / 60, 0.31, [horse], false, 0.41);
  expect(u.uTracking.value).toBe(0);
  expect(u.uPanShutter.value).toBeCloseTo(0.41);
  draw(1 / 60, 0.56, []);
  expect(u.uShutter.value).toBe(0);
  draw(1 / 60, 0.56, []);
  expect(u.uTracking.value).toBe(0);
  expect(u.uPanShutter.value).toBeCloseTo(0.56);
  pass.dispose();
  buffer.dispose();
  depth.dispose();
});
