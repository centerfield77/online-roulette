import * as THREE from "three";

// 競馬場コース上の標識（ハロン棒・ゴール板）用テクスチャを手続き生成する。
// 外部画像やフォントファイルは使用せず、Canvas 2D API で直接描画することで
// ネットワーク読み込み待ちやアセットの欠損を防いでいる。

/**
 * 2D Canvas 要素とそのコンテキストを初期化して返す
 */
export const makeCanvas = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas not available");
  }
  return { canvas, ctx };
};

/**
 * Canvas から標識用 Three.js テクスチャを生成して共通設定を適用する
 */
export const toSignTexture = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

// =============================================================================
// 1. ハロン棒の数字アトラス (createFurlongNumberAtlas)
// =============================================================================

const FURLONG_ATLAS_SIZE = 2048;
const FURLONG_GRID_COUNT = 6;
const FURLONG_CELL_SIZE = FURLONG_ATLAS_SIZE / FURLONG_GRID_COUNT; // 341.333...

/**
 * ハロン棒（残り距離標示板）用の数字アトラス（1〜36）を生成する。
 * 6x6 マスの 2048x2048 テクスチャに、残り距離 100m〜3600m に対応する数字を配置する。
 */
export const createFurlongNumberAtlas = (): {
  texture: THREE.CanvasTexture;
  cellUv: (meters: number) => { offset: THREE.Vector2; repeat: THREE.Vector2 };
  dispose: () => void;
} => {
  const { canvas, ctx } = makeCanvas(FURLONG_ATLAS_SIZE, FURLONG_ATLAS_SIZE);

  // 白地ベース
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, FURLONG_ATLAS_SIZE, FURLONG_ATLAS_SIZE);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  // 1 から 36 までの数字を 6x6 のセルに描画
  for (let i = 0; i < 36; i += 1) {
    const num = i + 1;
    const col = i % FURLONG_GRID_COUNT;
    const row = Math.floor(i / FURLONG_GRID_COUNT);
    const cx = (col + 0.5) * FURLONG_CELL_SIZE;
    const cy = (row + 0.5) * FURLONG_CELL_SIZE;

    const isSingleDigit = num < 10;
    const text = String(num);

    // 円の内側に収めるため、2桁の場合はフォントサイズと最大描画幅を詰める。
    // Why not: 単一フォントサイズで描画しなかったのは、2桁数字（特に 20〜36）が
    // 標示板形状である円の内接領域からはみ出して外周赤枠と重なるのを防ぐため。
    ctx.font = isSingleDigit ? "900 216px sans-serif" : "900 196px sans-serif";
    const maxWidth = isSingleDigit
      ? FURLONG_CELL_SIZE * 0.72
      : FURLONG_CELL_SIZE * 0.76;

    // 遠景での視認性向上のため、暗い赤の太い縁取りを施した後に鮮やかな赤で塗りつぶす
    ctx.lineWidth = 14;
    ctx.strokeStyle = "#9a0007";
    ctx.strokeText(text, cx, cy + 4, maxWidth);

    ctx.fillStyle = "#d32f2f";
    ctx.fillText(text, cx, cy + 4, maxWidth);
  }

  const texture = toSignTexture(canvas);

  // 事前に 36 パターン分の UV を事前計算してテーブルに保持する。
  // Why not: cellUv 呼び出しのたびに new THREE.Vector2 を動的生成しなかったのは、
  // アニメーションループ内や距離更新時の不要な GC プレッシャーをゼロにするため。
  const repeat = new THREE.Vector2(1 / FURLONG_GRID_COUNT, 1 / FURLONG_GRID_COUNT);
  const uvCache: Array<{ offset: THREE.Vector2; repeat: THREE.Vector2 }> = [];

  for (let i = 0; i < 36; i += 1) {
    const col = i % FURLONG_GRID_COUNT;
    const row = Math.floor(i / FURLONG_GRID_COUNT);

    // Three.js の CanvasTexture は flipY = true（デフォルト）で反転される。
    // Canvas 上で最上段 (row = 0) のマスは UV 空間の v = 1 に対応するため、
    // マスの下端 offset.y は (GRID_COUNT - 1 - row) / GRID_COUNT となる。
    // これにより、メッシュの v=0..1 に正立した数字がテクスチャマッピングされる。
    const offset = new THREE.Vector2(
      col / FURLONG_GRID_COUNT,
      (FURLONG_GRID_COUNT - 1 - row) / FURLONG_GRID_COUNT
    );
    uvCache.push({ offset, repeat });
  }

  const cellUv = (meters: number) => {
    // 100m 単位に丸め、1〜36 のインデックス範囲内にクランプする
    const num = Math.min(36, Math.max(1, Math.round(meters / 100)));
    return uvCache[num - 1];
  };

  const dispose = () => {
    texture.dispose();
  };

  return { texture, cellUv, dispose };
};

