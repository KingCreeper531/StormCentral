import { describe, expect, it } from "vitest";
import { cutWhiteEdge, whiteEdged } from "./white-edge";

const SIZE = 64;
/** A picture of the sea with white where `white` says. */
function picture(white: (x: number, y: number) => boolean, ground = [20, 60, 90]) {
  const data = new Uint8ClampedArray(4 * SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data.set(white(x, y) ? [255, 254, 255, 255] : [...ground, 255], 4 * (y * SIZE + x));
  return { data, clear: (x: number, y: number) => data[4 * (y * SIZE + x) + 3] === 0 };
}

describe("cutWhiteEdge", () => {
  it("cuts out white that reaches the border, with the blurred pixels beside it", () => {
    const { data, clear } = picture((_, y) => y < 20);
    expect(cutWhiteEdge(data, SIZE)).toBe(true);
    expect([clear(0, 0), clear(40, 19), clear(40, 21), clear(40, 22), clear(40, 63)]).toEqual([true, true, true, false, false]);
  });

  it("makes a picture that is all white see-through", () => {
    const { data } = picture(() => true);
    cutWhiteEdge(data, SIZE);
    expect(data.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true);
  });

  it("cuts out a small corner of it at sea too", () => {
    const { data, clear } = picture((x, y) => x + y < 5);
    expect(cutWhiteEdge(data, SIZE)).toBe(true);
    expect([clear(0, 0), clear(4, 0), clear(20, 20)]).toEqual([true, true, false]);
  });

  it("leaves surf inside the picture alone, and on land roofs at its border", () => {
    for (const { data } of [picture((x, y) => x > 20 && x < 44 && y > 20 && y < 44), picture((x, y) => x < 10 && y < 10, [90, 100, 80])]) {
      const before = data.slice();
      expect(cutWhiteEdge(data, SIZE)).toBe(false);
      expect(data).toEqual(before);
    }
  });
});

describe("whiteEdged", () => {
  const around = (lat: number, lon: number) => ({ west: lon - 0.05, south: lat - 0.03, east: lon + 0.05, north: lat + 0.03 });
  it("is Puerto Rico and the Virgin Islands, also on a map turned around the world, and nowhere else", () => {
    for (const [lat, lon] of [[18.47, -66.1], [18.15, -65.44], [18.34, -64.93], [17.73, -64.75], [18.47, 293.9]] as const) expect(whiteEdged(around(lat, lon)), `${lat} ${lon}`).toBe(true);
    for (const [lat, lon] of [[61.2, -149.9], [25.8, -80.1], [13.45, 144.78], [21.3, -157.9], [18.47, -69.9]] as const) expect(whiteEdged(around(lat, lon)), `${lat} ${lon}`).toBe(false);
  });
});
