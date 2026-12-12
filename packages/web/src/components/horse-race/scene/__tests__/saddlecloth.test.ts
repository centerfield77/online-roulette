import { saddleclothFor } from "../saddlecloth";

describe("race saddlecloth", () => {
  it("separates the race colors from the runner's cap", () => {
    const g1 = saddleclothFor("G1", "有馬記念");
    expect(new Set([g1.cloth, saddleclothFor("G2", "").cloth, saddleclothFor("G3", "").cloth]).size).toBe(3);
    expect(saddleclothFor("OP", "").ink).toBe(g1.ink);
    expect(saddleclothFor("", "").ink).not.toBe(g1.ink);
  });
  it("reserves the classic designs for G1", () => {
    const classic = saddleclothFor("G1", "第86回 皐月賞");
    expect(classic.cloth).toEqual(saddleclothFor("G1", "").cloth);
    expect(classic.ink).not.toEqual(saddleclothFor("G1", "").ink);
    expect(saddleclothFor("G1", "東京優駿（日本ダービー）").piping).toBeDefined();
    expect(saddleclothFor("G2", "日本ダービー")).toEqual(saddleclothFor("G2", ""));
  });
});
