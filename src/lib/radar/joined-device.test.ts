import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { destination } from "../geo";
import { agesOf, JOINED_LAYER } from "./joined-basics";
import { HIDDEN, NOTHING, writePiece, type JoinedList, type Piece } from "./joined";
import { fetchJoinedList, JoinedPieces, savesData, watchConnection } from "./joined-client";
import { fanOf, JoinedLayer, levelPalette } from "./joined-layer";
import { borderOf, drawnSites, isSummer, loadedScan, momentOf, movedKm, readAt, scansAt, scansToShow, shareOf, sitesInView, SOFT_KM, tellsOf, type JoinedScan, type LoadedScan } from "./joined-view";
import { recolor } from "./recolor";
import { safeColor } from "./safe-colors";

const MIN = 60_000;
const NOW = Date.parse("2025-05-17T03:50:00Z");
const JKL = { lat: 37.59, lon: -83.31 };
const LVX = { lat: 37.98, lon: -85.94 };

function list(radars: Record<string, { at?: { lat: number; lon: number }; ago: number[]; kind?: string }>): JoinedList {
  return {
    time: NOW,
    radars: Object.fromEntries(Object.entries(radars).map(([id, r]) => [id, { ...(r.at ?? JKL), ...(r.kind && { kind: r.kind }), scans: r.ago.map((min) => [NOW - min * MIN, 7]) }])),
  } as unknown as JoinedList;
}
const site = (id: string, at: { lat: number; lon: number }, heightKm = 0.4) => ({ id, ...at, heightKm, maxAge: 12 * MIN });

/** A piece with one level everywhere, out to `km` on the ground (the overlap comes on top). */
function piece(over: Partial<Piece> & { km?: number; level?: number } = {}): Piece {
  const { km = 100, level = 120, ...rest } = over;
  const nRadials = 720;
  const nGates = 900;
  return {
    site: "JKL",
    time: NOW,
    area: 7,
    elevation: 0.5,
    firstGateKm: 2.125,
    gateKm: 0.25,
    motion: null,
    nRadials,
    nGates,
    azimuths: Uint16Array.from({ length: nRadials }, (_, i) => (i * 5) % 3600),
    ends: new Uint16Array(nRadials).fill(Math.round((km + 15 - 2.125) / 0.25)),
    data: new Uint8Array(nRadials * nGates).fill(level),
    ...rest,
  };
}
function loaded(p: Piece, at = JKL, id = p.site): LoadedScan {
  return loadedScan({ site: site(id, at), time: p.time, area: p.area, key: `${id}/${p.time}-${p.area}.bin` }, p);
}
const from = (at: { lat: number; lon: number }, az: number, km: number) => destination(at, az, km);

describe("the season", () => {
  it("is NOAA's map's from May to September", () => {
    const on = (day: string) => isSummer(Date.parse(day));
    expect(["2027-05-01T00:00:00Z", "2027-07-15T12:00:00Z", "2027-09-30T23:59:59Z"].map(on)).toEqual([true, true, true]);
    expect(["2027-04-30T23:59:59Z", "2027-10-01T00:00:00Z", "2026-12-24T00:00:00Z"].map(on)).toEqual([false, false, false]);
  });
});

