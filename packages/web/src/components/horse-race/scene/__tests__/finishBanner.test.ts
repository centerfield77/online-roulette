import * as THREE from "three";
import { createEventPost } from "../eventPost";
import { createFinishBanner } from "../courseSignTextures";

it("reuses the winning post print until the race, title or course changes", () => {
  const fillText = jest.fn();
  const context = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createLinearGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, translate() {}, fillRect() {}, beginPath() {}, moveTo() {},
    lineTo() {}, bezierCurveTo() {}, quadraticCurveTo() {}, fill() {}, fillText,
  } as unknown as CanvasRenderingContext2D);
  try {
    const banner = createFinishBanner();
    banner.print("11R", "皐月賞 (G1)", "芝 2,000m");
    const version = banner.texture.version;
    banner.print("11R", "皐月賞 (G1)", "芝 2,000m");
    expect(banner.texture.version).toBe(version);
    expect(fillText.mock.calls.map(([text]) => text)).toEqual(["11R", "皐月賞 (G1)", "NAKAYAMA", "芝 2,000m"]);
    banner.print("11R", "皐月賞 (G1)", "ダート 1,200m");
    banner.print("11R", "中山", "ダート 1,200m");
    banner.print("12R", "中山", "ダート 1,200m");
    expect(banner.texture.version).toBe(version + 3);
    expect(fillText.mock.calls.slice(-4).map(([text]) => text)).toEqual(["12R", "中山", "NAKAYAMA", "ダート 1,200m"]);
    banner.dispose();
  } finally {
    context.mockRestore();
  }
});

it("switches the G1 surround without hiding the mirror or repainting on each odds update", () => {
  const fillText = jest.fn();
  const context = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    canvas: { width: 512, height: 1104 },
    createLinearGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, translate() {}, fillRect() {}, beginPath() {}, moveTo() {},
    lineTo() {}, ellipse() {}, arc() {}, stroke() {}, fillText,
  } as unknown as CanvasRenderingContext2D);
  try {
    const post = createEventPost();
    const info = { grade: "G1", title: "皐月賞 (G1)" } as const;
    post.update(info);
    expect(post.mesh.visible).toBe(true);
    post.mesh.updateMatrixWorld();
    const hits = (x: number, y: number) => new THREE.Raycaster(
      new THREE.Vector3(x, y, 8), new THREE.Vector3(0, 0, -1)
    ).intersectObject(post.mesh).map(hit => hit.point.z);
    for (const y of [0.7, 2, 4.16]) {
      for (const x of [-0.103, 0, 0.103]) {
        const depths = hits(x, y);
        expect(depths.length).toBeGreaterThan(0);
        expect(Math.max(...depths)).toBeLessThan(0.17);
      }
    }
    expect(hits(0, 4.8)[0]).toBeGreaterThan(0.5);
    for (const side of [-1, 1]) {
      for (const y of [1.1, 2.2, 3.48]) {
        expect(hits(side * 0.45, y)).toEqual([]);
        expect(hits(side * 0.94, y)[0]).toBeGreaterThan(0.5);
      }
    }
    post.update({ ...info });
    expect(fillText.mock.calls.map(([text]) => text)).toEqual(["N A K A Y A M A", "皐月賞", "GⅠ"]);
    post.update({ ...info, grade: "G2" });
    expect(post.mesh.visible).toBe(false);
    post.update({ grade: "G1", title: "有馬記念 (G1)" });
    expect(post.mesh.visible).toBe(true);
    expect(fillText.mock.calls.at(-2)?.[0]).toBe("有馬記念");
    post.update(null);
    expect(post.mesh.visible).toBe(false);
    post.dispose();
  } finally {
    context.mockRestore();
  }
});
