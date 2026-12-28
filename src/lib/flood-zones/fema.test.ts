import { describe, expect, it, vi } from "vitest";
import { askFema, countUrl, coverageUrl, readZones, zonesUrl, type Pixels } from "./fema";
import { MASK_SIZE } from "./mask";
import { ZONE } from "./shown";

const TILE = { z: 13, x: 2046, y: 3381 };
type Rgba = readonly [number, number, number, number];
const CLEAR: Rgba = [0, 0, 0, 0];
const OTHER: Rgba = [0, 0, 0, 255];
const HIGH: Rgba = [255, 0, 0, 255];
const HERE: Rgba = [255, 255, 255, 255];
function picture(size: number, paint: (x: number, y: number) => Rgba): Pixels {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgba.set(paint(x, y), (y * size + x) * 4);
  return { width: size, height: size, rgba };
}
const zones = (paint: (x: number, y: number) => Rgba) => picture(MASK_SIZE, paint);
const covered = picture(128, () => HERE);
const uncovered = picture(128, () => CLEAR);

/** FEMA's answers in turn (the last one goes on), and what its list of mapped areas says. */
function fema(answers: (Pixels | Error)[], coverage: Pixels, count = 5) {
  let n = 0;
  const pixels = vi.fn(async (url: string) => {
    const a = url === coverageUrl(TILE) ? coverage : answers[Math.min(n++, answers.length - 1)]!;
    if (a instanceof Error) throw a;
    return a;
  });
  return { pixels, json: vi.fn(async () => ({ count })), wait: async () => {} };
}
const share = (z: Uint8Array, zone: number) => z.reduce((n, v) => n + +(v === zone), 0) / z.length;

describe("what FEMA is asked", () => {
  it("is one flat picture of exactly the square, with a color for every zone", () => {
    const q = new URL(zonesUrl(TILE)).searchParams;
    expect(q.get("size")).toBe("1024,1024");
    const layers = JSON.parse(q.get("dynamicLayers")!) as { definitionExpression: string; drawingInfo: { transparency: number } }[];
    expect(layers).toHaveLength(4);
    expect(layers.every((l) => l.drawingInfo.transparency === 0)).toBe(true);
    const [west, south, east, north] = q.get("bbox")!.split(",").map(Number) as [number, number, number, number];
    expect(east - west).toBeCloseTo(north - south, 3);
    expect(west).toBeLessThan((-90.07 * 20037508.34) / 180);
    expect(east).toBeGreaterThan((-90.07 * 20037508.34) / 180);
    expect(countUrl(TILE)).toContain("returnCountOnly=true");
  });
});

it("reads the colors, and gives a mixed border to the stronger one, to high risk at a tie", () => {
  const row: Rgba[] = [OTHER, HIGH, [0, 255, 0, 255], [0, 0, 255, 255], CLEAR, [128, 0, 0, 255], [64, 0, 0, 255], [128, 128, 0, 255], [64, 191, 0, 255], [0, 0, 0, 64]];
  const got = readZones(zones((x) => row[x] ?? OTHER)).subarray(0, row.length);
  expect([...got]).toEqual([ZONE.other, ZONE.high, ZONE.levee, ZONE.unknown, ZONE.none, ZONE.high, ZONE.other, ZONE.high, ZONE.levee, ZONE.none]);
});

describe("askFema", () => {
  it("takes a full picture at once", async () => {
    const f = fema([zones((x) => (x < 256 ? HIGH : OTHER))], covered);
    const mask = await askFema(TILE, f);
    expect(share(mask.zones, ZONE.high)).toBeCloseTo(0.25);
    expect(f.pixels).toHaveBeenCalledTimes(1);
  });

  it("asks again when FEMA cuts it off or answers with something else, and gives up after three more", async () => {
    const f = fema([new Error("503"), new Error("not a PNG"), zones(() => OTHER)], covered);
    expect(share((await askFema(TILE, f)).zones, ZONE.other)).toBe(1);
    const down = fema([new Error("503")], covered);
    await expect(askFema(TILE, down)).rejects.toThrow("503");
    expect(down.pixels).toHaveBeenCalledTimes(4);
  });

  it("never takes an empty picture for an answer where FEMA has a map", async () => {
    await expect(askFema(TILE, fema([zones(() => CLEAR)], covered))).rejects.toThrow("holes");
    const late = await askFema(TILE, fema([zones(() => CLEAR), zones(() => HIGH)], covered));
    expect(share(late.zones, ZONE.high)).toBe(1);
  });

  it("says there's no digital map where FEMA's own list has none, or its data is empty", async () => {
    const none = await askFema(TILE, fema([zones(() => CLEAR)], uncovered, 0));
    expect(share(none.zones, ZONE.none)).toBe(1);
    expect(none.unsure).toBeUndefined();
    const bay = await askFema(TILE, fema([zones(() => CLEAR)], covered, 0));
    expect(share(bay.zones, ZONE.none)).toBe(1);
    expect(bay.unsure).toBe(true);
  });

  it("doesn't believe two empty pictures while FEMA's own count says there is a map", async () => {
    await expect(askFema(TILE, fema([zones(() => CLEAR)], uncovered, 1))).rejects.toThrow("mapped areas");
    await expect(askFema(TILE, fema([zones((x) => (x < 200 ? CLEAR : OTHER))], uncovered, 1))).rejects.toThrow("mapped areas");
    expect(countUrl(TILE, 0)).toContain("/MapServer/0/query");
  });

  it("looks twice at a hole: a zone FEMA's server left out comes back, a real one stays", async () => {
    const hole = zones((x) => (x < 200 ? CLEAR : OTHER));
    const healed = await askFema(TILE, fema([hole, zones((x) => (x < 200 ? HIGH : OTHER))], covered));
    expect(share(healed.zones, ZONE.none)).toBe(0);
    const real = fema([hole], covered);
    const mask = await askFema(TILE, real);
    expect(share(mask.zones, ZONE.none)).toBeCloseTo(200 / 1024);
    expect(mask.unsure).toBe(true);
    // Two pictures and the list once.
    expect(real.pixels).toHaveBeenCalledTimes(3);
  });

  it("doesn't mind slivers between two maps, or the coarser edge of the list", async () => {
    const f = fema([zones((x, y) => (x === 300 && y < 900 ? CLEAR : OTHER))], covered);
    expect((await askFema(TILE, f)).unsure).toBeUndefined();
    expect(f.pixels).toHaveBeenCalledTimes(1);
    const coast = fema([zones((x) => (x < 507 ? CLEAR : OTHER))], picture(128, (x) => (x < 63 ? CLEAR : HERE)));
    expect((await askFema(TILE, coast)).unsure).toBeUndefined();
  });

  it("fails when the list can't be had: a hole nobody checked isn't an answer", async () => {
    const f = fema([zones(() => CLEAR)], covered);
    f.pixels.mockImplementation(async (url) => {
      if (url === coverageUrl(TILE)) throw new Error("no list");
      return zones(() => CLEAR);
    });
    await expect(askFema(TILE, f)).rejects.toThrow("no list");
  });

  it("asks for nothing abroad, and starts no new try when time is up", async () => {
    const f = fema([zones(() => HIGH)], covered);
    expect(share((await askFema({ z: 13, x: 4096, y: 2700 }, f)).zones, ZONE.none)).toBe(1);
    expect(f.pixels).not.toHaveBeenCalled();
    const slow = fema([new Error("cut off")], covered);
    await expect(askFema(TILE, { ...slow, until: Date.now() - 1 })).rejects.toThrow("cut off");
    expect(slow.pixels).toHaveBeenCalledTimes(1);
  });
});
