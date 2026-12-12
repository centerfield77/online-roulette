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
