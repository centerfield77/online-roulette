import { sampleRaceViewer, type RaceViewer } from "../spectatorMotion";

function reaction(overrides: Partial<RaceViewer>, leadX: number, upsetTime = -100) {
  const viewer: RaceViewer = {
    gesture: "clap", x: 260, z: -17, phase: 1.9, energy: 0.45, yaw: 0.32, throwAt: 1.3, ...overrides,
  };
  const pose = new Float32Array(4), mood = new Float32Array(4);
  sampleRaceViewer(viewer, 74.2, leadX, 9, 1, upsetTime, pose, mood, 0);
  return { pose, mood };
}

it("opens the clapping hands for a ticket throw only at that bettor's release", () => {
  const resting = reaction({}, 260);
  const release = reaction({}, 260, 1.3);
  expect(resting.mood[3]).toBe(0);
  expect(release.pose[2]).toBe(0);
  expect(release.mood[3]).toBe(1);
  expect(reaction({ throwAt: 2 }, 260, 1.3).mood[3]).toBe(0);
  expect(reaction({}, 260, 2.2)).toEqual(resting);
});

it("lets some phone users look down after the field passes while others keep recording", () => {
  const phone = { gesture: "cap", energy: 0.12 } as const;
  const approaching = reaction(phone, 255).pose;
  const passed = reaction(phone, 300).pose;
  const recorder = { ...phone, energy: 0.95 };
  const filming = reaction(recorder, 300).pose;
  // Phone height varies with the viewer's framing. Following the field
  // should preserve that height, even for someone filming below eye level.
  expect(approaching[2]).toBeGreaterThan(0.4);
  expect(approaching[2]).toBeLessThan(1);
  expect(passed[2]).toBe(0);
  expect(passed[1]).toBeGreaterThan(filming[1] + 0.3);
  expect(filming[2]).toBeGreaterThan(0.4);
  expect(filming[2]).toBe(reaction(recorder, 255).pose[2]);
});
