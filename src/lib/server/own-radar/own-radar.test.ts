import { readFileSync } from "node:fs";
import path from "node:path";
import { loadavg } from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as tileRoute } from "@/app/api/radar/own/[src]/[time]/[z]/[x]/[y]/route";
import { GET as timesRoute } from "@/app/api/radar/intl/route";
import { cleaning } from "@/lib/radar/own/clean";
import { EU_WIDTH, toPicture } from "@/lib/radar/own/europe";
import { CLEAR, FAR_CLEAR, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { liftStripes } from "@/lib/radar/own/stripes";
import { NOAA_DBZ } from "@/lib/radar/noaa-dbz";
import { dbzOf } from "@/lib/radar/recolor";
import { decodePng } from "../png";
import { EUROPE, mainFirst, readCirrus, timesIn } from "./europe";
import { pictureOf, tileOf } from "./picture";
import { cannotMake, canHave, forgetOwnRadar, isOn, ownPicture, ownTimes } from "./service";

vi.mock("node:os", async (real) => ({ ...(await real<typeof import("node:os")>()), loadavg: vi.fn(() => [0, 0, 0]) }));

/** Made up: one block of the 30, over France, in the shape of OPERA's files. Nobody looks in its west; there's a storm over Paris, and what has to go. */
const file = new Uint8Array(readFileSync(path.join(import.meta.dirname, "../__fixtures__/europe-made-up.h5")));
const clean = (px: Uint8Array, w: number, radars: [number, number][]) => {
  const steps = cleaning(px, w, radars);
  while (!steps.next().done);
};
const at = (row: number, col: number) => row * EU_WIDTH + col;

it("knows where the picture's corners and towns are (PROJ's numbers)", () => {
  const near = (lat: number, lon: number, x: number, y: number) => {
    const p = toPicture(lat, lon);
    expect(p[0]).toBeCloseTo(x, 3);
    expect(p[1]).toBeCloseTo(y, 3);
  };
  near(67.0228327624372, -39.5357864125034, 0, 0);
  near(31.987650276733, 29.421038635578, 3800, 4400);
  near(48.85, 2.35, 1389.0045, 2753.9182);
  near(60.17, 24.94, 2772.9217, 1434.8433);
});

const europe = async () => {
  const { px, radars } = await readCirrus(file);
  return pictureOf(EUROPE, px, radars);
};

describe("a picture", () => {
  it("is read as it is: no radar, no echo, and the echoes", async () => {
    const { px } = await readCirrus(file);
    expect([px[at(2740, 1380)], px[at(2700, 1300)], px[at(2700, 1000)], px[at(100, 100)]]).toEqual([levelOf(40), CLEAR, UNSEEN, UNSEEN]);
  });

  it("isn't taken from anything else", async () => {
    await expect(readCirrus(new Uint8Array(5000))).rejects.toThrow("not such a file");
    await expect(readCirrus(file.slice(0, file.length - 4000))).rejects.toThrow();
  });

  it("loses specks, faint echoes and rays, keeps the storm, and calls a speck far from every radar unseen", async () => {
    const { px } = await readCirrus(file);
    clean(px, EU_WIDTH, [[1330, 2700], [1560, 2400], [1520, 2900]]);
    expect(px[at(2740, 1380)]).toBe(levelOf(40));
    expect([px[at(2380, 1580)], px[at(2580, 1190)], px[at(2600, 1200)], px[at(2910, 1511)]]).toEqual([CLEAR, CLEAR, CLEAR, CLEAR]);
    expect([px[at(2881, 1101)], px[at(2900, 1130)], px[at(2700, 1500)], px[at(2285, 1250)]]).toEqual([UNSEEN, FAR_CLEAR, CLEAR, FAR_CLEAR]);
  });

  it("keeps a rain band that is long and narrow but not a ruler's line", () => {
    const w = 200;
    const px = new Uint8Array(w * w).fill(CLEAR);
    for (let i = 0; i < 100; i++) for (let k = 0; k < 4; k++) px[(60 + Math.round(12 * Math.sin(i / 12)) + k) * w + 50 + i] = levelOf(30);
    const before = px.slice();
    clean(px, w, [[100, 100]]);
    expect(px).toEqual(before);
  });

  it("is drawn in NOAA's color for 40 dBZ, with stripes where nobody looks and nothing where it's dry", async () => {
    const picture = await europe();
    // Paris, zoom 7. PROJ puts the storm's south corners at pixels (412.3, 86.9) and (510.5, 76.5), its northwest one at (402, -12).
    const png = decodePng((await tileOf(picture, 7, 64, 44))!);
    const pixel = (x: number, y: number) => [...png.rgba.slice((y * 512 + x) * 4, (y * 512 + x) * 4 + 4)];
    const color = parseInt(NOAA_DBZ.find((s) => s.value === 40)!.color.slice(1), 16);
    expect(pixel(450, 40)).toEqual([color >> 16, (color >> 8) & 255, color & 255, 255]);
    expect([pixel(414, 85)[3], pixel(414, 89)[3], pixel(508, 75)[3], pixel(508, 79)[3], pixel(400, 0)[3], pixel(405, 0)[3]]).toEqual([255, 0, 255, 0, 0, 255]);
    // Nothing of the picture: the other side of the world. All dry: the east of the block.
    expect(await tileOf(picture, 3, 1, 3)).toBeNull();
    // Egypt is past the picture's end: striped, not dry.
    const egypt = decodePng((await tileOf(picture, 6, 37, 26))!);
    expect(egypt.rgba.filter((v, i) => i % 4 === 3 && v === 0).length).toBe(0);
    const west = decodePng((await tileOf(picture, 7, 62, 44))!);
    const rgba = new Uint8ClampedArray(west.rgba);
    expect(new Set(rgba.filter((_, i) => i % 4 === 3))).toEqual(new Set([0x28, 0xb0]));
    // The words and the safe colors don't take the stripes for echoes.
    expect(liftStripes(rgba).every((v) => v === 1)).toBe(true);
    expect(dbzOf(rgba).every(Number.isNaN)).toBe(true);
  });
});

describe("Europe's radar on the server", () => {
  const now = Date.UTC(2026, 11, 28, 0, 32);
  const name = (stamp: string) => `<Key>2026/12/2${stamp[7]}/OPERA/COMP/OPERA@${stamp}@0@DBZH.h5</Key>`;
  const xml = (keys: string) => `<?xml version="1.0"?><ListBucketResult>${keys}</ListBucketResult>`;
  const lists: Record<string, string> = {
    "2026/12/27": xml(name("20261227T2340") + name("20261227T2345") + name("20261227T2350") + "<Key>2026/12/27/OPERA/COMP/OPERA@20261227T2345@0@RATE.h5</Key>"),
    "2026/12/28": xml(name("20261228T0000") + name("20261228T0010") + name("20261228T0020") + name("20261228T0025")),
  };
  let asked: string[] = [];
  let mainDown = false;
  let stale = false;
  let endless: (() => Response) | null = null;
  let gate: Promise<void> | null = null;

  beforeEach(() => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    [asked, mainDown, gate, stale, endless] = [[], false, null, false, null];
    vi.stubEnv("ABROAD_RADAR", "opera,brazil");
    vi.mocked(loadavg).mockReturnValue([0, 0, 0]);
    forgetOwnRadar();
    mainFirst();
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      asked.push(url);
      expect(init.headers).toEqual({ "User-Agent": "StormCentral radar" });
      if (mainDown && url.includes("eumetsat")) return new Response(null, { status: 503 });
      const day = /prefix=([^&]+)/.exec(url)?.[1];
      if (day && stale && url.includes("eumetsat")) return new Response(xml(name("20261227T2340")));
      if (day) return new Response(lists[decodeURIComponent(day).slice(0, 10)]);
      await gate;
      if (endless) return endless();
      return url.includes("T0000") ? new Response(null, { status: 404 }) : new Response(file);
    });
  });
  afterEach(() => {
    forgetOwnRadar();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // First, while no picture before it is being rested from.
  it("makes no picture while the server has other things to do", async () => {
    vi.mocked(loadavg).mockReturnValue([99, 99, 99]);
    vi.useFakeTimers({ now });
    const got = ownPicture("opera", Date.UTC(2026, 11, 28, 0, 20)).catch((err: Error) => err.message);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await got).toContain("busy");
    expect(asked).toEqual([]);
  });

  it("asks the twin when the store stands still, and takes the newer of the two", async () => {
    stale = true;
    expect(new Date((await ownTimes("opera", 60)).at(-1)!).toISOString()).toBe("2026-12-28T00:25:00.000Z");
    expect(asked.filter((u) => u.includes("list-type")).map((u) => new URL(u).host)).toEqual(["s3.r1.cloud.eumetsat.int", "s3.r1.cloud.eumetsat.int", "object-store.os-api.cci1.ecmwf.int", "object-store.os-api.cci1.ecmwf.int"]);
  });

  it("lists every other picture and the newest, across midnight", async () => {
    const res = await timesRoute(new Request("http://app.test/api/radar/intl?src=opera&minutes=60"));
    expect(await res.json()).toEqual({ src: "opera", times: ["2026-12-27T23:40:00Z", "2026-12-27T23:50:00Z", "2026-12-28T00:00:00Z", "2026-12-28T00:10:00Z", "2026-12-28T00:20:00Z", "2026-12-28T00:25:00Z"] });
    expect(asked.filter((u) => u.includes("list-type"))).toHaveLength(2);
    await ownTimes("opera", 60);
    expect(asked.filter((u) => u.includes("list-type"))).toHaveLength(2);
    expect(() => timesIn("<html>Sorry</html>")).toThrow();
  });

  it("fetches a picture once for everybody, from the twin when the store is down", async () => {
    mainDown = true;
    const time = Date.UTC(2026, 11, 28, 0, 20);
    const all = await Promise.all([ownPicture("opera", time), ownPicture("opera", time), ownPicture("opera", time)]);
    expect(new Set(all).size).toBe(1);
    expect(asked.map((u) => new URL(u).host)).toEqual(["s3.r1.cloud.eumetsat.int", "object-store.os-api.cci1.ecmwf.int"]);
    expect(asked[1]).toMatch(/\/openradar-24h-backup\/2026\/12\/28\/OPERA\/COMP\/OPERA%4020261228T0020%400%40DBZH\.h5$/);
  });

  const tile = (time: string, z = "7", x = "64", y = "44.png", src = "opera") => tileRoute(new Request("http://app.test/"), { params: Promise.resolve({ src, time, z, x, y }) });
  it("hands out tiles that may be kept, and nothing it wasn't made for", async () => {
    const ok = await tile("20261228T0020");
    expect([ok.status, ok.headers.get("content-type"), ok.headers.get("access-control-allow-origin")]).toEqual([200, "image/png", "*"]);
    expect(ok.headers.get("cache-control")).toContain("immutable");
    asked = [];
    for (const bad of [tile("20261228T0021"), tile("20261229T0000"), tile("20261227T1000"), tile("20261228T0020", "8"), tile("20261228T0020", "7", "128"), tile("20261228T0020", "7", "64", "44"), tile("x"), tile("20261228T0020", "7", "64", "44.png", "france")]) expect((await bad).status).toBe(404);
    expect(asked).toEqual([]);
    expect([now + 60_000, Date.UTC(2026, 11, 28, 0, 30), Date.UTC(2026, 11, 27, 23, 45), Date.UTC(2026, 11, 27, 23, 40)].map((t) => canHave("opera", t))).toEqual([false, true, false, true]);
  });

  it("never keeps a failure, and doesn't try it again at once", async () => {
    const res = await tile("20261228T0000");
    expect([res.status, res.headers.get("cache-control")]).toEqual([503, "no-store"]);
    const n = asked.length;
    expect((await tile("20261228T0000")).status).toBe(503);
    expect(asked).toHaveLength(n);
  });

  it("is on only where the server's environment names it, and a misspelled name is told once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const on = (value: string | undefined) => {
      vi.stubEnv("ABROAD_RADAR", value);
      return (["opera", "brazil"] as const).filter((src) => isOn(src));
    };
    expect([on(undefined), on("off"), on(""), on("brazil"), on("opera, brazil"), on("off,opera")]).toEqual([[], [], [], ["brazil"], ["opera", "brazil"], []]);
    expect(warn).not.toHaveBeenCalled();
    expect([on("oprea,brazil"), on("oprea,brazil")]).toEqual([["brazil"], ["brazil"]]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain("oprea");
  });

  it("says why it can make none after three failures, and forgets that when nobody looks any more", async () => {
    vi.useFakeTimers({ now });
    vi.stubEnv("ABROAD_RADAR", "opera");
    const was = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => (url.includes(".h5") ? Promise.resolve(new Response(null, { status: 500 })) : was(url, init)));
    await ownTimes("opera", 60);
    const tried = ["0020", "0010"].map((t) => ownPicture("opera", Date.parse(`2026-12-28T${t.slice(0, 2)}:${t.slice(2)}Z`)).catch(() => {}));
    await vi.advanceTimersByTimeAsync(5_000);
    await Promise.all(tried);
    expect(cannotMake()).toContain("500");
    await vi.advanceTimersByTimeAsync(16 * 60_000);
    expect(cannotMake()).toBeNull();
  });

  it("asks nobody for what is off", async () => {
    vi.stubEnv("ABROAD_RADAR", "off");
    expect((await tile("20261228T0020")).status).toBe(404);
    expect((await timesRoute(new Request("http://app.test/api/radar/intl?src=opera"))).status).toBe(502);
    expect(asked).toEqual([]);
    vi.stubEnv("ABROAD_RADAR", "opera");
    expect((await tile("20261228T0020")).status).toBe(200);
  });

  it("stops a file that never ends while it's coming in", async () => {
    let sent = 0;
    endless = () => new Response(new ReadableStream({ pull: (c) => void c.enqueue(new Uint8Array((sent += 1 << 20) && 1 << 20)) }));
    await expect(ownPicture("opera", Date.UTC(2026, 11, 28, 0, 20))).rejects.toThrow("too big");
    // From both stores, 12 MB and a little each.
    expect(sent).toBeLessThan(32 << 20);
  });

  it("isn't on the backup copy, where every tile would fetch a whole picture", async () => {
    vi.stubEnv("VERCEL", "1");
    expect((await tile("20261228T0020")).status).toBe(404);
    expect((await timesRoute(new Request("http://app.test/api/radar/intl?src=opera"))).status).toBe(502);
    expect(asked).toEqual([]);
  });
});