describe("which scans a moment shows", () => {
  const l = list({ JKL: { ago: [22, 12, 7, 2] }, LVX: { at: LVX, ago: [30, 20] } });
  const sites = drawnSites(l);

  it("takes each radar's newest scan at that time, never a later one", () => {
    expect(scansAt(l, sites, NOW).map((s) => [s.site.id, (NOW - s.time) / MIN])).toEqual([["JKL", 2]]);
    expect(scansAt(l, sites, NOW - 7 * MIN).map((s) => [s.site.id, (NOW - s.time) / MIN])).toEqual([["JKL", 7]]);
    expect(scansAt(l, sites, NOW - 8 * MIN).map((s) => [s.site.id, (NOW - s.time) / MIN])).toEqual([
      ["JKL", 12],
      ["LVX", 20],
    ]);
  });
  it("shows none that is more than 12 minutes old by then", () => {
    expect(scansAt(l, sites, NOW - 8 * MIN + 1).some((s) => s.site.id === "LVX")).toBe(false);
    expect(scansAt(l, sites, NOW + 10 * MIN + 1)).toEqual([]);
  });
  it("shows a slow radar's for as long as the list says, so that it doesn't come and go, but never for long", () => {
    const slow = list({ SGF: { at: { lat: 37.24, lon: -93.4 }, ago: [17] } });
    expect(scansAt(slow, drawnSites(slow), NOW)).toEqual([]);
    slow.radars.SGF!.slow = 20 * MIN;
    expect(scansAt(slow, drawnSites(slow), NOW)).toHaveLength(1);
    expect(scansAt(slow, drawnSites(slow), NOW + 4 * MIN)).toEqual([]);
    slow.radars.SGF!.slow = 24 * 60 * MIN;
    expect(scansAt(slow, drawnSites(slow), NOW + 9 * MIN)).toEqual([]);
  });
  it("names a scan the same in every list", () => {
    expect(scansAt(l, sites, NOW)[0]!.key).toBe(`JKL/${NOW - 2 * MIN}-7.bin`);
  });
  it("shows the present second in the newest frame, and in no other one", () => {
    const frame = { time: NOW - 4 * MIN };
    expect(momentOf(frame, true, NOW)).toBe(NOW);
    expect(momentOf(frame, false, NOW)).toBe(frame.time);
    // A clock that's behind doesn't take it back.
    expect(momentOf(frame, true, NOW - 9 * MIN)).toBe(frame.time);
  });
  it("leaves out the West, radars it doesn't know, other kinds and empty ones", () => {
    const some = list({ JKL: { ago: [1] }, ATX: { at: { lat: 48.19, lon: -122.5 }, ago: [1] }, QQQ: { ago: [1] }, LVX: { at: LVX, ago: [1], kind: "canada" }, HPX: { ago: [] } });
    expect(drawnSites(some).map((s) => s.id)).toEqual(["JKL"]);
    // Its higher beams look past the mountains.
    some.radars.ATX!.mountains = true;
    expect(drawnSites(some).map((s) => s.id)).toEqual(["JKL", "ATX"]);
  });
  it("keeps what a radar showed until its next scan is in, but not past its time", () => {
    const before = [loaded(piece({ time: NOW - 5 * MIN }))];
    const next = { ...before[0]!, time: NOW, key: "JKL/new" } as JoinedScan;
    expect(scansToShow([next], NOW, before, () => null)).toEqual(before);
    expect(scansToShow([next], NOW + 8 * MIN, before, () => null)).toEqual([]);
    // Stepping back, a later scan isn't shown for an earlier moment.
    expect(scansToShow([next], NOW - 6 * MIN, before, () => null)).toEqual([]);
    const now = loaded(piece());
    expect(scansToShow([next], NOW, before, () => now)).toEqual([now]);
  });
  it("says how old they are", () => {
    expect(agesOf([NOW - 2.4 * MIN, NOW - 6.6 * MIN], NOW)).toEqual({ from: 2, to: 7 });
    expect(agesOf([NOW + 20_000], NOW)).toEqual({ from: 0, to: 0 });
    // From the future: this clock is wrong, and a wrong age is worse than none.
    expect(agesOf([NOW + MIN, NOW - 5 * MIN], NOW)).toBeNull();
    expect(agesOf([], NOW)).toBeNull();
  });
});

