import { deflateSync } from "node:zlib";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/http-error";
import { CLEAR, dbzOfLevel, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { SG_SIZE, SG_WIDE, toSingapore } from "@/lib/radar/own/singapore";
import { pictureOf } from "./picture";
import { forgetSingapore, SINGAPORE, singaporeSees } from "./singapore";

/** Half past two in the afternoon there. */
const NOW = Date.UTC(2026, 11, 30, 6, 32);
const MIN = 60_000;
const BUCKET = "https://dgs-backend-app-assets-production.s3.ap-southeast-1.amazonaws.com";

/** A made-up picture of theirs: see-through, but for these spots of 6 by 6 pixels. */
function picture(spots: [x: number, y: number, color: number][], size = 480): Uint8Array<ArrayBuffer> {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (const [x, y, c] of spots) for (let i = 0; i < 36; i++) raw.set([c >> 16, (c >> 8) & 255, c & 255, 255], (y + Math.floor(i / 6)) * (size * 4 + 1) + 1 + (x + (i % 6)) * 4);
  const part = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(raw)), part("IEND", Buffer.alloc(0))]));
}

const asked: string[] = [];
/** An ordinary one: some echo somewhere, far from what the tests look at. */
const plain = () => picture([[60, 400, 0x00ffff]]);
/** Their service: a page of 25 every five minutes from `newest` back, by day there; a moment gives one. */
const service = ({ newest = NOW - 2 * MIN, host = BUCKET, holds = 20 * MIN, near = plain(), wide = plain() } = {}) => async (url: string) => {
  asked.push(url);
  if (!url.startsWith("https://api-open")) return url.includes("240km") ? near : wide;
  const { pathname, searchParams } = new URL(url);
  const range = pathname.split("/").at(-1)!;
  const date = searchParams.get("date")!;
  const from = Number(searchParams.get("paginationToken") ?? 0);
  const last = Math.floor(newest / (5 * MIN)) * 5 * MIN;
  const start = Date.parse(`${date.slice(0, 10)}T00:00:00+08:00`);
  const all: number[] = [];
  for (let t = Math.min(last, start + 1435 * MIN); t >= start; t -= 5 * MIN) all.push(t);
  const some = date.includes("T") ? all.filter((t) => t <= Date.parse(`${date}+08:00`)).slice(0, 1) : all.slice(from, from + 25);
  if (!some.length) throw new HttpError("REAL_TIME_API_DATA_NOT_FOUND", 404);
  const there = (t: number) => `${new Date(t + 480 * MIN).toISOString().slice(0, 19)}+08:00`;
  return new TextEncoder().encode(JSON.stringify({ code: 0, data: { records: some.map((t) => ({ timestamp: there(t), image: { url: `${host}/${range}/${t}.png`, urlExpiresAt: there(Date.now() + holds) } })), paginationToken: !date.includes("T") && from + 25 < all.length ? String(from + 25) : null } }));
};
const api = () => asked.filter((u) => u.startsWith("https://api-open"));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  forgetSingapore();
  asked.length = 0;
});
afterEach(() => vi.useRealTimers());

const at = (px: Uint8Array, lat: number, lon: number) => {
  const [x, y] = toSingapore(lat, lon);
  return px[Math.floor(y!) * SG_SIZE + Math.floor(x!)]!;
};
const read = async (get: (url: string) => Promise<Uint8Array<ArrayBuffer>>, time = NOW - 2 * MIN) => {
  const px = new Uint8Array(SG_SIZE * SG_SIZE);
  const done = SINGAPORE.read(time, px, get);
  done.catch(() => {});
  await vi.advanceTimersByTimeAsync(1_000);
  return { px, radars: await done };
};

it("lists two hours at once, and the rest of a long loop behind that, within what they allow", async () => {
  const get = service();
  const times = await SINGAPORE.list(NOW, NOW - 260 * MIN, get);
  expect([times.length, new Date(Math.max(...times)).toISOString()]).toEqual([25, "2026-12-30T06:30:00.000Z"]);
  await vi.advanceTimersByTimeAsync(9_000);
  expect(api().length).toBeLessThanOrEqual(5);
  await vi.advanceTimersByTimeAsync(30_000);
  const all = await SINGAPORE.list(NOW + 45_000, NOW - 260 * MIN, get);
  expect(Math.min(...all)).toBeLessThanOrEqual(NOW - 260 * MIN + 5 * MIN);
  // What is known isn't asked for again: from now on two questions a time.
  await vi.advanceTimersByTimeAsync(6 * 60_000);
  asked.length = 0;
  await SINGAPORE.list(NOW + 7 * MIN, NOW - 250 * MIN, get);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(api()).toHaveLength(2);
});

it("asks for the day before just after midnight there", async () => {
  const night = Date.UTC(2026, 11, 29, 16, 12);
  vi.setSystemTime(night);
  const done = SINGAPORE.list(night, night - 260 * MIN, service({ newest: night - 2 * MIN }));
  await vi.advanceTimersByTimeAsync(40_000);
  const times = await done;
  expect(times.filter((t) => t > night - 65 * MIN).length).toBeGreaterThanOrEqual(12);
});

