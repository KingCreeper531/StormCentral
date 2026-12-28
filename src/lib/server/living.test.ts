import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deflateSync } from "node:zlib";
import { greenness, highRivers, snowDepths } from "./living";

const NOW = Date.UTC(2026, 11, 28, 9, 30);

describe("the snow map's colors", () => {
  const palette = Uint8Array.from([0, 0, 0, 0xab, 0xc1, 0xbf, 0x8b, 0x45, 0x45, 1, 2, 3]);
  const of = (data: number[]) => snowDepths({ width: data.length, height: 1, channels: 1, data: Uint8Array.from(data), palette, alpha: Uint8Array.from([0]) });
  it("are depths", async () => expect([...(await of([0, 1, 2]))]).toEqual([0, 70, 255]));
  it("are refused once they're others", () => expect(of([0, 3, 3])).rejects.toThrow(/colors/));
});

describe("greenness", () => {
  const map = (rgba: number[], hidden: (x: number) => boolean) => {
    const data = new Uint8Array(1024 * 640 * 4);
    for (let i = 0; i < 1024 * 640; i++) if (!hidden(i % 1024)) data.set(rgba, i * 4);
    return greenness({ width: 1024, height: 640, channels: 4, data });
  };
  it("is low on brown and high on deep green", () => {
    expect(map([192, 176, 151, 255], () => false)[5000]! / 255).toBeCloseTo(0.158, 1);
    expect(map([0, 100, 0, 255], () => false)[5000]! / 255).toBeCloseTo(0.825, 1);
  });
  it("closes small gaps from what lies around, and leaves the sea alone", () => {
    const row = map([0, 100, 0, 255], (x) => (x > 400 && x < 440) || x > 800).slice(80 * 256, 81 * 256);
    expect(row[105]).toBe(row[50]);
    expect(row[250]).toBe(0);
  });
});

describe("high rivers", () => {
  const gauge = (gaugelid: string, status: string, obstime: string) => ({ gaugelid, status, obstime });
  const reaches = { AYSG1: [[1, 2, 3, 4]], OLD: [[5, 6, 7, 8]] };
  it("have the stretch of each gauge that said so within hours, and the oldest reading that is drawn", () => {
    const got = highRivers([gauge("AYSG1", "major", "2026-12-28 07:00:00"), gauge("OLD", "major", "2026-12-26 08:30:00"), gauge("NOLINE", "minor", "2026-12-28 09:00:00")], reaches, NOW);
    expect(got.high).toEqual({ major: [[1, 2, 3, 4]] });
    expect(got).toMatchObject({ time: Date.UTC(2026, 11, 28, 9), oldest: Date.UTC(2026, 11, 28, 7) });
  });
  it("are never said to be none when the gauges have stopped telling", () => {
    for (const hours of [3.1, 6, 24, 48]) {
      const then = new Date(NOW - hours * 3_600_000).toISOString().slice(0, 19).replace("T", " ");
      expect(() => highRivers([gauge("AYSG1", "major", then)], reaches, NOW), `${hours} h`).toThrow(/stopped/);
    }
    expect(() => highRivers([], reaches, NOW)).toThrow(/believable/);
  });
});

/* ---------- With made-up sources ---------- */