describe("the radars in view", () => {
  const sites = [site("JKL", JKL), site("LVX", LVX), site("MRX", { lat: 36.17, lon: -83.4 })];
  const box = (at: { lat: number; lon: number }, d: number) => ({ west: at.lon - d, east: at.lon + d, south: at.lat - d, north: at.lat + d });

  it("is the one whose beam is lowest, right beside it", () => {
    expect(sitesInView(sites, box(JKL, 0.3)).map((s) => s.id)).toEqual(["JKL"]);
  });
  it("is both where two share a border, the bigger one first", () => {
    const middle = { lat: (JKL.lat + LVX.lat) / 2, lon: (JKL.lon + LVX.lon) / 2 };
    expect(sitesInView(sites, box({ ...middle, lon: middle.lon + 0.3 }, 0.6)).map((s) => s.id).slice(0, 2)).toEqual(["JKL", "LVX"]);
  });
  it("are the neighbours too when the one right there is off", () => {
    const one = list({ JKL: { ago: [20] }, LVX: { at: LVX, ago: [2] }, OUN: { at: { lat: 35.24, lon: -97.46 }, ago: [2] } });
    expect(sitesInView(drawnSites(one), box(JKL, 0.3)).map((s) => s.id)).toEqual(["JKL"]);
    one.radars.JKL!.state = "off";
    expect(sitesInView(drawnSites(one), box({ ...JKL, lon: JKL.lon - 0.6 }, 0.3)).map((s) => s.id).sort()).toEqual(["JKL", "LVX"]);
  });
  it("is none far out at sea", () => {
    expect(sitesInView(sites, box({ lat: 33, lon: -70 }, 1))).toEqual([]);
  });
});

describe("the value at a place", () => {
  it("is what the radar's gate there says, with whose it is", () => {
    const p = piece();
    const az = 45;
    // One gate, 60 km out: 2.125 + 0.25 n along the beam.
    const at = from(JKL, az + 0.25, 60);
    const gate = Math.round((60.05 - 2.125) / 0.25);
    for (let g = gate - 1; g <= gate + 1; g++) p.data[(az * 2) * p.nGates + g] = 160;
    expect(readAt([loaded(p)], NOW, at)).toEqual({ dbz: 47, radar: "KJKL", time: NOW, moved: 0 });
    expect(readAt([loaded(p)], NOW, from(JKL, az + 3, 60))?.dbz).toBe(27);
  });
  it("tells nothing there from a place it can't see: that one is NOAA's", () => {
    const at = from(JKL, 90.2, 50);
    expect(readAt([loaded(piece({ level: NOTHING }))], NOW, at)).toMatchObject({ dbz: null });
    expect(readAt([loaded(piece({ level: HIDDEN }))], NOW, at)).toBeNull();
    // Light snow is there too.
    expect(readAt([loaded(piece({ level: 70 }))], NOW, at)).toMatchObject({ dbz: 2 });
  });
  it("ends at the border, not at the overlap", () => {
    const s = [loaded(piece({ km: 100 }))];
    expect(readAt(s, NOW, from(JKL, 200, 99))).not.toBeNull();
    expect(readAt(s, NOW, from(JKL, 200, 100 + SOFT_KM / 2 + 0.5))).toBeNull();
  });
  it("goes by the radar whose side of the border it is", () => {
    // Two radars 200 km apart that meet in the middle.
    const other = from(JKL, 270, 200);
    const s = [loaded(piece({ level: 120 })), loaded(piece({ level: 140, site: "LVX" }), other, "LVX")];
    expect(readAt(s, NOW, from(JKL, 270, 98))?.radar).toBe("KJKL");
    expect(readAt(s, NOW, from(JKL, 270, 102))?.radar).toBe("KLVX");
    expect(readAt([...s].reverse(), NOW, from(JKL, 270, 98))?.radar).toBe("KJKL");
  });
  it("takes a storm along to the moment shown", () => {
    const p = piece({ level: NOTHING, motion: { east: 25, north: 0 } });
    // A storm due east, 40 to 44 km out when the radar scanned.
    for (let r = 170; r < 190; r++) for (let g = 0; g < p.nGates; g++) if (Math.abs(2.125 + g * 0.25 - 42) < 2) p.data[r * p.nGates + g] = 170;
    expect(readAt([loaded(p)], NOW, from(JKL, 90, 42))?.dbz).toBe(52);
    // Four minutes on it's 6 km further east.
    expect(movedKm(p, NOW + 4 * MIN)).toEqual({ east: 6, north: 0 });
    expect(readAt([loaded(p)], NOW + 4 * MIN, from(JKL, 90, 48))?.dbz).toBe(52);
    expect(readAt([loaded(p)], NOW + 4 * MIN, from(JKL, 90, 42))?.dbz).toBeNull();
  });
});

