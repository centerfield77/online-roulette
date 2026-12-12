import * as THREE from "three";
import { barrel, drapedCloth, looseHem } from "../horseAnatomy";
import { saddleclothFor } from "../saddlecloth";

describe("race saddlecloth", () => {
  it("joins at the spine and keeps both rear bindings outside the croup", () => {
    const body = new THREE.Mesh(barrel(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster();
    const spine = [-1, 1].map(side => {
      const panel = drapedCloth(side);
      const { position, uv } = panel.attributes;
      const seam: number[][] = [];
      for (let i = 0; i < position.count; i++) {
        const { x, y, z } = new THREE.Vector3().fromBufferAttribute(position, i);
        if (uv.getY(i) === 1) {
          expect(z).toBeCloseTo(0);
          seam.push([x, y]);
        }
        if (uv.getX(i) === (side > 0 ? 0 : 1)) {
          ray.ray.origin.set(x, y, side);
          ray.ray.direction.set(0, 0, -side);
          const hit = ray.intersectObject(body)[0];
          if (hit) expect(side * (z - hit.point.z)).toBeGreaterThan(0);
        }
      }
      return seam;
    });
    expect(spine[0].length).toBeGreaterThan(1);
    expect(spine[0]).toEqual(spine[1].reverse());
  });

  it("holds the saddle still while the hem billows outwards on either side", () => {
    for (const side of [-1, 1]) {
      const cloth = looseHem(drapedCloth(side));
      const [lift, a, b] = cloth.morphAttributes.position!;
      let peak = 0, backwards = 0, underSaddle = 0;
      for (let i = 0; i < lift.count; i++) {
        const amp = Math.hypot(a.getZ(i), b.getZ(i));
        const extension = side * lift.getZ(i);
        peak = Math.max(peak, extension + amp);
        backwards = Math.min(backwards, extension - amp);
        if (cloth.attributes.uv.getY(i) > 0.63) underSaddle = Math.max(underSaddle, extension + amp);
      }
      expect(underSaddle).toBe(0);
      expect(backwards).toBeGreaterThanOrEqual(0);
      expect(peak).toBeGreaterThan(0.02);
      expect(peak).toBeLessThan(0.03);
    }
  });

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
