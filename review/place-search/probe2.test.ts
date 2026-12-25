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

describe("probe2", () => {
  it("A2: saved by GPS, rounding to another cell; extended, then cancelled, then over", async () => {
    const gps = { lat: 35.22252, lon: -97.4392 };
    const d = device();
    d.set(() => [FF("NEW", "2026-05-20T21:45:00Z")]);
    console.log("A2 told", await d.check([cur(gps.lat, gps.lon)]));
    const both = [cur(gps.lat, gps.lon), home(r4(gps.lat), r4(gps.lon))];
    console.log("A2 saved", await d.check(both), d.kv.get("seen-alert-spots"));
    d.set(() => [FF("EXT", "2026-05-21T01:00:00Z")]);
    console.log("A2 extended", await d.check(both, 5));
    d.set(() => []);
    await d.check(both, 5);
    console.log("A2 cancelled", await d.check(both, 5));
    console.log("A2 long past its end", await d.check(both, 6 * 60));
  });
  it("A3: a tornado warning, saved from the search 200 m off, gone from the list, past its end", async () => {
    const d = device();
    d.set(() => [alert("t", "Tornado Warning", { vtec: "/O.NEW.KOUN.TO.W.0051.260520T2050Z-260520T2145Z/" })]);
    await d.check([cur(35.2221, -97.4391)]);
    const both = [cur(35.2221, -97.4391), home(35.2239, -97.4391)];
    console.log("A3 saved", await d.check(both));
    d.set(() => []);
    await d.check(both, 2);
    console.log("A3 cancelled", await d.check(both, 5));
    console.log("A3 past its end", await d.check(both, 60));
  });
  it("F: told by the version before, then updated; the warning is cancelled", async () => {
    const d = device();
    const h = home(35.2226, -97.4395);
    d.set(() => [FF("NEW", "2026-05-20T21:45:00Z")]);
    await d.check([h]);
    // as the version before noted it: its id can't be made here, so only what it does with the note
    d.kv.set("seen-alert-spots", JSON.stringify({ "2026.KOUN.FF.W.0062@home": "35.22,-97.44" }));
    d.set(() => []);
    const replaced: number[] = [];
    await d.check([h], 5);
    console.log("F cancelled", await d.check([h], 5), d.kv.get("seen-alert-missing"));
  });
  it("H: told 1.1 km from home over a county line; home; extended to the home county", async () => {
    const d = device();
    const h = home(35.2201, -97.4351);
    const W = (act: string) => alert(`hu-${act}`, "Hurricane Warning", { vtec: `/O.${act}.KOUN.HU.W.0001.260520T2100Z-260522T2200Z/`, expires: "2026-05-22T17:00:00-05:00" });
    d.set((p) => (p.lon < -97.44 ? [W("NEW")] : []));
    console.log("H told", await d.check([cur(35.2201, -97.4470), h]));
    console.log("H at home", await d.check([cur(h.lat, h.lon), h], 60));
    d.set(() => [W("EXA")]);
    console.log("H extended to home", await d.check([cur(h.lat, h.lon), h], 60));
  });
  it("I: My location goes 280 m / 320 m from Home and back", async () => {
    const d = device();
    const h = home(35.2201, -97.4351);
    d.set(() => [FF("NEW", "2026-05-20T23:45:00Z")]);
    for (const m of [280, 320, 280, 330, 290, 310]) console.log("I", m, (await d.check([cur(35.2201 + m / 111195, -97.4351), h], 5)));
  });
});