describe("where a radar can't tell", () => {
  /** It can't from 80 degrees on for 20, between 30 and 50 km, and there's nothing else but `level`. */
  const patch = (level: number) => {
    const p = piece({ level });
    for (let r = 160; r < 200; r++) for (let g = 0; g < p.nGates; g++) if (Math.abs(2.125 + g * 0.25 - 40) < 10) p.data[r * p.nGates + g] = HIDDEN;
    return loaded(p);
  };
  it("ours goes over into NOAA's map softly where it sees nothing, all the way around", () => {
    const { share, gates } = tellsOf(patch(NOTHING).piece);
    const at = (az: number, km: number) => share[az * gates + Math.round(km - 2.5)]! / 255;
    expect(at(90, 40)).toBe(0);
    expect(at(90, 50)).toBeGreaterThan(0.2);
    expect(at(90, 50)).toBeLessThan(0.8);
    expect(at(90, 55)).toBe(1);
    expect(at(75, 40)).toBe(1);
    // The first radial has the last beside it.
    const p = piece({ level: NOTHING });
    p.data.fill(HIDDEN, 0, 10 * p.nGates);
    const round = tellsOf(p);
    expect(round.share[359 * round.gates + 40]).toBeLessThan(255);
    expect(round.share[350 * round.gates + 40]).toBe(255);
  });
  it("the value read out is NOAA's from the middle of that edge on, but an echo of ours stays ours", () => {
    const read = (level: number, km: number) => readAt([patch(level)], NOW, from(JKL, 90.1, km));
    expect(read(NOTHING, 40)).toBeNull();
    expect(read(NOTHING, 50.3)).toBeNull();
    expect(read(NOTHING, 52)).toMatchObject({ dbz: null });
    expect(read(120, 50.3)).toMatchObject({ dbz: 27 });
  });
  it("tells how much of the screen is ours", () => {
    const view = { west: JKL.lon - 0.5, east: JKL.lon + 0.5, south: JKL.lat - 0.4, north: JKL.lat + 0.4 };
    expect(shareOf([loaded(piece({ level: NOTHING }))], NOW, view)).toBeGreaterThan(0.95);
    expect(shareOf([loaded(piece({ level: HIDDEN }))], NOW, view)).toBe(0);
    const some = shareOf([patch(120)], NOW, view);
    expect(some).toBeGreaterThan(0.8);
    expect(some).toBeLessThan(0.99);
    expect(shareOf([], NOW, view)).toBe(0);
  });
});

