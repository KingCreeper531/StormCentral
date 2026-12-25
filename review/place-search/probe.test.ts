import { describe, expect, it } from "vitest";
import "../i18n/all";
import type { WeatherAlert } from "../api/types";
import { checkWarnings, type EngineIO } from "./engine";
import type { AppNotification, WatchConfig } from "./types";

const NOW = Date.parse("2026-05-20T21:00:00Z");
function alert(id: string, event: string, over: Partial<WeatherAlert> = {}): WeatherAlert {
  return { id, event, headline: `${event} issued`, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2026-05-20T20:50:00Z", effective: "2026-05-20T20:50:00Z", expires: "2026-05-20T21:45:00Z", ends: null, areaDesc: "Cleveland, OK", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#ff0000", rank: event.includes("Tornado") ? 90 : 50, motion: null, geometry: null, ...over };
}
type P = WatchConfig["places"][number];
function device() {
  const kv = new Map<string, string>();
  const screen = new Map<number, string>();
  const log: string[] = [];
  let now = NOW;
  let feed: (p: { lat: number; lon: number }) => WeatherAlert[] = () => [];
  const io: EngineIO = {
    now: () => now,
    fetchAlerts: async (lat, lon) => feed({ lat, lon }),
    fetchForecast: async () => { throw new Error(); },
    fetchAir: async () => { throw new Error(); },
    kvGet: (k) => kv.get(k) ?? null,
    kvSet: (k, v) => void kv.set(k, v),
    notify: (n) => void (screen.set(n.id, `${n.title} | ${n.body.slice(0, 40)}`), log.push(`SOUND ${n.title}`)),
    replace: (id, n) => void (screen.has(id) && (n ? screen.set(id, `${n.title} | ${n.body.slice(0, 40)}`) : (screen.delete(id), log.push("closed one")))),
    listAt: () => now,
  };
  return {
    kv, screen, log,
    set: (f: typeof feed) => void (feed = f),
    async check(places: P[], min = 1) {
      now += min * 60_000;
      await checkWarnings({ settings: { enabled: true, level: "warnings", watchCurrent: true }, places, rules: [], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: "sub250" } }, io);
      const out = { sounds: log.splice(0), screen: [...screen.values()] };
      return out;
    },
  };
}
const cur = (lat: number, lon: number): P => ({ id: "current", name: "Norman", lat, lon });
const home = (lat: number, lon: number): P => ({ id: "home", name: "Home", lat, lon });
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const FF = (act: string, end: string, over: Partial<WeatherAlert> = {}) => alert(`ff-${act}`, "Flash Flood Warning", { vtec: `/O.${act}.KOUN.FF.W.0062.260520T2050Z-260520T2145Z/`, expires: end, sent: act === "NEW" ? "2026-05-20T20:50:00Z" : "2026-05-20T21:05:00Z", ...over });

describe("probe", () => {
  it("A: saved by GPS, rounding to another cell; extended, then cancelled, then over", async () => {
    const gps = { lat: 35.22247, lon: -97.4392 };
    const d = device();
    d.set(() => [FF("NEW", "2026-05-20T21:45:00Z")]);
    console.log("A told", await d.check([cur(gps.lat, gps.lon)]));
    const both = [cur(gps.lat, gps.lon), home(r4(gps.lat), r4(gps.lon))];
    console.log("A saved", await d.check(both), d.kv.get("seen-alert-spots"));
    d.set(() => [FF("EXT", "2026-05-21T01:00:00Z")]);
    console.log("A extended", await d.check(both, 5));
    d.set(() => []);
    await d.check(both, 5); 
    console.log("A cancelled", await d.check(both, 5));
    console.log("A long past its end", await d.check(both, 6 * 60));
  });
  it("B: the same in one cell", async () => {
    const d = device();
    d.set(() => [FF("NEW", "2026-05-20T21:45:00Z")]);
    await d.check([cur(35.2221, -97.4391)]);
    const both = [cur(35.2221, -97.4391), home(35.2221, -97.4391)];
    await d.check(both);
    d.set(() => [FF("EXT", "2026-05-21T01:00:00Z")]);
    console.log("B extended", await d.check(both, 5));
    d.set(() => []);
    await d.check(both, 5);
    console.log("B cancelled", await d.check(both, 5));
  });
  it("C: told at My location, saved, driven off, gets worse: one id for two places?", async () => {
    const d = device();
    const T = (tags: string[]) => alert("t", "Tornado Warning", { vtec: "/O.NEW.KOUN.TO.W.0051.260520T2050Z-260520T2145Z/", tags });
    d.set(() => [T([])]);
    await d.check([cur(35.2221, -97.4391)]);
    await d.check([cur(35.2221, -97.4391), home(35.2221, -97.4391)]);
    const away = [cur(35.26, -97.4391), home(35.2221, -97.4391)];
    console.log("C away", await d.check(away));
    d.set(() => [T(["TORNADO EMERGENCY"])]);
    console.log("C worse", await d.check(away));
  });
  it("D: My location again, 150 m on; then the warning is cancelled", async () => {
    const d = device();
    const T = alert("t", "Tornado Warning", { vtec: "/O.NEW.KOUN.TO.W.0051.260520T2050Z-260520T2145Z/" });
    d.set(() => [T]);
    await d.check([cur(35.2221, -97.4391)]);
    d.set(() => []);
    await d.check([cur(35.22345, -97.4391)]);
    console.log("D cancelled", await d.check([cur(35.22345, -97.4391)], 5));
  });
  it("E: Home and My location 500 m apart both told; Home tapped; extended/cancelled", async () => {
    const d = device();
    d.set(() => [FF("NEW", "2026-05-20T21:45:00Z")]);
    const h = home(35.2201, -97.4351);
    console.log("E told", await d.check([cur(35.2201, -97.4405), h]));
    d.set(() => [FF("EXT", "2026-05-21T01:00:00Z")]);
    console.log("E Home tapped, extended", await d.check([cur(h.lat, h.lon), h], 5));
    d.set(() => []);
    await d.check([cur(h.lat, h.lon), h], 5);
    console.log("E cancelled", await d.check([cur(h.lat, h.lon), h], 5));
    console.log("E past", await d.check([cur(h.lat, h.lon), h], 400));
  });
});
