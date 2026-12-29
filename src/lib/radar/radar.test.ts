import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import { translator } from "../i18n/core";
import { compactUtc, frameLabel, framesFromScans, frameBudget, frameChoices, iemSiteId, loopTimes, mosaicOffsetFrames, MOSAIC_SITE, mayNameScans, withScanOnScreen, type RadarFrame } from "./frames";
import { grayRadar, RadarLayerManager, type BufferStatus, type RadarMap } from "./layer-manager";
import type { PictureCorners } from "./nowcast-view";
import { crossfadeFor, frameDelayMs, newestIsIn, nextIndexTo, nextPlayableIndex, placeAfterUpdate, placeOffPicture, playableUntil, stepIndex, type LoopPlace } from "./playback";
import { familiesAvailable, resolveTilts, siteProducts } from "./products";
import { getSite, nearestSites, radarTown } from "./site-utils";
import { SweepLayer } from "@/lib/pro/nexrad/sweep-layer";
import type { Sweep } from "../pro/nexrad/sweep";

describe("frames", () => {
  it("formats compact UTC stamps and IEM ids", () => {
    expect(compactUtc(new Date("2026-10-07T04:05:59Z"))).toBe("202610070405");
    expect(iemSiteId("KLOT")).toBe("LOT");
    expect(iemSiteId("tjua")).toBe("JUA");
    expect(iemSiteId("USCOMP")).toBe("USCOMP");
  });

  it("labels frames as the timeline does", () => {
    const time = Date.parse("2026-10-07T19:20:00Z");
    const frame = { id: "a", time, tileUrl: "", maxzoom: 8 };
    const en = translator("en");
    expect(frameLabel(frame, "UTC", en)).toMatch(/^7:20\sPM/);
    expect(frameLabel({ ...frame, approximate: true }, "UTC", en)).toMatch(/^~7:20\sPM/);
    expect(frameLabel({ ...frame, forecast: true }, "UTC", en)).toMatch(/^Forecast 7:20\sPM/);
    expect(frameLabel({ ...frame, forecast: true, nowcast: true, leadMinutes: 30 }, "UTC", en)).toBe("+30 min · Future");
    expect(frameLabel({ ...frame, forecast: true }, "UTC", translator("es"))).toMatch(/^Pronóstico 7:20/);
  });

  it("dedupes, sorts and trims scans", () => {
    const f = framesFromScans(
      ["2026-10-07T14:10Z", "2026-10-07T14:00Z", "2026-10-07T14:05Z", "2026-10-07T14:05Z", "garbage"],
      "LOT",
      "N0B",
      2,
    );
    expect(f.map((x) => x.id)).toEqual(["LOT-N0B-202610071405", "LOT-N0B-202610071410"]);
    expect(f[1]!.tileUrl).toBe(
      "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::LOT-N0B-202610071410/{z}/{x}/{y}.png",
    );
    expect(f[0]!.maxzoom).toBe(10);
    expect(framesFromScans(["2026-10-07T14:10Z"], MOSAIC_SITE, "N0Q", 5)[0]!.maxzoom).toBe(8);
  });

  it("spreads a longer history over the same scans as the one before", () => {
    const at = (i: number) => new Date(Date.parse("2026-10-07T10:00Z") + i * 300_000).toISOString();
    const loop = (n: number) => framesFromScans(Array.from({ length: n }, (_, i) => at(i)), MOSAIC_SITE, "N0Q", 12, 120 * 60_000);
    const [before, after] = [loop(49), loop(50)];
    expect(after).toHaveLength(12);
    expect(after.at(-1)!.time).toBe(Date.parse(at(49)));
    expect(after.filter((f) => !before.some((b) => b.id === f.id)).length).toBeLessThanOrEqual(2);
  });

  it("builds offset mosaic frames oldest → newest", () => {
    const f = mosaicOffsetFrames(new Date("2026-10-07T14:23:00Z"), 3);
    expect(f.map((x) => x.tileUrl.split("/").at(-4))).toEqual([
      "nexrad-n0q-900913-m10m",
      "nexrad-n0q-900913-m05m",
      "nexrad-n0q-900913",
    ]);
    expect(f[2]!.time).toBe(Date.parse("2026-10-07T14:15:00Z"));
  });

  it("only names scans that can be there", () => {
    const may = (pictures: boolean | null, approximate: boolean, online: boolean) => mayNameScans({ pictures, approximate, online });
    // The radar's own list, still loading its pictures.
    expect(may(null, false, true)).toBe(true);
    // Times from the clock, an old list with no connection, pictures that failed.
    expect(may(null, true, true)).toBe(false);
    expect(may(null, false, false)).toBe(false);
    expect(may(false, false, true)).toBe(false);
    // Whatever the rest says, a picture on the map has a time.
    expect(may(true, true, false)).toBe(true);
  });

  it("scales the frame budget with device memory", () => {
    expect(frameBudget(2)).toBe(8);
    expect(frameBudget(8)).toBe(20);
    expect(frameBudget(undefined)).toBe(15);
  });
});

describe("products", () => {
  it("prefers super-res letters and only offers available tilts", () => {
    const avail = new Set(["N0B", "N0Q", "N1B", "N0G", "N0U", "NAU", "N0C"]);
    expect(resolveTilts("reflectivity", avail).map((t) => t.code)).toEqual(["N0B", "N1B"]);
    expect(resolveTilts("velocity", avail).map((t) => t.code)).toEqual(["N0G", "NAU"]);
    expect(familiesAvailable(avail)).toEqual(["reflectivity", "velocity", "cc"]);
    expect(resolveTilts("srv", null).map((t) => t.code)).toEqual(["N0S", "N1S", "N2S", "N3S"]);
  });
});

describe("sites", () => {
  it("finds the nearest WSR-88D", () => {
    expect(nearestSites({ lat: 35.22, lon: -97.44 })[0]!.icao).toBe("KTLX");
    expect(getSite("klot")?.place).toMatch(/Chicago/);
    // The storm cells come with the short ids.
    expect([radarTown("GLD"), radarTown("KGLD"), radarTown("JUA"), radarTown("XYZ")]).toEqual(["Goodland", "Goodland", expect.stringMatching(/San Juan/), "XYZ"]);
  });
});