describe("a radar's border and its fan of triangles", () => {
  it("knows how slanted the border is", () => {
    const round = borderOf(piece({ km: 120 }));
    expect(round.km[10]).toBeCloseTo(120, 0);
    expect(round.slope[10]).toBeCloseTo(1, 5);
    // A border that is a straight line 50 km east, seen at 60 degrees from it: the shortest way is half of the way out.
    const p = piece();
    p.ends = Uint16Array.from({ length: 720 }, (_, i) => Math.round(((Math.abs(i - 180) < 125 ? 50 / Math.cos(((i / 2 - 90) * Math.PI) / 180) : 60) + 15 - 2.125) / 0.25));
    expect(borderOf(p).slope[180 + 120]).toBeCloseTo(0.5, 1);
  });
  it("covers all of it, wherever its first radial starts", () => {
    const p = piece({ km: 40 });
    // It begins at 90 degrees and goes further out to the south only.
    p.azimuths = Uint16Array.from({ length: 720 }, (_, i) => (900 + i * 5) % 3600);
    p.ends = Uint16Array.from({ length: 720 }, (_, i) => Math.round(((Math.abs(90 + i / 2 - 180) < 20 ? 150 : 40) + 15 - 2.125) / 0.25));
    const fan = fanOf(loaded(p));
    const reach = (az: number) => {
      const o = ((az / 5) * 11 + 10) * 4;
      return Math.hypot(fan[o + 2]!, fan[o + 3]!);
    };
    expect(reach(180)).toBeGreaterThan(152);
    expect(reach(0)).toBeLessThan(45);
    // The corner due south of the radar is on its meridian.
    const o = ((180 / 5) * 11 + 10) * 4;
    expect(fan[o]).toBeCloseTo((JKL.lon + 180) / 360, 6);
  });
});

describe("the list", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status, headers })));

  it("is null where the server has none, and an error where it can't be had", async () => {
    answer(404, {});
    expect(await fetchJoinedList()).toBeNull();
    answer(502, {});
    await expect(fetchJoinedList()).rejects.toThrow("502");
    answer(200, { error: "?" });
    await expect(fetchJoinedList()).rejects.toThrow();
  });
  it("tells a wrong clock from an answer that was kept for a while", async () => {
    const l = list({ JKL: { ago: [1] } });
    answer(200, l, { date: new Date().toUTCString(), age: "0" });
    expect((await fetchJoinedList())!.clock).toBe(0);
    answer(200, l, { date: new Date(Date.now() - 200_000).toUTCString(), age: "200" });
    expect((await fetchJoinedList())!.clock).toBe(0);
    answer(200, l, { date: new Date(Date.now() + 3 * 3600_000).toUTCString() });
    expect((await fetchJoinedList())!.clock).toBeGreaterThan(2.9 * 3600_000);
  });
});

