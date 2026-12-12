import { GroundContact } from "../groundContact";
import { TurfContact } from "../turfContact";

it("projects the same yawed contact onto the grass and keeps it fixed as the patch follows the race", () => {
  const contacts = new GroundContact(), patch = new TurfContact();
  const { data, width } = patch.texture.image;
  const at = (x: number, z: number) => {
    const uv = patch.transform;
    return data[Math.floor((uv.y + z * uv.z) * width) * width + Math.floor((uv.x + x * uv.z) * width)];
  };
  contacts.begin();
  contacts.ellipse(174, 1, -8, 0, 1, 3.62, 1.85, 0.48, 0.02);
  contacts.ellipse(174.2, 1, -7.75, 0, 1, 0.57, 0.48, 0.94, 0.02);
  contacts.end();
  patch.update(contacts, 170, -10);
  const hoof = at(174.2, -7.75);
  const body = at(174, -8);
  expect(hoof).toBeGreaterThan(210);
  expect(body).toBeGreaterThan(95);
  expect(body).toBeLessThan(145);
  expect(at(174, -7)).toBeGreaterThan(at(175, -8));
  patch.update(contacts, 179.17, -4.64);
  expect(at(174.2, -7.75)).toBe(hoof);
  expect(at(174, -8)).toBe(body);
  contacts.begin();
  contacts.end();
  patch.update(contacts, 179.17, -4.64);
  expect(data.some(Boolean)).toBe(false);
  contacts.dispose();
  patch.texture.dispose();
});

it("keeps outlying horses from casting an infinitely clamped streak at the patch edge", () => {
  const contacts = new GroundContact(), patch = new TurfContact();
  contacts.begin();
  contacts.ellipse(21.5, 0, 0, 1, 0, 3.62, 1.85, 0.48);
  contacts.end();
  patch.update(contacts, 0, 0);
  const { data, width } = patch.texture.image;
  expect(data.some(Boolean)).toBe(true);
  expect(data.some((value, i) => i % width === width - 1 && value !== 0)).toBe(false);
  contacts.dispose();
  patch.texture.dispose();
});