describe("which scans a loop shows", () => {
  /** NOAA's national scans: about every 2 minutes, never exactly (seconds between them, Dec 23, 2026). */
  const GAPS = [120, 126, 118, 121, 107, 135, 119, 116, 116, 125, 125, 109, 131, 105, 126, 114, 129, 108, 123, 132, 108, 130, 122, 113, 106, 125, 135, 115];
  const scans = (gaps: readonly number[], n: number) => {
    let t = Date.parse("2026-12-23T00:00:12Z");
    return Array.from({ length: n }, (_, i) => (i ? (t += gaps[i % gaps.length]! * 1000) : t));
  };
  const national = scans(GAPS, 200);
  /** What the server lists when scan `k` is the newest: a little more than the loop needs, and never more than NOAA's 60 scans. */
  const loopAt = (k: number, count: number, minutes: number, times = national) =>
    loopTimes(times.slice(Math.max(0, k - 59), k + 1).filter((t) => t >= times[k]! - (Math.max(minutes, count * 6) + 15) * 60_000), count, minutes * 60_000);
  const missing = (a: readonly number[], b: readonly number[]) => a.filter((t) => !b.includes(t));

  it("always ends on the newest, oldest first, in as many frames as asked for", () => {
    for (let k = 60; k < national.length; k++) {
      const loop = loopAt(k, 12, 60);
      expect(loop).toHaveLength(12);
      expect(loop.at(-1)).toBe(national[k]);
      expect(loop).toEqual([...loop].sort((a, b) => a - b));
      expect(new Set(loop).size).toBe(12);
    }
  });

  it("has as many frames as asked for, whatever the settings", () => {
    // The choices in the radar's settings and the most a device may hold (frameBudget): the latest scans, 2 hours, 4 hours.
    for (const count of [6, 8, 12, 15, 18, 20])
      for (const minutes of [count * 5, 120, 240])
        for (let k = 60; k < national.length; k++) {
          const loop = loopAt(k, count, minutes);
          expect(`${count} over ${minutes}: ${loop.length}`).toBe(`${count} over ${minutes}: ${count}`);
          if (minutes >= 120) expect(loop.at(-1)! - loop[0]!).toBeGreaterThan(94 * 60_000);
        }
  });

  it("keeps its scans when a new one arrives", () => {
    for (let k = 61; k < national.length; k++) {
      // The new scan, and at most one it had left out for being so close to the newest.
      expect(missing(loopAt(k, 12, 60), loopAt(k - 1, 12, 60)).length).toBeLessThanOrEqual(2);
      // Whoever opened it 10 minutes ago has most of it.
      expect(missing(loopAt(k, 12, 60), loopAt(k - 5, 12, 60)).length).toBeLessThanOrEqual(4);
    }
  });

  it("shows everybody the same scans, however long their loop is", () => {
    for (let k = 60; k < national.length; k++) {
      const radar = loopAt(k, 12, 60);
      // Daily's map, a small phone, and a Pro loop.
      for (const [count, minutes] of [[10, 50], [8, 40], [15, 75], [18, 90]] as const) {
        const other = loopAt(k, count, minutes);
        expect(other.slice(-Math.min(12, other.length))).toEqual(radar.slice(-Math.min(12, other.length)));
      }
    }
  });

  it("keeps the steps between scans alike", () => {
    for (let k = 60; k < national.length; k++) {
      const loop = loopAt(k, 12, 60);
      const steps = loop.slice(1).map((t, i) => (t - loop[i]!) / 60_000);
      expect(Math.min(...steps)).toBeGreaterThan(2.9);
      expect(Math.max(...steps)).toBeLessThan(9.1);
    }
  });

  it("shows every scan when they fit", () => {
    const slow = scans([420], 40);
    expect(loopAt(30, 12, 72, slow)).toEqual(slow.filter((t) => t <= slow[30]! && t >= slow[30]! - 72 * 60_000));
    expect(loopTimes([], 12, 3_600_000)).toEqual([]);
    expect(loopTimes(national.slice(0, 1), 12, 3_600_000)).toEqual(national.slice(0, 1));
    expect(loopTimes(national.slice(0, 40), 1, 3_600_000)).toEqual([national[39]]);
  });

  it("copes with a radar that was off, and with less history than asked for", () => {
    const gap = national.filter((t) => t < national[80]! || t > national[95]!);
    const loop = loopTimes(gap.slice(0, 100), 12, 60 * 60_000);
    expect(new Set(loop).size).toBe(loop.length);
    expect(loop.at(-1)).toBe(gap[99]);
    // NOAA lists 2 hours; a 4-hour loop spreads its frames over those.
    const two = loopTimes(national.slice(100, 160), 12, 240 * 60_000);
    expect(two.length).toBeGreaterThanOrEqual(11);
    expect(two[0]! - national[100]!).toBeLessThan(12 * 60_000);
  });
});

