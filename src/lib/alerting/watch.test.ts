import { describe, expect, it } from "vitest";
import type { AlertRule, WatchConfig } from "./types";
import { homePlace, roundKeys, watchedPlaces } from "./watch";

const HERE = { id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 };
const DENVER = { id: "d", name: "Denver, CO", lat: 39.74, lon: -104.99 };
const RULE: AlertRule = { id: "r", placeId: "current", metric: "temp", op: "below", value: 0, hours: 24, enabled: true };

const cfg = (settings: Partial<WatchConfig["settings"]> = {}, over: Partial<WatchConfig> = {}): WatchConfig => ({
  settings: { enabled: true, level: "warnings", watchCurrent: true, ...settings },
  places: [HERE, DENVER],
  rules: [],
  units: { temp: "F", wind: "mph" },
  drone: { altitudeM: 120, profileId: "mini" },
  community: { url: "https://example.test", username: null, muted: [] },
  ...over,
});

describe("watched places", () => {
  it("has the selected location only when asked, and once when it's saved too", () => {
    expect(watchedPlaces(cfg())).toEqual([HERE, DENVER]);
    expect(watchedPlaces(cfg({ watchCurrent: false }))).toEqual([DENVER]);
    const saved = { ...HERE, id: "n", lat: 35.223 };
    expect(watchedPlaces(cfg({}, { places: [HERE, DENVER, saved] }))).toEqual([DENVER, saved]);
    // The briefing is still for where you are.
    expect(homePlace(cfg({}, { places: [HERE, DENVER, saved] }))).toEqual(HERE);
  });

  it("takes the first saved place for the briefing when the selected one isn't watched", () => {
    expect(homePlace(cfg({ watchCurrent: false }))).toEqual(DENVER);
    expect(homePlace(cfg({ watchCurrent: false }, { places: [HERE] }))).toBeNull();
  });
});

describe("rounds of checks", () => {
  const changed = (a: WatchConfig, b: WatchConfig) => {
    const [x, y] = [roundKeys(a), roundKeys(b)];
    return (Object.keys(x) as (keyof typeof x)[]).filter((k) => x[k] !== y[k]);
  };

  it("runs a round at once when what it goes by changes, and no other", () => {
    expect(changed(cfg(), cfg({ lightning: { enabled: true, radiusKm: 16 } }))).toEqual(["extras"]);
    expect(changed(cfg(), cfg({ lightning: { enabled: false, radiusKm: 32 } }))).toEqual([]);
    expect(changed(cfg(), cfg({}, { rules: [RULE] }))).toEqual(["rules"]);
    expect(changed(cfg({ custom: false }), cfg({ custom: false }, { rules: [RULE] }))).toEqual([]);
    expect(changed(cfg({ custom: false }, { rules: [RULE] }), cfg({}, { rules: [RULE] }))).toEqual(["rules"]);
    expect(changed(cfg(), cfg({ level: "all" }))).toEqual(["warnings"]);
    expect(changed(cfg(), cfg({}, { places: [HERE] }))).toEqual(["warnings", "extras"]);
    expect(changed(cfg(), cfg({}, { community: { url: "https://example.test", username: "me", muted: [] } }))).toEqual(["extras"]);
    expect(changed(cfg(), cfg({}, { units: { temp: "C", wind: "kmh" } }))).toEqual([]);
  });
});
