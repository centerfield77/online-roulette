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