describe("playback", () => {
  it("advances to the next buffered frame and waits otherwise", () => {
    // A loop that only goes up to now: three scans, two hours ahead.
    expect([0, 2, 4].map((i) => nextIndexTo(3, i, [true, true, true, true, true], [], 3))).toEqual([1, 0, 0]);
    expect(nextIndexTo(3, 4, [false, false, false, true, true], [], 3)).toBe(4);
    expect(nextPlayableIndex(0, [true, true, true])).toBe(1);
    expect(nextPlayableIndex(2, [true, true, true])).toBe(0);
    expect(nextPlayableIndex(0, [true, false, true])).toBe(2);
    expect(nextPlayableIndex(1, [false, true, false])).toBe(1);
    expect(stepIndex(0, -1, 5)).toBe(4);
  });

  it("waits for a new scan at the tail instead of wrapping past it", () => {
    expect(nextPlayableIndex(2, [true, true, true, false])).toBe(2);
    expect(nextPlayableIndex(1, [true, true, true, false])).toBe(2);
    // Gaps older than the newest buffered frame are still skipped.
    expect(nextPlayableIndex(0, [true, false, true, false])).toBe(2);
    expect(nextPlayableIndex(3, [true, false, true, true])).toBe(0);
    expect(nextPlayableIndex(0, [false, false])).toBe(0);
    // More than one still to come: the loop is only starting, so what's in plays round.
    expect(nextPlayableIndex(3, [false, false, true, true, false, false])).toBe(2);
    expect(nextPlayableIndex(3, [false, false, false, true, false, false])).toBe(3);
    expect(nextPlayableIndex(0, [])).toBe(0);
  });

  it("doesn't stand still for the last hour of a forecast", () => {
    // 20 scans, 6 frames of future radar and 2 of the model, whose last one is still loading.
    const ready = Array.from({ length: 28 }, (_, i) => i < 27);
    expect(nextPlayableIndex(26, ready, [], 20)).toBe(0);
    // A new scan is still waited for, with nothing after it.
    expect(nextPlayableIndex(26, ready, [], 28)).toBe(26);
  });

  it("doesn't skip the hour of our estimate while that's still to come", () => {
    const [scan, estimate, model] = [{}, { forecast: true, nowcast: true }, { forecast: true }];
    const frames = [scan, scan, estimate, estimate, model, model];
    const until = (ready: boolean[], failed: boolean[] = [], coming = false) => playableUntil(frames, { ready, failed }, coming);
    const moved = [true, true, false, false, true, true];
    expect(until(moved)).toBe(4);
    expect(nextPlayableIndex(1, moved, [], 2, until(moved))).toBe(0);
    // Somebody put it on the model: there it goes on to the end.
    expect(nextPlayableIndex(4, moved, [], 2, until(moved))).toBe(5);
    expect(until(Array(6).fill(true))).toBe(6);
    // Pictures that failed aren't waited for, nor an estimate there won't be.
    expect(until(moved, [false, false, true, true, false, false])).toBe(6);
    expect(playableUntil([scan, scan, model], { ready: [true, true, true], failed: [] }, false)).toBe(3);
    expect(playableUntil([scan, scan, model], { ready: [true, true, true], failed: [] }, true)).toBe(2);
  });

  it("goes on from the newest scan where the map leaves a picture of the future", () => {
    const corners: PictureCorners = [[-1, 11], [11, 11], [11, -1], [-1, -1]];
    const future = { forecast: true, image: { url: "", coordinates: corners } };
    const frames = [{}, {}, {}, future, future, { forecast: true }];
    expect(placeOffPicture(frames, 4, () => [0, 0, 10, 10])).toBe(4);
    expect(placeOffPicture(frames, 4, () => [3, 0, 13, 10])).toBe(2);
    // Zoomed out: the picture is a square in the middle.
    expect(placeOffPicture(frames, 3, () => [-5, -5, 15, 15])).toBe(2);
    // Scans and the model are tiles, which follow the map; nobody asks for its view then.
    for (const i of [0, 2, 5]) expect(placeOffPicture(frames, i, () => { throw new Error("asked"); })).toBe(i);
  });

  it("passes over frames whose pictures failed", () => {
    // In the middle, and on the newest scan: there's nothing to wait for.
    expect(nextPlayableIndex(0, [true, false, true], [false, true, false])).toBe(2);
    expect(nextPlayableIndex(1, [true, true, false], [false, false, true])).toBe(0);
    // One that is on its way is still waited for.
    expect(nextPlayableIndex(1, [true, true, false, false], [false, false, false, true])).toBe(1);
    expect(nextPlayableIndex(0, [false, false], [true, true])).toBe(0);
  });

  it("keeps its place when new scans arrive, and goes on to the newest when it stands there", () => {
    const list = (observed: number[], forecast: number[] = []) => ({ keys: [...observed, ...forecast], live: observed.length });
    const before = list([10, 16, 22, 28], [38, 48]);
    const after = list([16, 22, 28, 34], [44, 54]);
    const place = (index: number, next = false) => ({ index, next });
    const playing = { playing: true, left: false }, standing = { playing: false, left: false };
    // Playing, or looking at an earlier scan: the same scan, wherever it is now.
    expect(placeAfterUpdate(before, place(3), after, playing)).toEqual(place(2));
    expect(placeAfterUpdate(before, place(1), after, standing)).toEqual(place(0));
    // Standing still on the newest: on to the one that is the newest now, once its pictures are in.
    expect(placeAfterUpdate(before, place(3), after, standing)).toEqual(place(2, true));
    expect(newestIsIn(after, [true, true, true, false, true, true])).toBe(false);
    expect(newestIsIn(after, [true, true, true, true, false, false])).toBe(true);
    // Not told by the readiness of another list.
    expect(newestIsIn(after, [true, true, true, true])).toBe(false);
    // Another one comes in while it waits: still waiting, now for that one.
    expect(placeAfterUpdate(after, place(2, true), list([22, 28, 34, 40]), standing)).toEqual(place(1, true));
    // The scan left the loop: the newest one.
    expect(placeAfterUpdate(before, place(0), after, playing)).toEqual(place(3));
    // It was a forecast that has been made anew: the newest scan there was, whose pictures are in, then the new one.
    expect(placeAfterUpdate(before, place(4), after, playing)).toEqual(place(2));
    expect(placeAfterUpdate(before, place(4), after, standing)).toEqual(place(2, true));
    // Nothing newer, or another loop: the newest at once.
    expect(placeAfterUpdate(before, place(4), list([10, 16, 22, 28], [40]), standing)).toEqual(place(3));
    expect(placeAfterUpdate(before, place(4), list([11, 17]), playing)).toEqual(place(1));
    // The first scans, only a forecast added, and none at all.
    expect(placeAfterUpdate(list([]), place(0), list([10, 16]), playing)).toEqual(place(1));
    expect(placeAfterUpdate(list([10, 16]), place(1), list([10, 16], [26]), standing)).toEqual(place(1));
    expect(placeAfterUpdate(before, place(3), list([]), standing)).toEqual(place(0));
  });

  it("goes on to the newest scan from an older one that has been left alone", () => {
    const list = (...keys: number[]) => ({ keys, live: keys.length });
    const before = list(10, 16, 22, 28), after = list(16, 22, 28, 34), left = { playing: false, left: true };
    expect(placeAfterUpdate(before, { index: 1, next: false }, after, left)).toEqual({ index: 0, next: true });
    // Not without a newer scan (only the forecast changed), and a loop that plays goes on by itself.
    expect(placeAfterUpdate(before, { index: 1, next: false }, before, left)).toEqual({ index: 1, next: false });
    expect(placeAfterUpdate(before, { index: 1, next: false }, after, { playing: true, left: true })).toEqual({ index: 0, next: false });
  });

  it("stays on a scan that was chosen for viewers, the newest one too, however long that takes", () => {
    const list = (...keys: number[]) => ({ keys, live: keys.length });
    const before = list(10, 16, 22, 28), after = list(16, 22, 28, 34), chosen = { playing: false, left: true, stays: true };
    expect(placeAfterUpdate(before, { index: 1, next: false }, after, chosen)).toEqual({ index: 0, next: false });
    expect(placeAfterUpdate(before, { index: 3, next: false }, after, chosen)).toEqual({ index: 2, next: false });
    // A list without it (another radar): there's nothing to stay on.
    expect(placeAfterUpdate(before, { index: 1, next: false }, list(40, 46), chosen)).toEqual({ index: 1, next: false });
  });

  /** A loop of 12 national scans, two minutes apart, with scan `k` the newest. */
  const times = Array.from({ length: 160 }, (_, i) => Date.parse("2026-12-23T00:00:12Z") + i * 121_000);
  const loopOf = (k: number): RadarFrame[] => loopTimes(times.slice(Math.max(0, k - 43), k + 1), 12, 60 * 60_000).map((time) => ({ id: `s${time}`, time, tileUrl: "", maxzoom: 8 }));
  const keysOf = (frames: readonly RadarFrame[]) => ({ keys: frames.map((f) => f.id), live: frames.length });
  /** What the radar's loop does with a new list (hooks/use-radar-loop). */
  const update = (frames: RadarFrame[], place: LoopPlace, list: RadarFrame[], playing: boolean, left = false) => {
    const next = withScanOnScreen(list, frames, place.index);
    return { frames: next, place: placeAfterUpdate(keysOf(frames), place, keysOf(next), { playing, left: left || next !== list }) };
  };

  it("keeps the scan on screen until the next one's pictures are in, and never for good", () => {
    for (let k = 50; k < 100; k++)
      for (const more of [1, 2, 3, 5, 10]) {
        const was = loopOf(k);
        const { frames, place } = update(was, { index: 11, next: false }, loopOf(k + more), false);
        // Still the picture there is, under its own time, and on its way to the newest.
        expect(frames[place.index]!.time).toBe(times[k]);
        expect(frames.at(-1)!.time).toBe(times[k + more]);
        expect(place.next).toBe(true);
        expect(frames.map((f) => f.time)).toEqual([...frames.map((f) => f.time)].sort((a, b) => a - b));
        // With the one after that it's gone from the list.
        const on = update(frames, { index: frames.length - 1, next: false }, loopOf(k + more + 1), false);
        expect(on.frames.length).toBeLessThanOrEqual(13);
        expect(on.frames.some((f) => f.time === times[k]) && !loopOf(k + more + 1).some((f) => f.time === times[k])).toBe(false);
      }
  });

  it("goes on from a paused scan that has dropped out of the loop", () => {
    const was = loopOf(60);
    const { frames, place } = update(was, { index: 0, next: false }, loopOf(70), false);
    expect(frames[place.index]!.id).toBe(was[0]!.id);
    expect(place.next).toBe(true);
    // While playing, the clock goes on from it by itself.
    expect(update(was, { index: 0, next: false }, loopOf(70), true).place).toEqual({ index: 0, next: false });
  });

  it("takes nothing along to another loop", () => {
    const list = loopOf(60);
    // Another radar or product, and a day in the archive that ends before the scan on screen.
    expect(withScanOnScreen(list.map((f) => ({ ...f, id: `${f.id}-other` })), loopOf(59), 11)).toHaveLength(12);
    const archive = loopOf(55);
    expect(withScanOnScreen(archive, list, 11)).toBe(archive);
    // Nor a forecast frame: it's made anew with each scan.
    const forecast = { ...list[11]!, id: "later", time: list[11]!.time + 600_000, forecast: true };
    expect(withScanOnScreen(loopOf(61), [...list, forecast], 12)).toHaveLength(12);
  });

  it("dwells on the newest frame and caps crossfades", () => {
    expect(frameDelayMs(4, 5, 1)).toBeGreaterThan(frameDelayMs(3, 5, 1) * 3);
    expect(crossfadeFor(4, true)).toBeLessThan(BASE_GUARD);
    expect(crossfadeFor(1, false)).toBe(0);
  });
});
const BASE_GUARD = 113;

