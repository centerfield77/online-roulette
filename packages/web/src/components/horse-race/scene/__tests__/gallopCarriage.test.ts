import { GallopCarriage, gallopPitch } from "../horseGait";
import { headShape, NECK_LENGTH, NECK_ROOT, noseProjection } from "../horseAnatomy";

it("extends through the stride without dipping the face as far as the neck", () => {
  for (const seed of [0, 47, 3303216448, 4115619848]) {
    const carriage = new GallopCarriage(seed);
    const neck: number[] = [], face: number[] = [];
    for (let i = 0; i < 48; i++) {
      const phase = 2 * Math.PI * i / 48;
      carriage.pose(phase, 1, 0.2, 0);
      const cruise = carriage.neck;
      carriage.pose(phase, 1, 1, 0);
      expect(carriage.neck).toBeLessThan(cruise);
      neck.push(carriage.neck + gallopPitch(phase, 1));
      face.push(neck[i] + carriage.head);
    }
    expect(Math.max(...face) - Math.min(...face)).toBeLessThan(0.12);
    expect(Math.max(...neck) - Math.min(...neck)).toBeGreaterThan(0.26);
    carriage.pose(0, 1, 1, 0);
    expect(carriage.neck + gallopPitch(0, 1)).toBeCloseTo(neck[0], 8);
  }
});

it("reaches forward at cruising speed and lifts the poll again in the run-out", () => {
  for (const seed of [12, 4115619848, 4077630024]) {
    const carriage = new GallopCarriage(seed);
    const pollHeight = (phase: number, runOut: number) => {
      carriage.pose(phase, 1, 0.2, runOut);
      return NECK_LENGTH * Math.sin(carriage.neck + gallopPitch(phase, 1));
    };
    const reach = Math.PI + 0.91;
    expect(pollHeight(reach, 0)).toBeLessThan(0.43);
    expect(pollHeight(reach, 1) - pollHeight(reach, 0)).toBeGreaterThan(0.12);
    expect(pollHeight(0.91, 0) - pollHeight(reach, 0)).toBeGreaterThan(0.23);
  }
});

it("uses the foremost point of the actual lip, even when the head pitches", () => {
  const mesh = headShape(), p = mesh.getAttribute("position");
  const horse = new GallopCarriage(3303216448);
  for (let i = 0; i < 60; i++) {
    const phase = i * Math.PI / 30, pitch = gallopPitch(phase, 1);
    horse.pose(phase, 1, 1, 0);
    const neck = pitch + horse.neck, face = neck + horse.head;
    const poll = NECK_ROOT[0] * Math.cos(pitch) - NECK_ROOT[1] * Math.sin(pitch) + NECK_LENGTH * Math.cos(neck);
    let foremost = -Infinity;
    for (let j = 0; j < p.count; j++) {
      foremost = Math.max(foremost, poll + p.getX(j) * Math.cos(face) - p.getY(j) * Math.sin(face));
    }
    expect(noseProjection(pitch, horse.neck, horse.head)).toBeCloseTo(foremost, 6);
  }
  mesh.dispose();
});