/** One atlas for the two printed panels either side of the winning post.
 * Changing the runners or updating the odds doesn't require a repaint. */
export function createFinishBanner() {
  const { canvas, ctx } = makeCanvas(1536, 256);
  const texture = toSignTexture(canvas);
  let printed = "";
  function print(round: string, title: string, course: string) {
    const key = JSON.stringify([round, title, course]);
    if (printed === key) return;
    printed = key;
    const paper = ctx.createLinearGradient(0, 0, 0, 128);
    paper.addColorStop(0, "#9daba6");
    paper.addColorStop(0.05, "#dadbd1");
    paper.addColorStop(0.24, "#f6f4ec");
    paper.addColorStop(0.87, "#dfdfd8");
    paper.addColorStop(1, "#9caca3");
    for (const [i, label] of [title, course].entries()) {
      ctx.save();
      ctx.translate(0, i * 128);
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, 1536, 128);
      ctx.fillStyle = "#126c68";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(162, 0);
      ctx.bezierCurveTo(142, 84, 360, 95, 448, 128);
      ctx.lineTo(0, 128);
      ctx.fill();
      ctx.fillStyle = "#94b537";
      ctx.beginPath();
      ctx.moveTo(58, 0);
      ctx.quadraticCurveTo(145, 84, 362, 128);
      ctx.lineTo(249, 128);
      ctx.fill();
      ctx.fillStyle = "#13344c";
      ctx.font = 'bold 72px "Hiragino Sans", "Noto Sans JP", sans-serif';
      ctx.textAlign = "center";
      // The inner rail uprights are 3 m apart. Keep the text within
      // each opening when viewed from the finish camera.
      ctx.fillText(i ? "NAKAYAMA" : round, i ? 634 : 438, 84, i ? 482 : 168);
      ctx.fillText(label, i ? 1230 : 941, 84, i ? 456 : 652);
      // Folded hems and eyelets along the edges of the print.
      for (const y of [10, 118]) for (let x = 18; x < 1536; x += 150) {
        ctx.fillStyle = "#f8f5ea";
        ctx.fillRect(x - 4, y - 4, 8, 9);
        ctx.fillStyle = "#36504f";
        ctx.fillRect(x - 3, y - 3, 6, 6);
      }
      ctx.restore();
    }
    texture.needsUpdate = true;
  }
  return { texture, print, dispose: () => texture.dispose() };
}

/** Enamel and the mirrored slit on the twin panels of the winning post. */
export const createFinishPostArt = () => {
  const { canvas, ctx } = makeCanvas(384, 768);
  const enamel = ctx.createLinearGradient(0, 0, 0, 768);
  enamel.addColorStop(0, "#102932");
  enamel.addColorStop(0.22, "#336459");
  enamel.addColorStop(0.71, "#21534d");
  enamel.addColorStop(1, "#102c30");
  ctx.fillStyle = enamel;
  ctx.fillRect(0, 0, 384, 768);
  for (const x of [16, 131, 253, 368]) {
    ctx.fillStyle = "#b8b6a2";
    ctx.fillRect(x, 46, 2, 701);
    for (let y = 175; y < 755; y += 137) {
      ctx.fillStyle = "#17242b";
      ctx.fillRect(x - 4, y, 10, 10);
      ctx.fillStyle = "#abc0b9";
      ctx.fillRect(x - 3, y, 8, 6);
    }
  }
  ctx.fillStyle = "#0a242c";
  ctx.fillRect(142, 81, 100, 687);
  ctx.fillStyle = "#d4d9cc";
  for (const x of [144, 236]) ctx.fillRect(x, 80, 5, 688);
  ctx.fillStyle = "#e6e3d3";
  ctx.font = "600 62px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("中", 76, 424);
  ctx.fillText("山", 308, 424);
  const texture = toSignTexture(canvas);
  return { texture, dispose: () => texture.dispose() };
};