function mockMap() {
  const sources = new Map<string, unknown>();
  const layers: { id: string; paint: Record<string, unknown> }[] = [];
  const loaded = new Set<string>();
  const handlers = new Map<string, Set<(e: unknown) => void>>();
  const map: RadarMap & { sources: typeof sources; layers: typeof layers; loaded: Set<string>; emit: (t: string, e?: unknown) => void } = {
    sources,
    layers,
    loaded,
    addSource: (id, s) => sources.set(id, s),
    removeSource: (id) => sources.delete(id),
    getSource: (id) => sources.get(id),
    addLayer: (l) => layers.push({ id: l.id, paint: "paint" in l ? { ...l.paint, "layout:visibility": l.layout?.visibility } : {} }),
    removeLayer: (id) => layers.splice(layers.findIndex((l) => l.id === id), 1),
    getLayer: (id) => layers.find((l) => l.id === id),
    setPaintProperty: (id, k, v) => {
      const l = layers.find((x) => x.id === id);
      if (l) l.paint[k] = v;
    },
    setLayoutProperty: (id, k, v) => {
      const l = layers.find((x) => x.id === id);
      if (l) l.paint[`layout:${k}`] = v;
      map.emit("render"); // drawn at once
    },
    isSourceLoaded: (id) => loaded.has(id),
    on: (t, fn) => handlers.set(t, (handlers.get(t) ?? new Set()).add(fn)),
    off: (t, fn) => handlers.get(t)?.delete(fn),
    emit: (t, e = {}) => handlers.get(t)?.forEach((fn) => fn(e)),
  };
  return map;
}

