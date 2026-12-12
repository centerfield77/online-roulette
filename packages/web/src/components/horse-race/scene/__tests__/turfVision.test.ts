import * as THREE from "three";
import { TurfVision } from "../turfVision";
import { VISION_VIDEO_WIDTH, VISION_WIDTH } from "../visionDimensions";

jest.mock("three/examples/jsm/postprocessing/Pass.js", () => ({
  FullScreenQuad: class { dispose() {} },
}));

// 描画対象の三角形だけを調べる。板と映像の重なる領域は遠景でちらつきの原因になる。
function leftEdge(mesh: THREE.Mesh) {
  const { index, attributes, drawRange: { start, count } } = mesh.geometry;
  if (!index) throw new Error("Missing screen indices");
  let x = Infinity;
  for (let i = start; i < Math.min(start + count, index.count); i++) {
    x = Math.min(x, attributes.position.getX(index.getX(i)));
  }
  return x + mesh.position.x;
}

it("keeps the panel out of the picture during live, photo and result, including a late still frame", () => {
  const context = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  const board = new TurfVision();
  const [panel, video] = board.group.children as [THREE.Mesh, THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>];
  const still = new THREE.Texture();
  still.image = { width: 1920, height: 1080 };
  const boundary = -VISION_WIDTH / 2 + VISION_VIDEO_WIDTH;
  try {
    expect(leftEdge(panel)).toBeCloseTo(boundary);
    expect(leftEdge(video)).toBeCloseTo(-VISION_WIDTH / 2);
    board.setPhoto(still, [], 0);
    board.setState({ mode: "photo" });
    expect(leftEdge(panel)).toBeCloseTo(boundary);
    expect(video.material.uniforms.uOverlay.value).toBeInstanceOf(THREE.CanvasTexture);

    board.setState({ mode: "result" });
    expect(video.visible).toBe(false);
    expect(leftEdge(panel)).toBeCloseTo(-VISION_WIDTH / 2);
    board.setFinishFrame(still);
    expect(video.visible).toBe(true);
    expect(leftEdge(panel)).toBeCloseTo(boundary);
    expect(video.material.uniforms.uOverlay.value).toBeNull();

    board.reset();
    expect(board.showsVideo).toBe(true);
    expect(video.material.uniforms.uOverlay.value).toBeInstanceOf(THREE.CanvasTexture);
  } finally {
    board.dispose();
    still.dispose();
    context.mockRestore();
  }
});
