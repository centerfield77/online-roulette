import { assignRaceLooks, gestures, sampleRaceViewer, type Gesture } from "../spectatorMotion";

it("avoids repeating faces and jackets across rows even when the random choices coincide", () => {
  const people = Array.from({length: 12}, (_,i) => ({
    x: 0.7 * (i % 4), z: Math.floor(i / 4) * 1.4, gesture: "camera" as const,
    energy: 0.3, phase: 0, yaw: 0, throwAt: 1000,
  }));
  const looks = [...assignRaceLooks(people, 28, () => 0).values()];
  expect(new Set(looks.map(v => v.face)).size).toBe(12);
  expect(new Set(looks.map(v => v.coat)).size).toBe(12);
});

it("reuses the most distant face after exhausting a limited portrait set", () => {
  const people = Array.from({length: 8}, (_,i) => ({
    x: 0.7 * i, z: 0, gesture: "coat" as const, energy: 0.3, phase: 0, yaw: 0, throwAt: 1000,
  }));
  const faces = [...assignRaceLooks(people, 28, () => 0).values()].map(v => v.face);
  expect(new Set(faces.slice(0,5)).size).toBe(5);
  expect(faces.slice(5)).toEqual(faces.slice(0,3));
});

function sample(gesture: Gesture, time: number, x: number, finish = -100, phase = 0) {
  const pose = new Float32Array(4), expression = new Float32Array(4);
  sampleRaceViewer(
    { gesture, phase, x: 260, z: -17, energy: 0.5, yaw: 0.13, throwAt: 1.3 },
    time, x, 9, 1, finish, pose, expression, 0,
  );
  return { pose, expression };
}

it("raises a camera before a phone and pans past the winning line", () => {
  expect(sample("camera", 6, 178).pose[2]).toBeGreaterThan(sample("cap", 6, 178).pose[2]);
  expect(sample("camera", 6, 237).pose[0]).toBeLessThan(-0.5);
  expect(sample("camera", 7, 293).pose[0]).toBeGreaterThan(0.5);
});

it("lets a reader look up and lower the paper as the field approaches", () => {
  const early = sample("paper", 5, 65).pose, close = sample("paper", 16, 260).pose;
  expect(early[1]).toBeGreaterThan(close[1] + 0.3);
  expect(close[2]).toBeGreaterThan(early[2] + 0.8);
});

it("keeps an upset ticket gesture synchronized and alters expressions independently", () => {
  expect(sample("cheer", 6, 425, 1.3).pose[2]).toBe(1);
  expect(sample("cheer", 6, 425, 2.2).pose[2]).toBe(0);
  const still = sample("cheer", 0.094, 260);
  expect(still.expression[0]).toBe(1);
  expect(sample("cheer", 0.094, 260, -100, 2).expression[0]).toBe(0);
  expect(still.expression[1]).toBeGreaterThan(sample("camera", 0.094, 260).expression[1]);
});

it.each(gestures)("keeps %s gestures bounded and repeatable across a replay seek", gesture => {
  const first = sample(gesture, 2, 251);
  let low = 1, high = 0;
  for (let i = 0; i <= 180; i++) {
    const { pose, expression } = sample(gesture, i/60, 234 + i * 0.29);
    low = Math.min(low, pose[2]);
    high = Math.max(high, pose[2]);
    if (![...pose, ...expression].every(Number.isFinite)) throw new Error("Invalid pose");
  }
  expect(low).toBeGreaterThanOrEqual(0);
  expect(high).toBeLessThanOrEqual(1);
  if (gesture === "clap") expect(high - low).toBeGreaterThan(0.95);
  expect(sample(gesture, 2, 251)).toEqual(first);
});
