import type { Map as MlMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crossfadeFor, frameDelayMs } from "../radar/playback";
import { copySettled, holdMap } from "./held-map";

/** A map whose radar fades from scan to scan, and that only draws when something changes. */
function radarMap() {
  const fade = crossfadeFor(1, true);
  const listeners = new Set<() => void>();
  let scan = 1;
  let changed = -Infinity;
  let asked = false;
  /** What a look at the map shows: the scan before it until the fade is over. */
  const shows = () => (Date.now() - changed >= fade ? `scan ${scan}` : `between scan ${scan - 1} and ${scan}`);
  const frame = setInterval(() => {
    if (!asked && Date.now() - changed > fade + 16) return;
    asked = false;
    for (const f of [...listeners]) f();
  }, 16);
  const map = {
    on: (_: string, f: () => void) => listeners.add(f),
    off: (_: string, f: () => void) => listeners.delete(f),
    triggerRepaint: () => void (asked = true),
  } as unknown as Pick<MlMap, "on" | "off" | "triggerRepaint">;
  return { map, shows, listeners, next: () => ((scan += 1), (changed = Date.now())), pan: () => void (asked = true), end: () => clearInterval(frame) };
}

describe("the map of a picture that's held", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the scan its words name, also when it's held right as the loop goes to the next one", () => {
    // Every moment of a scan's time on screen, the loop going on underneath. The map draws every 16 ms.
    const stays = frameDelayMs(0, 12, 1);
    for (let at = 0; at < stays - 16; at += 25) {
      const m = radarMap();
      vi.advanceTimersByTime(2000);
      m.next();
      vi.advanceTimersByTime(at);
      let copied = "";
      const stop = copySettled(m.map, () => (copied = m.shows()), { moved: false });
      vi.advanceTimersByTime(stays - at);
      // The loop's next scan: the page says so before the map draws it.
      stop();
      m.next();
      vi.advanceTimersByTime(3000);
      m.end();
      expect(copied, `held ${at} ms after scan 2 came`).toBe("scan 2");
    }
  });
  it("stands still from then on, also with the loop paused", () => {
    const m = radarMap();
    vi.advanceTimersByTime(2000);
    let copies = 0;
    copySettled(m.map, () => (copies += 1), { moved: false });
    vi.advanceTimersByTime(1000);
    const before = copies;
    expect(before).toBeGreaterThan(0);
    m.pan();
    vi.advanceTimersByTime(1000);
    expect(copies).toBe(before);
    expect(m.listeners.size).toBe(0);
    m.end();
  });
  it("is copied once when the loop was faster than the map", () => {
    const m = radarMap();
    vi.advanceTimersByTime(2000);
    m.next();
    let copies = 0;
    copySettled(m.map, () => (copies += 1), { moved: true });
    vi.advanceTimersByTime(1000);
    expect(copies).toBe(1);
    m.end();
  });
  it("isn't copied again when the loop comes round to the held scan", () => {
    const m = radarMap();
    vi.advanceTimersByTime(2000);
    let copies = 0;
    const loopAt = holdMap(m.map, () => (copies += 1));
    let stop = loopAt(false);
    const loop = (moved: boolean, ms: number) => {
      stop?.();
      stop = loopAt(moved);
      m.next();
      vi.advanceTimersByTime(ms);
    };
    vi.advanceTimersByTime(600);
    const held = copies;
    expect(held).toBeGreaterThan(0);
    // Two rounds, the next scene being made ready on the map underneath.
    for (const moved of [true, false, true, false]) loop(moved, 2000);
    expect(copies).toBe(held);
    stop?.();
    m.end();
  });
  it("keeps what there was when the loop moved on in the middle of the fade", () => {
    const m = radarMap();
    vi.advanceTimersByTime(2000);
    m.next();
    let copied = "";
    const loopAt = holdMap(m.map, () => (copied = m.shows()));
    const stop = loopAt(false);
    vi.advanceTimersByTime(100);
    stop?.();
    expect(copied).not.toBe("");
    const kept = copied;
    for (const moved of [true, false]) {
      const stop = loopAt(moved);
      m.next();
      vi.advanceTimersByTime(2000);
      stop?.();
    }
    expect(copied).toBe(kept);
    m.end();
  });
  it("is still copied when the loop moved on before the map drew at all", () => {
    const m = radarMap();
    vi.advanceTimersByTime(2000);
    let copies = 0;
    const loopAt = holdMap(m.map, () => (copies += 1));
    // React starts an effect twice while developing: nothing was copied by the first.
    loopAt(false)?.();
    loopAt(true);
    vi.advanceTimersByTime(1000);
    expect(copies).toBe(1);
    loopAt(false);
    vi.advanceTimersByTime(1000);
    expect(copies).toBe(1);
    m.end();
  });
});