describe("loading the scans", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const scan = (n: number): JoinedScan => ({ site: site("JKL", JKL), time: NOW - n * MIN, area: 7, key: `JKL/${n}` });
  const flush = () => vi.advanceTimersByTimeAsync(0);

  it("takes four at a time, the most urgent first, and drops what's no longer wanted", async () => {
    const asked: string[] = [];
    const aborted: string[] = [];
    const done = new Map<string, (p: Piece) => void>();
    const pieces = new JoinedPieces(
      () => {},
      (key, signal) =>
        new Promise((ok, no) => {
          asked.push(key);
          done.set(key, ok);
          signal.addEventListener("abort", () => (aborted.push(key), no(new Error("aborted"))));
        }),
    );
    pieces.want([1, 2, 3, 4, 5, 6].map(scan));
    expect(asked).toEqual(["JKL/1", "JKL/2", "JKL/3", "JKL/4"]);
    done.get("JKL/2")!(piece());
    await flush();
    expect(asked.at(-1)).toBe("JKL/5");
    expect(pieces.get("JKL/2")?.border.km.length).toBe(720);
    expect(pieces.settled("JKL/2")).toBe(true);
    expect(pieces.settled("JKL/1")).toBe(false);
    // The map moved: 9 is what's on screen now.
    pieces.want([scan(9), scan(2)]);
    await flush();
    expect(aborted.sort()).toEqual(["JKL/1", "JKL/3", "JKL/4", "JKL/5"]);
    expect(asked.at(-1)).toBe("JKL/9");
    expect(pieces.get("JKL/2")).not.toBeNull();
    pieces.want([scan(9)]);
    expect(pieces.get("JKL/2")).toBeNull();
    expect(pieces.bytes).toBe(0);
    pieces.stop();
    expect(aborted).toContain("JKL/9");
  });

  it("keeps the rest of the loop while the map moves, but loads none of it then", async () => {
    const asked: string[] = [];
    const pieces = new JoinedPieces(
      () => {},
      async (key) => {
        asked.push(key);
        return piece();
      },
    );
    pieces.want([scan(1)], [scan(2)]);
    await flush();
    expect(asked).toEqual(["JKL/1", "JKL/2"]);
    pieces.want([scan(1)], [scan(2), scan(3)], true);
    await flush();
    expect(asked.length).toBe(2);
    expect(pieces.get("JKL/2")).not.toBeNull();
    pieces.want([scan(1)], [scan(2), scan(3)]);
    await flush();
    expect(asked).toEqual(["JKL/1", "JKL/2", "JKL/3"]);
    pieces.stop();
  });

  it("asks again for one that failed, later each time, and doesn't hold up the loop for it", async () => {
    let tries = 0;
    let changes = 0;
    const pieces = new JoinedPieces(
      () => changes++,
      async () => {
        tries++;
        if (tries < 3) throw new Error("HTTP 502");
        return piece();
      },
    );
    pieces.want([scan(1)]);
    await flush();
    expect([tries, pieces.settled("JKL/1"), pieces.get("JKL/1")]).toEqual([1, true, null]);
    // Being asked for it again and again doesn't ask the server sooner.
    pieces.want([scan(1)]);
    pieces.want([scan(1)]);
    await vi.advanceTimersByTimeAsync(1_400);
    expect(tries).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(tries).toBe(2);
    await vi.advanceTimersByTimeAsync(5_100);
    expect(tries).toBe(3);
    expect(pieces.get("JKL/1")).not.toBeNull();
    expect(changes).toBeGreaterThanOrEqual(2);
    pieces.stop();
  });

  it("knows a connection that's too slow for a whole loop, and a better one after it", async () => {
    let each = 1_000;
    const pieces = new JoinedPieces(
      () => {},
      (key, signal, got) =>
        new Promise((ok) =>
          setTimeout(() => {
            got(60_000);
            ok(piece());
          }, each),
        ),
    );
    pieces.want([1, 2].map(scan));
    await vi.advanceTimersByTimeAsync(1_000);
    // Two small files say nothing yet.
    expect(pieces.slow).toBe(false);
    pieces.want([1, 2, 3, 4, 5, 6].map(scan));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(pieces.slow).toBe(true);
    each = 200;
    pieces.want([7, 8, 9, 10].map(scan));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(pieces.slow).toBe(false);
    pieces.stop();
  });

  it("gives up on one that never comes", async () => {
    let tries = 0;
    const pieces = new JoinedPieces(
      () => {},
      async () => {
        tries++;
        throw new Error("no");
      },
    );
    pieces.want([scan(1)]);
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(tries).toBe(4);
    pieces.stop();
  });

  it("reads what the app hands out: a gzipped piece, whoever unpacked it", async () => {
    vi.useRealTimers();
    const { gzipSync } = await import("node:zlib");
    const bytes = writePiece(piece());
    for (const body of [gzipSync(bytes), bytes]) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(body))));
      const pieces = new JoinedPieces(() => {});
      pieces.want([scan(1)]);
      await vi.waitFor(() => expect(pieces.get("JKL/1")?.piece.nGates).toBe(900));
      pieces.stop();
    }
    vi.unstubAllGlobals();
  });
});

