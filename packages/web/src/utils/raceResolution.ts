/** Use additional samples for fine geometry on 1× screens, native pixels on
 * Retina/4K. At very high resolutions keep the HDR and depth buffers within
 * the same memory budget as a 4K frame with MSAA. */
export function liveResolution(width: number, height: number, dpr: number, compact: boolean, maxSize: number) {
  // The normal desktop stage is about 606 CSS pixels wide. Feed the live
  // recorder from a detailed source here as well as in fullscreen mode.
  const stage = Math.min(3.25, 1920 / width, 1200 / height);
  const supersample = compact ? 1 : Math.max(stage, Math.min(1.5, 2304 / width, 1296 / height));
  const pixelRatio = Math.min(
    Math.max(supersample, Math.min(dpr, compact ? 1.5 : 2)),
    Math.sqrt((3840 * 2160) / (width * height)), maxSize / Math.max(width, height)
  );
  const pixels = width * height * pixelRatio * pixelRatio;
  return { pixelRatio, samples: pixels > 5_000_000 ? 0 : 4 };
}

const pupil = [[-3, -1], [1, -3], [-1, 3], [3, 1]] as const;

export const FINISH_CLIP = {
  width: 7680, height: 4320, fps: 30, seconds: 6, warmup: 0.5,
  codec: "hvc1.1.6.L183.B0", bitrate: 165_000_000,
  exposure: 1 / 120, samples: pupil.length,
} as const;

// Four interleaved pixel positions. Open the shutter for 1/120 s in each
// 1/30 s frame. All times are absolute, independent of encoder throughput.
export function exposureSamples(frame: number) {
  return pupil.map(([x, y], i) => ({
    x: x / 8, y: y / 8,
    time: FINISH_CLIP.warmup + frame / FINISH_CLIP.fps + ((i + 0.5) / pupil.length - 0.5) * FINISH_CLIP.exposure,
  }));
}