describe("RadarLayerManager", () => {
  const frame = (m: number) => ({
    id: `LOT-N0B-2026100714${String(m).padStart(2, "0")}`,
    time: m,
    tileUrl: `https://x/${m}/{z}/{x}/{y}.png`,
    maxzoom: 10,
  });

  it("adds newest first, evicts dropped frames and flips opacity", () => {
    const map = mockMap();
    const statuses: number[] = [];
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), onStatus: (s) => statuses.push(s.loaded) });
    mgr.sync([frame(0), frame(5), frame(10)]);
    expect(map.layers.map((l) => l.id.slice(-2))).toEqual(["10", "05", "00"]);
    expect(map.layers.every((l) => l.paint["raster-opacity"] === 0)).toBe(true);

    mgr.show(2);
    mgr.show(1);
    const op = (suffix: string) => map.layers.find((l) => l.id.endsWith(suffix))!.paint["raster-opacity"];
    expect(op("05")).toBe(0.85);
    expect(op("10")).toBe(0);

    mgr.sync([frame(5), frame(10), frame(15)]);
    expect(map.layers.some((l) => l.id.endsWith("00"))).toBe(false);
    expect(map.layers).toHaveLength(3);

    // The one on screen comes in first, then the others.
    for (const m of [5, 10, 15]) {
      map.loaded.add(`radar-src-${frame(m).id}`);
      map.emit("sourcedata");
    }
    expect(mgr.isReady(2)).toBe(true);
    expect(statuses.at(-1)).toBe(3);

    mgr.setCrisp(true);
    expect(map.layers.every((l) => l.paint["raster-resampling"] === "nearest")).toBe(true);

    mgr.destroy();
    expect(map.layers).toHaveLength(0);
  });

  it("turns all radar on a map gray at once, also what comes later, and back", () => {
    const map = mockMap();
    const [loop, abroad] = [1, 2].map(() => new RadarLayerManager(map, { schedule: (fn) => fn() }));
    loop!.sync([frame(0), frame(5)]);
    abroad!.sync([frame(20)]);
    const all = () => map.layers.map((l) => l.paint["raster-saturation"] ?? 0);
    grayRadar(map, true);
    loop!.sync([frame(0), frame(5), frame(10)]);
    expect(all()).toEqual([-1, -1, -1, -1]);
    abroad!.destroy();
    grayRadar(map, false);
    expect(all()).toEqual([0, 0, 0]);
  });

  it("knows a picture from a tile that failed", () => {
    const map = mockMap();
    let pictures: boolean | null | undefined;
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), onStatus: (s) => (pictures = s.pictures) });
    const src = (m: number) => `radar-src-${frame(m).id}`;
    const forecast = { ...frame(30), forecast: true };
    mgr.sync([frame(0), frame(5), forecast]);
    mgr.show(1);
    expect(pictures).toBeNull();
    // MapLibre calls a source loaded when its tiles have failed, too. A forecast's picture isn't a scan's.
    map.loaded.add(src(5));
    map.emit("error", { sourceId: src(5), tile: {} });
    map.emit("sourcedata", { sourceId: src(30), tile: {} });
    expect(mgr.isReady(1)).toBe(true);
    expect(pictures).toBe(false);
    map.emit("sourcedata", { sourceId: src(0), tile: {} });
    expect(pictures).toBe(true);
    // A new list asks again for what failed: no telling, until that fails as well.
    mgr.sync([frame(5), frame(10)]);
    mgr.show(0);
    expect(pictures).toBeNull();
    map.emit("error", { sourceId: src(5), tile: {} });
    expect(pictures).toBe(false);
    // Loaded without a tile, and without an error: nothing to draw here (outside the coverage).
    map.loaded.add(src(15));
    mgr.sync([frame(15)]);
    expect(pictures).toBeNull();
    mgr.destroy();
  });

  it("leaves no timer behind when the map has gone before it: that would keep the whole map in memory", () => {
    vi.useFakeTimers();
    try {
      const map = mockMap();
      const mgr = new RadarLayerManager(map, { schedule: (fn) => fn() });
      mgr.sync([0, 5, 10, 15].map(frame));
      mgr.show(3);
      map.emit("movestart");
      map.emit("moveend");
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      map.getLayer = map.getSource = () => {
        throw new Error("the map has gone");
      };
      mgr.destroy(false);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks again for what failed as soon as the connection is back, and leaves the rest alone", () => {
    const map = mockMap();
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn() });
    const src = (m: number) => `radar-src-${frame(m).id}`;
    mgr.sync([0, 5, 10].map(frame));
    mgr.show(2);
    for (const m of [0, 5, 10]) map.loaded.add(src(m));
    map.emit("sourcedata", { sourceId: src(0), tile: {} });
    for (const m of [5, 10]) map.emit("error", { sourceId: src(m), tile: {} });
    const were = new Map([0, 5, 10].map((m) => [m, map.sources.get(src(m))]));
    mgr.retry();
    expect([0, 5, 10].filter((m) => map.sources.get(src(m)) !== were.get(m))).toEqual([5, 10]);
    expect(map.layers).toHaveLength(3);
    expect(map.layers.find((l) => l.id.endsWith(frame(10).id))!.paint["raster-opacity"]).toBe(0.85);
    mgr.destroy();
  });

  it("asks again for pictures that failed, once the list changes", () => {
    const map = mockMap();
    let status: BufferStatus | undefined;
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), onStatus: (s) => (status = s) });
    const src = (m: number) => `radar-src-${frame(m).id}`;
    const opacity = (m: number) => map.layers.find((l) => l.id.endsWith(frame(m).id))!.paint["raster-opacity"];
    const loop = [0, 5, 10, 15].map(frame);
    mgr.sync(loop);
    mgr.show(3);
    // The connection goes: nothing of one scan, a hole in two others, one of them on screen.
    for (const f of loop) map.loaded.add(`radar-src-${f.id}`);
    for (const m of [0, 5, 15]) map.emit("sourcedata", { sourceId: src(m), tile: {} });
    for (const m of [5, 10, 15]) map.emit("error", { sourceId: src(m), tile: {} });
    expect(status!.failed).toEqual([false, false, true, false]);
    expect(status!.ready).toEqual([true, true, false, true]);
    const were = new Map([0, 5, 10, 15].map((m) => [m, map.sources.get(src(m))]));
    const anew = (m: number) => map.sources.get(src(m)) !== were.get(m);
    // Steps of the loop ask for nothing.
    mgr.sync(loop);
    mgr.show(3);
    expect([5, 10, 15].some(anew)).toBe(false);
    // The next scan does. The one on screen keeps the pictures it has for as long as it's there.
    mgr.sync([0, 5, 10, 15, 20].map(frame));
    mgr.show(3);
    expect([0, 5, 10, 15].filter(anew)).toEqual([5, 10]);
    expect(opacity(15)).toBe(0.85);
    mgr.show(4);
    mgr.sync([5, 10, 15, 20, 25].map(frame));
    expect(anew(15)).toBe(true);
    // One that came in whole stays.
    for (const m of [5, 10, 15, 20]) map.emit("sourcedata", { sourceId: src(m), tile: {} });
    const whole = map.sources.get(src(10));
    // Empty on screen, there's nothing to lose: it comes back in the same place.
    map.loaded.add(src(25));
    map.emit("error", { sourceId: src(25), tile: {} });
    mgr.show(4);
    const empty = map.sources.get(src(25));
    mgr.sync([10, 15, 20, 25, 30].map(frame));
    mgr.show(3);
    expect(map.sources.get(src(25))).not.toBe(empty);
    expect(opacity(25)).toBe(0.85);
    expect(map.sources.get(src(10))).toBe(whole);
    mgr.destroy();
  });

  it("sends decoded frames to one GPU layer, always ready, and the rest to raster sources", () => {
    const map = mockMap();
    const statuses: boolean[][] = [];
    const mgr = new RadarLayerManager(map, { sweepLayer: (id) => new SweepLayer(id), schedule: (fn) => fn(), onStatus: (s) => statuses.push(s.ready) });
    const sweep = { sweep: { lat: 35.33, lon: -97.28 } as Sweep, colors: new Uint8Array(4) };
    const decoded = (m: number) => ({ ...frame(m), tileUrl: "", sweep });
    mgr.sync([decoded(0), decoded(5), frame(10)]);
    // One custom layer for both sweeps, one raster layer for the tile frame.
    expect(map.layers.map((l) => l.id)).toEqual([expect.stringMatching(/^radar-sweeps-/), expect.stringMatching(/10$/)]);
    expect(statuses.at(-1)).toEqual([true, true, false]);
    expect(mgr.isReady(1)).toBe(true);
    mgr.show(2);
    mgr.show(0);
    expect(map.layers[1]!.paint["raster-opacity"]).toBe(0);
    mgr.destroy();
    expect(map.layers).toEqual([]);
  });

  it("puts the decoded frames' layer back when the map has lost it (a GPU reset)", () => {
    const map = mockMap();
    const mgr = new RadarLayerManager(map, { sweepLayer: (id) => new SweepLayer(id), schedule: (fn) => fn(), onStatus: () => {} });
    const sweep = { sweep: { lat: 35.33, lon: -97.28 } as Sweep, colors: new Uint8Array(4) };
    mgr.sync([0, 5].map((m) => ({ ...frame(m), tileUrl: "", sweep })));
    mgr.show(1);
    // MapLibre rebuilds its own layers after a reset, but drops custom ones.
    map.layers.length = 0;
    map.emit("idle");
    expect(map.layers.map((l) => l.id)).toEqual([expect.stringMatching(/^radar-sweeps-/)]);
    map.emit("idle");
    expect(map.layers).toHaveLength(1);
    mgr.destroy();
    expect(map.layers).toEqual([]);
  });

  it("loads a few frames at a time: the one on screen, newest scans first, then the forecast", () => {
    vi.useFakeTimers();
    const map = mockMap();
    const statuses: boolean[][] = [];
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), onStatus: (s) => statuses.push(s.ready) });
    const frames = [0, 5, 10, 15, 20, 25].map((m) => ({ ...frame(m), forecast: m > 15 }));
    const loading = () => map.layers.filter((l) => l.paint["layout:visibility"] === "visible").map((l) => l.id.slice(-2)).sort();
    const load = (...ms: number[]) => {
      for (const m of ms) map.loaded.add(`radar-src-${frame(m).id}`);
      map.emit("sourcedata");
    };
    mgr.sync(frames);
    mgr.show(3);
    vi.advanceTimersByTime(2_050);
    expect(loading()).toEqual(["10", "15"]);
    // MapLibre says a hidden layer's source is loaded; it has nothing for this view.
    load(0);
    expect(statuses.at(-1)).toEqual([false, false, false, false, false, false]);
    load(15);
    expect(statuses.at(-1)).toEqual([false, false, false, true, false, false]);
    load(10);
    expect(loading()).toContain("00");
    load(5);
    expect(loading()).toHaveLength(6);
    load(20, 25);
    expect(statuses.at(-1)).toEqual(Array(6).fill(true));

    // Stepping to a frame that's still waiting loads it at once; ones that never finish don't hold up the rest.
    map.loaded.clear();
    map.emit("movestart");
    map.emit("moveend");
    vi.advanceTimersByTime(750);
    expect(loading()).toEqual(["10", "15"]);
    mgr.show(5);
    expect(loading()).toEqual(["10", "15", "25"]);
    vi.advanceTimersByTime(20_000);
    expect(loading()).toHaveLength(6);
    mgr.destroy();
    vi.useRealTimers();
  });

  it("loads only the newest scan and our estimate where data is saved, one older scan when it's looked at, and the rest once that's over", () => {
    vi.useFakeTimers();
    const map = mockMap();
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn() });
    const corners: [[number, number], [number, number], [number, number], [number, number]] = [[0, 1], [1, 1], [1, 0], [0, 0]];
    const frames = [...[0, 5, 10, 15].map(frame), { ...frame(25), forecast: true, image: { url: "blob:x", coordinates: corners } }, { ...frame(40), forecast: true }];
    const loading = () => map.layers.filter((l) => l.paint["layout:visibility"] === "visible").map((l) => l.id.slice(-2)).sort();
    const wait = () => {
      for (let i = 0; i < 20; i++) {
        for (const m of loading()) map.loaded.add(`radar-src-${frame(Number(m)).id}`);
        map.emit("sourcedata");
        vi.advanceTimersByTime(1_000);
      }
    };
    mgr.setNewestOnly(true);
    mgr.sync(frames);
    mgr.show(3);
    wait();
    expect(loading()).toEqual(["15", "25"]);
    mgr.show(1);
    wait();
    expect(loading()).toEqual(["05", "15", "25"]);
    // The loop is on its way to one, and further on before that one is in.
    mgr.setNewestOnly(true, frames[0]!.id);
    vi.advanceTimersByTime(1_000);
    expect(loading()).toContain("00");
    mgr.setNewestOnly(true, frames[2]!.id);
    expect(loading()).not.toContain("00");
    wait();
    expect(loading()).toEqual(["05", "10", "15", "25"]);
    // A new scan comes in although the loop stands on an older one.
    mgr.sync([...frames.slice(0, 4), frame(20), ...frames.slice(4)]);
    mgr.show(1);
    wait();
    expect(loading()).toEqual(["05", "10", "15", "20", "25"]);
    mgr.setNewestOnly(false);
    wait();
    expect(loading()).toHaveLength(7);
    mgr.destroy();
    vi.useRealTimers();
  });

  it("gives the frame on screen a head start", () => {
    vi.useFakeTimers({ now: 10_000 });
    const start = () => {
      const map = mockMap();
      // Drawn on the next frame, as in a browser: the frame to show is known by then.
      const mgr = new RadarLayerManager(map, { schedule: (fn) => setTimeout(fn, 16) });
      mgr.sync([0, 5, 10, 15, 20, 25].map(frame));
      mgr.show(5);
      vi.advanceTimersByTime(20);
      return { map, mgr, loading: () => map.layers.filter((l) => l.paint["layout:visibility"] === "visible").length };
    };
    // Its pictures come quickly: the next ones follow at once.
    const quick = start();
    expect(quick.loading()).toBe(1);
    quick.map.loaded.add(`radar-src-${frame(25).id}`);
    quick.map.emit("sourcedata");
    vi.advanceTimersByTime(20);
    expect(quick.loading()).toBe(2);
    // Two make a loop, and it starts: from then on three at once.
    quick.map.loaded.add(`radar-src-${frame(20).id}`);
    quick.map.emit("sourcedata");
    vi.advanceTimersByTime(20);
    expect(quick.loading()).toBe(5);
    quick.mgr.destroy();

    // They take as long as NOAA needs to draw a new scan (0.3 to 0.7 s): scans it has already drawn don't take the line away meanwhile.
    const slow = start();
    vi.advanceTimersByTime(600);
    expect(slow.loading()).toBe(1);
    // Longer: the others don't wait for the last of them.
    vi.advanceTimersByTime(150);
    expect(slow.loading()).toBe(2);
    // The second one has the line to itself, but not for good: it may be the one NOAA is slow with.
    vi.advanceTimersByTime(1_500);
    expect(slow.loading()).toBe(2);
    vi.advanceTimersByTime(1_000);
    expect(slow.loading()).toBe(3);
    slow.mgr.destroy();
    vi.useRealTimers();
  });

  it("keeps a weak line for the frame on screen until it's in, and brings the others one by one", () => {
    vi.useFakeTimers({ now: 10_000 });
    const map = mockMap();
    let weak = true;
    const mgr = new RadarLayerManager(map, { schedule: (fn) => setTimeout(fn, 16), weak: () => weak });
    const loading = () => map.layers.filter((l) => l.paint["layout:visibility"] === "visible").length;
    const comes = (m: number) => {
      map.loaded.add(`radar-src-${frame(m).id}`);
      map.emit("sourcedata");
      vi.advanceTimersByTime(20);
    };
    mgr.sync([0, 5, 10, 15, 20, 25].map(frame));
    mgr.show(5);
    vi.advanceTimersByTime(6_000);
    expect(loading()).toBe(1);
    comes(25);
    expect(loading()).toBe(2);
    comes(20);
    expect(loading()).toBe(3);
    // The line is good again.
    weak = false;
    comes(15);
    expect(loading()).toBe(6);
    mgr.destroy();
    // One whose pictures never come doesn't hold the loop up for good.
    weak = true;
    const next = mockMap();
    const other = new RadarLayerManager(next, { schedule: (fn) => setTimeout(fn, 16), weak: () => weak });
    other.sync([0, 5].map(frame));
    other.show(1);
    vi.advanceTimersByTime(11_000);
    expect(next.layers.filter((l) => l.paint["layout:visibility"] === "visible")).toHaveLength(2);
    other.destroy();
    vi.useRealTimers();
  });

  it("leaves the line to the country's warnings while they're on their way, but not for good", () => {
    vi.useFakeTimers({ now: 10_000 });
    const start = () => {
      const map = mockMap();
      const mgr = new RadarLayerManager(map, { schedule: (fn) => setTimeout(fn, 16) });
      mgr.setWaiting(true);
      mgr.sync([0, 5, 10, 15, 20, 25].map(frame));
      mgr.show(5);
      vi.advanceTimersByTime(3_000);
      return { map, mgr, loading: () => map.layers.filter((l) => l.paint["layout:visibility"] === "visible").length };
    };
    const { map, mgr, loading } = start();
    // The scan on screen doesn't wait. Nor does the one that starts the loop, once that's in: NOAA takes a while to draw it, and the line is free meanwhile.
    expect(loading()).toBe(1);
    const comes = (m: number) => {
      map.loaded.add(`radar-src-${frame(m).id}`);
      map.emit("sourcedata");
      vi.advanceTimersByTime(20);
    };
    comes(25);
    expect(loading()).toBe(2);
    comes(20);
    vi.advanceTimersByTime(500);
    expect(loading()).toBe(2);
    mgr.setWaiting(false);
    vi.advanceTimersByTime(20);
    expect(loading()).toBe(5);
    mgr.destroy();

    // Their server doesn't answer.
    const hanging = start();
    vi.advanceTimersByTime(2_500);
    hanging.mgr.setWaiting(true);
    vi.advanceTimersByTime(20);
    expect(hanging.loading()).toBe(2);
    hanging.mgr.destroy();
    vi.useRealTimers();
  });

  it("asks for the loop's second frame alone, also when it looks again before the map has drawn", () => {
    const map = mockMap();
    // As in a browser: what's to be done in the next frame, in the order it was asked for.
    const queue: (() => void)[] = [];
    const next = () => queue.splice(0).forEach((f) => f());
    // MapLibre asks for a layer's tiles when it draws; until then the source of one that's just been shown passes for loaded.
    const drawn = new Set<string>();
    map.setLayoutProperty = (id, k, v) => {
      map.layers.find((l) => l.id === id)!.paint[`layout:${k}`] = v;
      queue.push(() => {
        drawn.add(id.replace("lyr", "src"));
        map.emit("render");
      });
    };
    map.isSourceLoaded = (id) => !drawn.has(id) || map.loaded.has(id);
    let ready: boolean[] = [];
    const mgr = new RadarLayerManager(map, { schedule: (fn) => queue.push(fn), onStatus: (s) => (ready = s.ready) });
    const loading = () => map.layers.filter((l) => l.paint["layout:visibility"] === "visible").length;
    mgr.setWaiting(true);
    mgr.sync([0, 5, 10, 15, 20, 25].map(frame));
    mgr.show(5);
    for (let i = 0; i < 5; i++) {
      map.emit("sourcedata");
      next();
      expect(ready.some(Boolean)).toBe(false);
    }
    expect(loading()).toBe(1);
    map.loaded.add(`radar-src-${frame(25).id}`);
    map.emit("sourcedata");
    mgr.setWaiting(false);
    for (let i = 0; i < 5; i++) {
      next();
      map.emit("sourcedata");
      expect(ready.filter(Boolean).length).toBeLessThan(2); // or the loop would start with a scan that isn't there
    }
    expect(loading()).toBe(2);
    mgr.destroy();
  });

  it("loads only the visible frame while the map moves, then resumes", async () => {
    vi.useFakeTimers();
    const map = mockMap();
    const statuses: boolean[][] = [];
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), onStatus: (s) => statuses.push(s.ready) });
    mgr.sync([frame(0), frame(5), frame(10)]);
    for (const m of [0, 5, 10]) map.loaded.add(`radar-src-${frame(m).id}`);
    mgr.show(2);
    const drawn = () => {
      for (let i = 0; i < 3; i++) map.emit("idle");
    };
    drawn();
    expect(statuses.at(-1)).toEqual([true, true, true]);

    map.emit("movestart");
    await Promise.resolve();
    const vis = (suffix: string) => map.layers.find((l) => l.id.endsWith(suffix))!.paint["layout:visibility"];
    expect([vis("00"), vis("05"), vis("10")]).toEqual(["none", "none", "visible"]);
    expect(statuses.at(-1)).toEqual([false, false, true]);

    // Playback during the gesture swaps which frame is shown.
    mgr.show(1);
    expect([vis("05"), vis("10")]).toEqual(["visible", "none"]);

    map.emit("moveend");
    vi.advanceTimersByTime(600);
    drawn();
    expect([vis("00"), vis("05"), vis("10")]).toEqual(["visible", "visible", "visible"]);
    expect(statuses.at(-1)).toEqual([true, true, true]);
    mgr.destroy();
    vi.useRealTimers();
  });

  /** Future radar over [west, south, east, north]. */
  const picture = (lead: number, [w, s, e, n]: number[], url = `blob:${lead}`) => ({
    ...frame(30), id: `nowcast-10-${lead}`, tileUrl: "", forecast: true, nowcast: true, leadMinutes: lead,
    image: { url, coordinates: [[w!, n!], [e!, n!], [e!, s!], [w!, s!]] as PictureCorners },
  });
  /** What the map shows. */
  const over = (map: ReturnType<typeof mockMap>, [w, s, e, n]: number[], zoom = 6) => {
    map.getBounds = () => ({ getWest: () => w!, getSouth: () => s!, getEast: () => e!, getNorth: () => n! });
    map.getZoom = () => zoom;
  };
  const visibility = (map: ReturnType<typeof mockMap>, id: string) => map.layers.find((l) => l.id === `radar-lyr-${id}`)!.paint["layout:visibility"];

  it("keeps the newest scan loading beside a picture of the future, and doesn't count pictures the map has moved past", async () => {
    vi.useFakeTimers();
    const map = mockMap();
    over(map, [0, 0, 10, 10]);
    let status: BufferStatus | undefined;
    // Drawn with the next frame, as in a browser.
    const mgr = new RadarLayerManager(map, { schedule: (fn) => setTimeout(fn, 16), onStatus: (s) => (status = s) });
    const frames = [frame(0), frame(5), frame(10), picture(10, [-1, -1, 11, 11]), picture(20, [-1, -1, 11, 11])];
    for (const f of frames) map.loaded.add(`radar-src-${f.id}`);
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 50) {
        vi.advanceTimersByTime(50);
        map.emit("sourcedata");
      }
      vi.advanceTimersByTime(20);
    };
    mgr.sync(frames);
    mgr.show(3);
    pass(100);
    expect(status!.ready).toEqual([true, true, true, true, true]);
    map.emit("movestart");
    await Promise.resolve();
    // Known at once: the loop's clock mustn't step on to one that has just been let go.
    expect(status!.ready).toEqual([false, false, true, true, false]);
    expect(visibility(map, frame(10).id)).toBe("visible");
    expect(visibility(map, "nowcast-10-20")).toBe("none");
    over(map, [6, 0, 16, 10]);
    map.emit("moveend");
    pass(300);
    expect(status!.ready).toEqual([true, true, true, false, false]);
    // Made anew for where the map is now: the same frame, and its picture stays until the other one is in.
    const source = { ...(map.sources.get("radar-src-nowcast-10-10") as object), updateImage: vi.fn() };
    map.sources.set("radar-src-nowcast-10-10", source);
    const anew = [5, -1, 17, 11];
    mgr.sync([...frames.slice(0, 3), picture(10, anew, "blob:new"), picture(20, anew)]);
    expect(source.updateImage).toHaveBeenCalledWith({ url: "blob:new", coordinates: picture(10, anew).image.coordinates });
    expect(map.sources.get("radar-src-nowcast-10-10")).toBe(source);
    pass(50);
    expect(status!.ready).toEqual([true, true, true, true, true]);
    mgr.destroy();
    vi.useRealTimers();
  });

  it("lets a scan go only when the next one has faded in over it", async () => {
    vi.useFakeTimers();
    const map = mockMap();
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), crossfadeMs: 200 });
    mgr.sync([frame(0), frame(5)]);
    mgr.show(1);
    map.emit("movestart");
    await Promise.resolve();
    mgr.show(0);
    expect(visibility(map, frame(5).id)).toBe("visible");
    vi.advanceTimersByTime(210);
    expect(visibility(map, frame(5).id)).toBe("none");
    mgr.destroy();
    vi.useRealTimers();
  });

  it("keeps a frame that leaves the loop until the next one has faded in over it, if that one is there", () => {
    vi.useFakeTimers();
    const map = mockMap();
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), crossfadeMs: 200 });
    const paint = (m: number) => map.layers.find((l) => l.id.endsWith(frame(m).id))?.paint["raster-opacity"];
    const start = () => {
      mgr.sync([frame(0), frame(5)]);
      for (const m of [0, 5]) map.loaded.add(`radar-src-${frame(m).id}`);
      map.emit("sourcedata");
      mgr.show(1);
    };
    start();
    mgr.sync([frame(0)]);
    mgr.show(0);
    // Both fade, as between two steps of the loop: gone at once, it left an empty map for a moment.
    expect([paint(0), paint(5)]).toEqual([0.85, 0]);
    vi.advanceTimersByTime(210);
    expect(paint(5)).toBeUndefined();
    expect(map.sources.size).toBe(1);

    // It comes back before it's gone, and leaves again.
    start();
    mgr.sync([frame(0)]);
    mgr.sync([frame(0), frame(5)]);
    vi.advanceTimersByTime(210);
    expect(paint(5)).toBe(0);
    mgr.show(1);
    // The next one isn't there yet, or there's none: nothing old may stand under its time.
    mgr.sync([frame(0), frame(10)]);
    mgr.show(1);
    expect(paint(5)).toBeUndefined();
    mgr.sync([]);
    expect(map.layers).toHaveLength(0);
    start();
    mgr.sync([frame(0)]);
    mgr.show(-1);
    expect(paint(5)).toBeUndefined();
    start();
    mgr.sync([frame(0)]);
    mgr.destroy();
    expect(map.layers).toHaveLength(0);
    vi.useRealTimers();
  });

  it("goes on with every frame when the map only gets smaller", () => {
    vi.useFakeTimers({ now: 10_000 });
    const map = mockMap();
    over(map, [0, 0, 10, 10]);
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn() });
    const loop = [0, 5, 10, 15].map(frame);
    mgr.sync(loop);
    mgr.show(3);
    for (const f of loop) map.loaded.add(`radar-src-${f.id}`);
    const drawn = () => {
      for (let i = 0; i < 4; i++) map.emit("idle");
    };
    drawn();
    const hidden: string[] = [];
    const set = map.setLayoutProperty!;
    map.setLayoutProperty = (id, k, v) => (v === "none" && hidden.push(id), set(id, k, v));
    const resize = (box: number[], zoom?: number) => {
      over(map, box, zoom);
      for (const e of ["movestart", "resize", "moveend"]) map.emit(e);
      vi.advanceTimersByTime(1_000);
      drawn();
      return hidden.splice(0).length;
    };
    // A bar comes in over it: nothing new to show, so nothing is let go. Larger again, and closer, there is.
    expect(resize([0, 1, 10, 9])).toBe(0);
    expect(resize([0, 0, 10, 10])).toBe(3);
    expect(resize([2, 2, 8, 8], 7)).toBe(3);
    mgr.destroy();
    vi.useRealTimers();
  });

  it("fades the tiles in of the frame on screen while the map moves, never the loop's own steps", async () => {
    vi.useFakeTimers();
    const map = mockMap();
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn(), tileFadeMs: 220 });
    const fades = () => map.layers.filter((l) => l.paint["raster-fade-duration"]).map((l) => l.id.slice(-2));
    const loop = [0, 5, 10].map(frame);
    mgr.sync(loop);
    mgr.show(2);
    expect(fades()).toEqual(["10"]);
    for (const f of loop) map.loaded.add(`radar-src-${f.id}`);
    map.emit("sourcedata");
    mgr.show(0);
    mgr.show(1);
    expect(fades()).toEqual([]);
    map.emit("movestart");
    await Promise.resolve();
    expect(fades()).toEqual(["05"]);
    map.emit("moveend");
    vi.advanceTimersByTime(250);
    mgr.show(2);
    expect(fades()).toEqual([]);
    mgr.destroy();
    // Not asked for: as it was (reduced motion).
    const calm = mockMap();
    const still = new RadarLayerManager(calm, { schedule: (fn) => fn() });
    still.sync(loop);
    still.show(2);
    expect(calm.layers.every((l) => l.paint["raster-fade-duration"] === 0)).toBe(true);
    still.destroy();
    vi.useRealTimers();
  });

  /** A loop of six with the newest shown; `loaded`: how many are in. */
  const loading = (loaded: number) => {
    const map = mockMap();
    const mgr = new RadarLayerManager(map, { schedule: (fn) => fn() });
    const loop = [0, 5, 10, 15, 20, 25].map(frame);
    mgr.sync(loop);
    mgr.show(5);
    for (const f of loop.slice(6 - loaded)) {
      map.loaded.add(`radar-src-${f.id}`);
      map.emit("sourcedata");
    }
    for (let i = 0; i < loaded; i++) map.emit("idle");
    const visible = () => map.layers.filter((l) => l.paint["layout:visibility"] === "visible").length;
    /** A resize or a jump: the map says it started and ended in one go. */
    const at = (type?: "resize") => {
      map.emit("movestart");
      if (type) map.emit(type);
      map.emit("moveend");
    };
    return { map, mgr, visible, at };
  };

  it("doesn't wait after a move that is over at once", () => {
    vi.useFakeTimers({ now: 10_000 });
    const { mgr, visible, at } = loading(1);
    expect(visible()).toBe(2);
    // Another place: the newest scan and the next one, right away.
    at();
    expect(visible()).toBe(2);
    mgr.destroy();
    vi.useRealTimers();
  });

  it("loads the scan on screen first in a new size as well", () => {
    vi.useFakeTimers({ now: 10_000 });
    const { map, mgr, visible, at } = loading(6);
    expect(visible()).toBe(6);
    // A larger window: every scan needs pictures it doesn't have.
    map.loaded.clear();
    at("resize");
    expect(visible()).toBe(1);
    map.loaded.add(`radar-src-${frame(25).id}`);
    map.emit("sourcedata");
    expect(visible()).toBe(2);
    mgr.destroy();
    vi.useRealTimers();
  });

  it("waits for the end of a row of jumps (a map that follows another one)", async () => {
    vi.useFakeTimers({ now: 10_000 });
    const { map, mgr, visible, at } = loading(6);
    expect(visible()).toBe(6);
    for (let i = 0; i < 5; i++) {
      at();
      await Promise.resolve();
      vi.advanceTimersByTime(100);
      if (i) expect(visible()).toBe(1);
    }
    vi.advanceTimersByTime(600);
    for (let i = 0; i < 6; i++) map.emit("idle");
    expect(visible()).toBe(6);
    mgr.destroy();
    vi.useRealTimers();
  });
});

