import { expect, it } from "vitest";
import { standBack, type Room, type Spot } from "./stand-back";

const FOV = 0.6435011087932844;
/** Where a spot lands on the map's picture, worked out the other way round: from the eye's place in space. */
function lands([right, away, up]: Spot, room: Room, pitch: number, at: { perM: number; away: number }) {
  const p = (pitch * Math.PI) / 180;
  const far = room.height / 2 / Math.tan(FOV / 2) / at.perM;
  const eye = { away: at.away - far * Math.sin(p), up: far * Math.cos(p) };
  const [dy, dz] = [away - eye.away, up - eye.up];
  const [deep, high] = [dy * Math.sin(p) - dz * Math.cos(p), dy * Math.cos(p) + dz * Math.sin(p)];
  const px = room.height / 2 / Math.tan(FOV / 2) / deep;
  const { top, right: r, bottom, left } = room.padding;
  return { x: (left + room.width - r) / 2 + right * px, y: (top + room.height - bottom) / 2 - high * px, deep };
}

const storm = (reach: number, top: number): Spot[] => [[reach, 0, 0], [reach, 0, top], [-reach, 0, top], [-reach, 0, 0], [0, reach, top], [0, -reach, 0]];
const PHONE: Room = { width: 412, height: 638, padding: { top: 80, right: 12, bottom: 32, left: 70 } };
const COMPUTER: Room = { width: 844, height: 755, padding: { top: 175, right: 130, bottom: 76, left: 86 } };

it.each([
  ["a tall storm on a phone", PHONE, storm(15_000, 18_000)],
  ["one on a computer, and the place 42 km before it", COMPUTER, [...storm(20_000, 18_000), [0, -42_000, 0] as Spot]],
  ["a low wide one", COMPUTER, storm(30_000, 6_000)],
])("has all of %s in the free part of the picture, as large as it goes", (_, room, spots) => {
  const at = standBack(spots, room, 76);
  const seen = spots.map((s) => lands(s, room, 76, at));
  for (const { x, y, deep } of seen) {
    expect(deep).toBeGreaterThan(0);
    expect(x).toBeGreaterThanOrEqual(room.padding.left - 0.01);
    expect(x).toBeLessThanOrEqual(room.width - room.padding.right + 0.01);
    expect(y).toBeGreaterThanOrEqual(room.padding.top - 0.01);
    expect(y).toBeLessThanOrEqual(room.height - room.padding.bottom + 0.01);
  }
  // It takes most of the free width or height.
  const [xs, ys] = [seen.map((p) => p.x), seen.map((p) => p.y)];
  const wide = (Math.max(...xs) - Math.min(...xs)) / (room.width - room.padding.left - room.padding.right);
  const tall = (Math.max(...ys) - Math.min(...ys)) / (room.height - room.padding.top - room.padding.bottom);
  expect(Math.max(wide, tall)).toBeGreaterThan(0.85);
  // And the map's middle stays by the storm.
  expect(Math.abs(at.away)).toBeLessThanOrEqual(45_000);
});
