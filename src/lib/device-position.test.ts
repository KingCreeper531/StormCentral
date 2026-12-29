import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRESH_MS, isUsableFix } from "./device-position";
import { betterFix, getFreshPosition, NO_FIX_ON_LINUX, PositionError } from "./fresh-position";

const NOW = 1_800_000_000_000;

function fix(lat: number, ageMs: number, accuracy: number): GeolocationPosition {
  return { timestamp: NOW - ageMs, coords: { latitude: lat, longitude: -76.9, accuracy } } as unknown as GeolocationPosition;
}

/** A fake Geolocation whose watch is driven by the test. */
function fakeGeo() {
  let onFix: PositionCallback | null = null;
  let onErr: PositionErrorCallback | null = null;
  const geo = {
    options: null as PositionOptions | null,
    cleared: [] as number[],
    watchPosition(ok: PositionCallback, err?: PositionErrorCallback | null, opts?: PositionOptions) {
      onFix = ok;
      onErr = err ?? null;
      geo.options = opts ?? null;
      return 7;
    },
    clearWatch(id: number) {
      geo.cleared.push(id);
    },
    getCurrentPosition() {},
    emit: (p: GeolocationPosition) => onFix?.(p),
    fail: (code: number) => onErr?.({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: "" } as GeolocationPositionError),
  };
  return geo;
}

describe("isUsableFix", () => {
  it("rejects stale or vague fixes", () => {
    expect(isUsableFix(fix(42.6, 10_000, 30), NOW)).toBe(true);
    expect(isUsableFix(fix(42.6, FRESH_MS + 1, 30), NOW)).toBe(false);
    expect(isUsableFix(fix(42.6, 0, 25_000), NOW)).toBe(false);
    expect(isUsableFix(fix(42.6, 0, NaN), NOW)).toBe(false);
  });
  it("treats a timestamp slightly ahead of the clock as fresh", () => {
    expect(isUsableFix(fix(42.6, -5_000, 30), NOW)).toBe(true);
  });
});

describe("betterFix", () => {
  it("prefers usable, then tighter", () => {
    const stale = fix(41.4, 3 * 3_600_000, 15);
    const fresh = fix(42.6, 5_000, 900);
    expect(betterFix(stale, fresh, NOW)).toBe(fresh);
    expect(betterFix(fresh, stale, NOW)).toBe(fresh);
    const tight = fix(42.6, 5_000, 20);
    expect(betterFix(fresh, tight, NOW)).toBe(tight);
  });
});

describe("getFreshPosition", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks for GPS and skips the replayed last-known fix", async () => {
    const geo = fakeGeo();
    const p = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW });
    expect(geo.options).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
    geo.emit(fix(41.4, 3 * 3_600_000, 15)); // hours old, somewhere else
    const good = fix(42.6, 1_000, 12);
    geo.emit(good);
    await expect(p).resolves.toBe(good);
    expect(geo.cleared).toEqual([7]);
  });

  it("settles for the best fresh fix when time runs out", async () => {
    const geo = fakeGeo();
    const p = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW, timeoutMs: 1_000 });
    const rough = fix(42.6, 2_000, 1_500);
    geo.emit(rough);
    geo.emit(fix(42.6, 2_000, 3_000));
    vi.advanceTimersByTime(1_000);
    await expect(p).resolves.toBe(rough);
  });

  it("never returns a stale fix", async () => {
    const geo = fakeGeo();
    const p = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW, timeoutMs: 1_000 });
    geo.emit(fix(41.4, 3 * 3_600_000, 15));
    geo.fail(3);
    vi.advanceTimersByTime(1_000);
    await expect(p).rejects.toBeInstanceOf(PositionError);
  });

  it("stops at once when permission is denied", async () => {
    const geo = fakeGeo();
    const p = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW });
    geo.fail(1);
    await expect(p).rejects.toMatchObject({ denied: true, message: "Location permission denied" });
  });

  it("quick: takes a rough fix a moment later, or a town-sized one at once", async () => {
    const geo = fakeGeo();
    const p = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW, quick: true });
    vi.advanceTimersByTime(60_000); // reading the browser's question
    const rough = fix(42.6, 0, 8_000);
    geo.emit(rough);
    vi.advanceTimersByTime(1_500);
    await expect(p).resolves.toBe(rough);
    const next = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW, quick: true });
    const town = fix(42.6, 0, 1_800);
    geo.emit(town);
    await expect(next).resolves.toBe(town);
  });

  it("quick: gives up on a device that only knows about where it is, unless something better follows", async () => {
    vi.setSystemTime(NOW);
    const geo = fakeGeo();
    const p = getFreshPosition(geo as unknown as Geolocation, { quick: true });
    geo.emit(fix(42.6, 0, 25_000));
    vi.advanceTimersByTime(5_000);
    geo.emit(fix(42.6, -5_000, 25_000));
    vi.advanceTimersByTime(3_000);
    await expect(p).rejects.toMatchObject({ denied: false });
    vi.setSystemTime(NOW);
    const next = getFreshPosition(geo as unknown as Geolocation, { quick: true });
    geo.emit(fix(42.6, 0, 25_000));
    vi.advanceTimersByTime(2_000);
    const rough = fix(42.6, 0, 8_000);
    geo.emit(rough);
    vi.advanceTimersByTime(1_200);
    await expect(next).resolves.toBe(rough);
  });

  it("quick: gives up soon when the device can't tell where it is", async () => {
    const geo = fakeGeo();
    const p = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW, quick: true });
    geo.fail(2);
    vi.advanceTimersByTime(3_000);
    await expect(p).rejects.toBeInstanceOf(PositionError);
    const next = getFreshPosition(geo as unknown as Geolocation, { now: () => NOW, quick: true });
    geo.fail(3);
    vi.advanceTimersByTime(0);
    await expect(next).rejects.toBeInstanceOf(PositionError);
  });
});

it("says at once that the Linux app can't tell, and still takes a fix if one is there", async () => {
  const nothing = fakeGeo();
  const asked = getFreshPosition(nothing as unknown as Geolocation, { final: true, now: () => NOW });
  nothing.fail(2);
  await expect(asked).rejects.toThrow(NO_FIX_ON_LINUX);
  expect(nothing.cleared).toEqual([7]);
  const some = fakeGeo();
  const got = getFreshPosition(some as unknown as Geolocation, { final: true, now: () => NOW });
  some.emit(fix(42.6, 0, 30));
  await expect(got).resolves.toMatchObject({ coords: { latitude: 42.6 } });
});