describe("saving data", () => {
  afterEach(() => vi.unstubAllGlobals());
  const on = (connection: object | undefined) => {
    vi.stubGlobal("navigator", { connection });
    return savesData();
  };
  it("is for mobile and slow connections, and for whoever asks for it", () => {
    for (const c of [{ type: "cellular", effectiveType: "4g" }, { saveData: true }, { effectiveType: "3g" }, { effectiveType: "slow-2g" }]) expect(on(c)).toBe(true);
    for (const c of [{ type: "wifi", effectiveType: "4g", saveData: false }, {}, undefined]) expect(on(c)).toBe(false);
  });
  it("follows a phone that leaves the Wi-Fi", () => {
    const connection = Object.assign(new EventTarget(), { type: "wifi" });
    expect(on(connection)).toBe(false);
    const changed = vi.fn();
    const stop = watchConnection(changed);
    connection.type = "cellular";
    connection.dispatchEvent(new Event("change"));
    expect(changed).toHaveBeenCalledTimes(1);
    expect(savesData()).toBe(true);
    stop();
    connection.dispatchEvent(new Event("change"));
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

it("has the colours of NOAA's pictures, also when those are in the colour-blind safe ones", () => {
  const at = (safe: boolean, dbz: number) => [...levelPalette(safe).subarray((dbz + 33) * 8, (dbz + 33) * 8 + 3)];
  for (const dbz of [10, 30, 50, 65]) {
    const [r, g, b] = at(false, dbz);
    const picture = new Uint8ClampedArray([r!, g!, b!, 255]);
    recolor(picture, "noaa");
    // A step of NOAA's scale is wider than one of ours.
    for (const i of [0, 1, 2]) expect(Math.abs(picture[i]! - at(true, dbz)[i]!)).toBeLessThan(12);
    expect(at(true, dbz)).toEqual(safeColor(dbz));
  }
});

describe("its place on the map", () => {
  /** What the layer needs of a map: an ordered list of layers. */
  function fakeMap(order: string[]) {
    const layers = [...order];
    const on = new Map<string, () => void>();
    const map = {
      layers,
      on: (name: string, f: () => void) => on.set(name, f),
      off: (name: string) => on.delete(name),
      fire: (name: string) => on.get(name)?.(),
      getLayersOrder: () => [...layers],
      getLayer: (id: string) => (layers.includes(id) ? {} : undefined),
      addLayer: ({ id }: { id: string }, before?: string) => layers.splice(before === undefined ? layers.length : layers.indexOf(before), 0, id),
      moveLayer: (id: string, before: string) => {
        layers.splice(layers.indexOf(id), 1);
        layers.splice(layers.indexOf(before), 0, id);
      },
      removeLayer: (id: string) => layers.splice(layers.indexOf(id), 1),
      triggerRepaint: vi.fn(),
      getTerrain: () => null,
    };
    return map;
  }
  type Map = Parameters<JoinedLayer["attach"]>[0];
  const attach = (map: ReturnType<typeof fakeMap>) => {
    const layer = new JoinedLayer();
    layer.attach(map as unknown as Map, "slot-radar");
    return layer;
  };

  it("has NOAA's pictures between its two layers, and nothing else", () => {
    const map = fakeMap(["base", "radar-lyr-a", "snow", "radar-sweeps-1", "slot-radar", "warnings"]);
    const layer = attach(map);
    expect(map.layers).toEqual(["base", "joined-radar-under", "radar-lyr-a", "radar-sweeps-1", JOINED_LAYER, "snow", "slot-radar", "warnings"]);
    layer.detach(true);
    expect(map.layers).toEqual(["base", "radar-lyr-a", "radar-sweeps-1", "snow", "slot-radar", "warnings"]);
  });
  it("is there before NOAA's pictures are", () => {
    const map = fakeMap(["base", "slot-radar", "warnings"]);
    attach(map);
    expect(map.layers).toEqual(["base", "joined-radar-under", JOINED_LAYER, "slot-radar", "warnings"]);
  });
  it("comes back after the graphics card dropped everything, and leaves a map that's gone alone", () => {
    const map = fakeMap(["base", "slot-radar"]);
    const layer = attach(map);
    map.layers.splice(0, 9, "base", "radar-lyr-a", "slot-radar");
    map.fire("webglcontextlost");
    map.fire("idle");
    expect(map.layers).toEqual(["base", "joined-radar-under", "radar-lyr-a", JOINED_LAYER, "slot-radar"]);
    map.fire("idle");
    expect(map.layers.length).toBe(5);
    layer.detach(false);
    expect(map.layers.length).toBe(5);
  });
});