it("reads the colors as strengths, on the near picture and past it on the wide one, and never calls unseen dry", async () => {
  // Near: 1 mm/h (the ninth color) in the middle. Wide: "Moderate" far in the northwest.
  const get = service({ near: picture([[236, 236, 0x00a235]]), wide: picture([[40, 60, 0xffff3b], [237, 237, 0xff00ff]]) });
  await SINGAPORE.list(NOW, NOW - 60 * MIN, get);
  const { px, radars } = await read(get);
  const [w, n, e, s] = SG_WIDE;
  expect(dbzOfLevel(at(px, 1.36, 103.96))).toBeCloseTo(23, 0);
  expect(dbzOfLevel(at(px, n + (63 / 480) * (s - n), w + (43 / 480) * (e - w)))).toBeCloseTo(36, 0);
  // Singapore; Kuala Lumpur and Kuching, out of reach; the sea to the east and Batam's west, behind something.
  expect([at(px, 1.3, 103.8), at(px, 3.14, 101.69), at(px, 1.55, 110.34), at(px, 1.5, 105.4), at(px, 0.6, 103.6)]).toEqual([CLEAR, UNSEEN, UNSEEN, UNSEEN, UNSEEN]);
  expect(radars).toEqual([[469, 472]]);
});

it("calls nothing dry where the radar doesn't see, also where the cleaning took a speck away", async () => {
  // Specks of 6 by 6 km would stay; these are 2 by 3 at most: in the wedge to the south-southwest, past 240 km in the north, and one it sees.
  const raw = new Uint8Array(SG_SIZE * SG_SIZE);
  for (let i = 0; i < raw.length; i++) raw[i] = SINGAPORE.blind!(i) ? UNSEEN : CLEAR;
  const places = [[0.6, 103.6], [4, 103.87], [2, 104.2]] as const;
  for (const [lat, lon] of places) {
    const [x, y] = toSingapore(lat, lon);
    raw[Math.floor(y!) * SG_SIZE + Math.floor(x!)] = raw[Math.floor(y!) * SG_SIZE + Math.floor(x!) + 1] = levelOf(30);
  }
  vi.useRealTimers();
  const [rx, ry] = toSingapore(1.42, 103.867);
  await pictureOf(SINGAPORE, raw, [[Math.round(rx!), Math.round(ry!)]]);
  // (It works in the picture it's given, and packs it as it goes.)
  expect(places.map(([lat, lon]) => at(raw, lat, lon))).toEqual([UNSEEN, UNSEEN, CLEAR]);
});

it("takes a picture without a single echo for a broken one, never for a dry day", async () => {
  const blank = picture([]);
  for (const [what, get] of [["both", service({ near: blank, wide: blank })], ["the near one", service({ near: blank })], ["the wide one", service({ wide: blank })]] as const) {
    forgetSingapore();
    await SINGAPORE.list(NOW, NOW - 60 * MIN, get);
    await expect(read(get), what).rejects.toThrow("an empty picture");
  }
});

it("has the day before's while a new day there has none yet", async () => {
  // Half a minute past midnight, and ten minutes past with a silent radar.
  for (const now of [Date.UTC(2026, 11, 29, 16, 0, 30), Date.UTC(2026, 11, 29, 16, 10)]) {
    forgetSingapore();
    vi.setSystemTime(now);
    const done = SINGAPORE.list(now, now - 260 * MIN, service({ newest: Date.UTC(2026, 11, 29, 15, 57) }));
    await vi.advanceTimersByTimeAsync(40_000);
    const times = await done;
    expect([new Date(Math.max(...times)).toISOString(), times.length >= 25]).toEqual(["2026-12-29T15:55:00.000Z", true]);
  }
});

it("knows which way the radar can't see", () => {
  expect([singaporeSees(1.25, 103.83), singaporeSees(2.2, 102.25), singaporeSees(1.1, 104.03), singaporeSees(0.6, 103.6), singaporeSees(1.6, 105.4), singaporeSees(3.8, 103.33)]).toEqual([true, true, true, false, false, false]);
});

it("makes no picture of what it doesn't know: another size, another color, another place to get it from, a moment without one", async () => {
  const list = async (get: ReturnType<typeof service>) => void (await SINGAPORE.list(NOW, NOW - 60 * MIN, get));
  for (const [get, why] of [
    [service({ near: picture([], 400) }), "another picture"],
    [service({ wide: picture([[10, 10, 0x123456]]) }), "legend"],
    [service({ host: "https://example.com" }), "no picture of that time"],
  ] as const) {
    forgetSingapore();
    await list(get).catch(() => {});
    await vi.advanceTimersByTimeAsync(11_000);
    await expect(read(get)).rejects.toThrow(why);
  }
  expect(asked.some((u) => u.startsWith("https://example.com"))).toBe(false);
});

it("asks for a new address when the one it has is about to end", async () => {
  const get = service({ holds: 30_000 });
  await SINGAPORE.list(NOW, NOW - 60 * MIN, get);
  await vi.advanceTimersByTimeAsync(11_000);
  asked.length = 0;
  await read(get);
  expect(api()).toEqual(["240km", "480km"].map((r) => `https://api-open.data.gov.sg/v2/real-time/api/weather-radar-images/${r}?date=2026-12-30T14:30:00`));
});