describe("siteProducts", () => {
  it("adds NOAA's super-res reflectivity and velocity to what IEM lists for a WSR-88D", () => {
    const codes = siteProducts("KTLX", ["N0S", "N0B"]);
    expect([...codes].sort()).toEqual(["N0B", "N0G", "N0S"]);
    expect(familiesAvailable(codes)).toEqual(["reflectivity", "velocity", "srv"]);
  });

  it("assumes IEM's usual pair until its list arrives, and adds nothing NOAA lacks", () => {
    expect([...siteProducts("TJUA", undefined)].sort()).toEqual(["N0B", "N0S"]);
    expect(familiesAvailable(siteProducts("TJUA", []))).toEqual(["reflectivity", "srv"]);
  });
});

describe("frameChoices", () => {
  it("offers only the loop lengths the device holds, and names the one a saved length comes to", () => {
    expect(frameChoices(12, 20)).toEqual({ value: 12, choices: [6, 12, 18, 20] });
    expect(frameChoices(24, 20)).toEqual({ value: 20, choices: [6, 12, 18, 20] });
    expect(frameChoices(24, 15)).toEqual({ value: 15, choices: [6, 12, 15] });
    expect(frameChoices(12, 12)).toEqual({ value: 12, choices: [6, 12] });
    expect(frameChoices(12, 8)).toEqual({ value: 8, choices: [6, 8] });
  });

  it("offers a length picked on a device that holds fewer, which is what plays here", () => {
    expect(frameChoices(15, 20)).toEqual({ value: 15, choices: [6, 12, 15, 18, 20] });
    expect(frameChoices(8, 20)).toEqual({ value: 8, choices: [6, 8, 12, 18, 20] });
    expect(frameChoices(8, 12)).toEqual({ value: 8, choices: [6, 8, 12] });
  });
});
