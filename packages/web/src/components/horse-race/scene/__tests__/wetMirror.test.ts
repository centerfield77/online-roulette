import { Group, Vector3 } from "three";
import { DIRT_CHUTE, DIRT_1200_TURF_END, type CoursePath } from "../../../../utils/trackPath";
import type { LegPose, UpperBodyPose } from "../limbMotion";
import { WetMirror } from "../wetMirror";

const flat: CoursePath = {
  circumference: 1600,
  pointAt: (x, z = 0) => ({ x, y: 0, z, dirX: 1, dirZ: 0 }),
};

function runner(lift = 0) {
  return {
    root: new Group(),
    getLegPose(_index: number, pose: LegPose) {
      pose.sole.set(0, lift, 0);
      pose.fetlock.set(0, lift + 0.17, 0);
      pose.joint.set(0, lift + 0.54, 0);
      pose.root.set(0, 1, 0);
    },
    getUpperBodyPose(pose: UpperBodyPose) {
      for (const point of pose.points) point.set(0, 1.3, 0);
    },
  };
}

function mask(mirror: WetMirror, x: number, z: number) {
  const { width, data } = mirror.texture.image;
  const uv = mirror.transform;
  return data[Math.floor((z * uv.z + uv.y) * width) * width + Math.floor((x * uv.z + uv.x) * width)];
}

it("蹄の接地位置からカメラ側に映り込みが伸び、離地すると水面との間に隙間ができる", () => {
  const mirror = new WetMirror();
  const eye = new Vector3(0, 2, 10);
  mirror.update([runner()], eye, flat, [0], [0]);
  expect(mask(mirror, 0, 0)).toBeGreaterThan(150);
  expect(mask(mirror, 0, 0.65)).toBeGreaterThan(100);
  expect(mask(mirror, 0, -0.65)).toBe(0);
  eye.z = -10;
  mirror.update([runner(0.25)], eye, flat, [0], [0]);
  expect(mask(mirror, 0, 0)).toBe(0);
  expect(mask(mirror, 0, 0.65)).toBe(0);
  expect(mask(mirror, 0, -1.3)).toBeGreaterThan(60);
  mirror.dispose();
});

it("芝発走の最後尾がダートに移るまで、その馬を水面に映さない", () => {
  const mirror = new WetMirror();
  const eye = new Vector3(0, 6, 12);
  const first = runner(), last = runner();
  first.root.position.x = 4;
  const s = DIRT_1200_TURF_END;
  mirror.update([first, last], eye, DIRT_CHUTE, [s, s], [6, -6]);
  expect(mask(mirror, 4, 0)).toBeGreaterThan(100);
  expect(mask(mirror, 0, 0)).toBe(0);
  mirror.update([first, last], eye, DIRT_CHUTE, [s + 2, s - 2], [0, 0]);
  expect(mask(mirror, 4, 0)).toBeGreaterThan(100);
  expect(mask(mirror, 0, 0)).toBe(0);
  first.root.visible = false;
  mirror.update([first, last], eye, DIRT_CHUTE, [s + 2, s - 2], [0, 0]);
  expect(mirror.transform.z).toBe(0);
  mirror.update([first, last], eye, DIRT_CHUTE, [s + 6, s + 2], [0, 0]);
  expect(mask(mirror, 0, 0)).toBeGreaterThan(100);
  expect(mask(mirror, 4, 0)).toBe(0);
  mirror.dispose();
});

it("馬群が縦に伸びた場合も先頭と最後尾が映り、カメラを切ると無効になる", () => {
  const mirror = new WetMirror();
  const first = runner(), last = runner();
  first.root.position.x = 125;
  mirror.update([first, last], new Vector3(65, 35, 20), flat, [125, 0], [0, 0]);
  expect(mask(mirror, 0, 0)).toBeGreaterThan(0);
  expect(mask(mirror, 125, 0)).toBeGreaterThan(0);
  expect(mask(mirror, 65, 0)).toBe(0);
  mirror.clear();
  expect(mirror.transform.z).toBe(0);
  mirror.dispose();
});