function png(width: number, height: number, channels: 1 | 4, fill: (i: number) => number[]): Uint8Array {
  const raw = Buffer.alloc((width * channels + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(fill(y * width + x), y * (width * channels + 1) + 1 + x * channels);
  const part = (kind: string, body: Uint8Array) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length);
    head.write(kind, 4, "latin1");
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const size = Buffer.alloc(13);
  size.writeUInt32BE(width);
  size.writeUInt32BE(height, 4);
  size[8] = 8;
  size[9] = channels === 4 ? 6 : 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", size), part("IDAT", deflateSync(raw)), part("IEND", Buffer.alloc(0))]);
}
/** Once for all: the hour may turn while a test runs. */
const HOUR_NOW = Math.floor(Date.now() / 3_600_000) * 3_600_000;
const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
type Source = "snow" | "wet" | "green" | "rivers";
let SNOW: Uint8Array, WET: Uint8Array, GREEN: Uint8Array;

/** NOAA and NASA, all well but for what `broken` says. Counts the pictures and questions of each. */
function world(broken: Partial<Record<Source, () => Promise<Response>>> = {}) {
  const asked: Record<string, number> = {};
  const count = (k: string) => void (asked[k] = (asked[k] ?? 0) + 1);
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const source: Source = /NOHRSC/.test(url) ? "snow" : /mrms_qpe/.test(url) ? "wet" : /gibs/.test(url) ? "green" : "rivers";
    count(source);
    if (broken[source]) return broken[source]();
    const picture = (b: Uint8Array) => (count(`${source} picture`), new Response(b as BodyInit));
    if (source === "rivers") return json({ features: [{ attributes: { gaugelid: "AYSG1", status: "major", obstime: new Date(Date.now() - 3_600_000).toISOString().slice(0, 19).replace("T", " ") } }] });
    if (source === "green") return picture(GREEN);
    if (/query/.test(url)) return json({ features: [{ attributes: { idp_validtime: HOUR_NOW - 9 * 3_600_000, category: 1, idp_validendtime: HOUR_NOW } }] });
    return picture(source === "snow" ? SNOW : WET);
  }));
  return asked;
}
const never = () => new Promise<Response>(() => {});

describe("the living map's server", () => {
  beforeAll(() => {
    SNOW = png(4096, 2560, 4, (i) => (i % 5 ? [0xab, 0xc1, 0xbf, 255] : [0, 0, 0, 0]));
    WET = png(1024, 640, 1, (i) => [i % 7 ? 253 : 95]);
    GREEN = png(1024, 640, 4, () => [0, 100, 0, 255]);
  }, 60_000);
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("asks each source once, however many come, and makes each picture once", async () => {
    const asked = world();
    const { livingNow, livingPicture } = await import("./living");
    const [now] = await Promise.all(Array.from({ length: 50 }, () => livingNow()));
    expect(now).toMatchObject({ snow: HOUR_NOW - 9 * 3_600_000, wet: HOUR_NOW });
    expect(now!.rivers).not.toBeNull();
    expect(asked["snow picture"]).toBe(1);
    const made = await Promise.all(Array.from({ length: 100 }, () => livingPicture("snow", now!.snow!, 2048, null)));
    expect(new Set(made).size).toBe(1);
    expect(made[0]![0]).toBe(137);
    // A name that can't be the current one isn't worth a question.
    await livingPicture("snow", now!.snow! - 3_600_000, 1024, null);
    expect(asked["snow picture"]).toBe(1);
  }, 60_000);

  it("leaves out what fails, and doesn't ask it again at once", async () => {
    const no = async () => new Response("no", { status: 500 });
    const asked = world({ snow: no, wet: no, green: no, rivers: no });
    const { livingNow, livingPicture } = await import("./living");
    for (let i = 0; i < 10; i++) {
      expect(await livingNow()).toEqual({ snow: null, wet: null, green: null, rivers: null });
      expect(await livingPicture("snow", HOUR_NOW - i * 3_600_000, 1024, null)).toBeNull();
    }
    for (const k of ["snow", "wet", "green", "rivers"]) expect(asked[k], k).toBeLessThanOrEqual(3);
  }, 60_000);

  it("asks once more for a picture when the server only stumbled", async () => {
    let asked = 0;
    const question = JSON.stringify({ features: [{ attributes: { idp_validendtime: HOUR_NOW } }] });
    world({ wet: async () => new Response("") });
    const others = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string) => (!/mrms_qpe/.test(String(input)) ? others(input) : /query/.test(String(input)) ? new Response(question, { headers: { "Content-Type": "application/json" } }) : asked++ ? new Response(WET as BodyInit) : new Response("no", { status: 500 })));
    const { livingNow } = await import("./living");
    expect((await livingNow()).wet).toBe(HOUR_NOW);
    expect(asked).toBe(2);
  }, 30_000);

  it("doesn't let one that hangs hold up the others", async () => {
    world({ green: never });
    const { livingNow } = await import("./living");
    const begun = performance.now();
    const now = await livingNow();
    expect(performance.now() - begun).toBeLessThan(9_000);
    expect(now.green).toBeNull();
    expect(now.wet).toBe(HOUR_NOW);
    expect(now.rivers).not.toBeNull();
  }, 30_000);
});
