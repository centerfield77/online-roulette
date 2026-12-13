import { MathUtils } from "three";

// 中山のマルチ画面ターフビジョンの発光面（m）。
// https://www.jra.go.jp/facilities/race/nakayama/rcmap/
export const VISION_WIDTH = 40.8;
export const VISION_HEIGHT = 9.6;
export const VISION_CENTER_Y = 7.35;
// モデル上で発光面から手前に張り出す上庇と左右の枠。外装の前端と落ちる影をそろえる。
export const VISION_HOOD_DEPTH = 0.385;
export const VISION_REVEAL_DEPTH = 0.236;

// 左側は16:9の入線映像。狭い端末では確定後だけ右側の馬名と着順を大きく映す。
export const VISION_VIDEO_WIDTH = VISION_HEIGHT * 16 / 9;
export function boardFrame(aspect: number, width: number, shotSeconds: number, confirmedSeconds: number) {
  const fill = 0.86 + 0.075 * MathUtils.smootherstep(shotSeconds, 0, 3.4);
  const crop = width < 620 ? VISION_VIDEO_WIDTH * MathUtils.smootherstep(confirmedSeconds, 0, 1.55) : 0;
  return {
    shift: crop / 2,
    height: Math.max(VISION_HEIGHT + 5, (VISION_WIDTH + 1.1 - crop) / (fill * aspect)),
  };
}
