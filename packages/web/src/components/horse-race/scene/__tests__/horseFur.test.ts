import { acquireHorseFur } from "../horseFur";

it("shares the same coat tile across a field and disposes it after the last horse leaves", () => {
  const first = acquireHorseFur(), second = acquireHorseFur();
  const disposed = jest.fn();
  first.texture.addEventListener("dispose", disposed);
  expect(second.texture).toBe(first.texture);
  first.dispose();
  expect(disposed).not.toHaveBeenCalled();
  second.dispose();
  expect(disposed).toHaveBeenCalledTimes(1);

  const replay = acquireHorseFur();
  expect(replay.texture).not.toBe(first.texture);
  const previous = first.texture.image.data, current = replay.texture.image.data;
  expect(current.length).toBe(previous.length);
  expect(current.every((value, i) => value === previous[i])).toBe(true);
  expect(replay.texture.generateMipmaps).toBe(true);
  replay.dispose();
});
