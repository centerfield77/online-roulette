import { Commentator } from "../commentary";

it("waits until the leaders are actually alongside before calling a duel", () => {
  let now = 0;
  const calls = new Commentator(["アオバ", "コガネ"], () => now);
  calls.start();
  const straight = {
    order: [0, 1], leaderFraction: 0.85, remainingMeters: 180, elapsedSeconds: 60,
    speedKph: 63, runnerMeters: [1020, 1017.6], runnerLanes: [2, 4], fullLapsRemaining: 0,
  };
  now = 2000;
  expect(calls.feed({ ...straight, gapTop2: 2.4 })?.key).toBe("race.commentary.stretch");
  now += 1700;
  expect(calls.feed({ ...straight, gapTop2: 0.38, runnerMeters: [1050, 1049.62] })).toEqual({
    key: "race.commentary.close", params: { first: "アオバ", second: "コガネ" },
  });
});
