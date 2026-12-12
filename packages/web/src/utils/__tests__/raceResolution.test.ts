import { exposureSamples, FINISH_CLIP, liveResolution } from "../raceResolution";
import { replayStartTime } from "../raceTiming";

describe("race camera output", () => {
  it("keeps a dense desktop image and does not multiply the MSAA footprint at 4K", () => {
    const embedded = liveResolution(606, 379, 1, false, 8192);
    expect(embedded.pixelRatio * 606).toBeCloseTo(1918.7, 0);
    expect(liveResolution(1920, 1080, 1, false, 8192)).toEqual({ pixelRatio: 1.2, samples: 4 });
    expect(liveResolution(1920, 1080, 2, false, 8192)).toEqual({ pixelRatio: 2, samples: 0 });
    expect(liveResolution(380, 240, 3, true, 4096).pixelRatio).toBe(1.5);
    expect(liveResolution(9000, 256, 1, false, 8192).pixelRatio * 9000).toBeLessThanOrEqual(8192);
  });

  it("averages four different samples at the exact centre of each 8K frame", () => {
    const { width, height, fps, seconds, warmup } = FINISH_CLIP;
    expect([width, height, fps * seconds]).toEqual([7680, 4320, 180]);
    let previous = 0;
    for (let frame = 0; frame < fps * seconds; frame++) {
      const samples = exposureSamples(frame);
      expect(new Set(samples.map(p => p.x)).size).toBe(4);
      expect(new Set(samples.map(p => p.y)).size).toBe(4);
      expect(samples.reduce((total, p) => total + p.x, 0)).toBe(0);
      expect(samples.reduce((total, p) => total + p.y, 0)).toBe(0);
      expect(samples.reduce((total, p) => total + p.time / 4, 0)).toBeCloseTo(warmup + frame / fps, 10);
      for (const { time } of samples) {
        expect(time).toBeGreaterThan(previous);
        previous = time;
      }
    }
  });

  it("includes the finish at 4.5 seconds even for longer races", () => {
    const { fps, seconds, warmup } = FINISH_CLIP;
    for (const rate of [0.23, 0.54, 1.1]) {
      const from = replayStartTime(50, seconds, rate) - warmup * rate;
      const samples = exposureSamples(4.5 * fps);
      expect(from + samples[0].time * rate).toBeLessThan(50);
      expect(from + samples[3].time * rate).toBeGreaterThan(50);
    }
  });
});
