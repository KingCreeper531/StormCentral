import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import vm from "node:vm";
import { transformSync } from "esbuild";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import checks from "../src/lib/alerting/reader-checks.json";
import { readAlerts, type RawAlertFeature } from "../src/lib/alerts";
import { ES, fillEs } from "../src/lib/i18n/es";
import { addWords, translator } from "../src/lib/i18n/core";
import { ask, EVERY_MS, forCounty, groups, floodMeans, isDue, nameOf, NotCovered, questions, radarPicture, stateNumber, untilOf, wordOf, type Answer } from "../src/lifeboat/ask";
import { LIFEBOAT } from "../src/lifeboat/words";
import { US_STATES } from "../src/lib/us-states";
import floods from "./lifeboat-floods.json";
// @ts-expect-error a script without types
import { lifeboat, PAGE } from "./build-lifeboat.mjs";

const NOW = Date.now();
const time = (min: number) => new Date(NOW + min * 60_000).toISOString();
const alert = (event: string, codes: { SAME?: string[]; UGC?: string[] } | null = { SAME: ["040027"], UGC: ["OKC027"] }) =>
  ({ id: event, geometry: null, properties: { id: event, event, areaDesc: "Cleveland, OK", severity: "Severe", sent: time(-5), effective: time(-5), expires: time(30), ends: time(30), description: "", instruction: null, ...(codes && { geocode: codes }) } }) as unknown as RawAlertFeature;
const spot = { lat: 35.22, lon: -97.44 };
let asked: string[] = [];
const says = (...answers: [number, unknown][]) => {
  asked = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const [status, body] = answers[Math.min(asked.push(url), answers.length) - 1]!;
    return Response.json(body, { status });
  });
};
afterEach(() => vi.unstubAllGlobals());

describe("the lifeboat page", () => {
  let made: { html: string; spanish: Record<string, string> };
  beforeAll(async () => void (made = await lifeboat()), 30_000);

  it("is up to date with the app's code for warnings and its words (npm run lifeboat)", () => {
    expect(readFileSync(PAGE, "utf8") === made.html, "website/lifeboat.html is an old one: npm run lifeboat").toBe(true);
  });

  it("is one small file that needs nobody but the weather service", () => {
    // (Half a KB of it reads a hurricane's bulletin: whether it still says to leave.)
    expect(gzipSync(made.html).length).toBeLessThan(38_000);
    expect(made.html).not.toMatch(/<script[^>]+src=|<link[^>]+stylesheet|@import/);
    const hosts = new Set([...made.html.matchAll(/https:\/\/([\w.-]+)/g)].map((m) => m[1]));
    expect([...hosts].sort()).toEqual(["api.weather.gov", "app.stormcentralwx.com", "forecast.weather.gov", "opengeo.ncep.noaa.gov", "radar.weather.gov", "www.weather.gov"]);
  });

  it("has nothing in its code that breaks an older phone's browser", () => {
    // Look-behind stops the whole script on iPhones before iOS 16.4.
    expect(made.html).not.toMatch(/\(\?<[=!]|\?\?=|\|\|=|\.replaceAll\(|\.at\(-|structuredClone|AbortSignal\.(timeout|any)|\.toSorted|\.findLast|Object\.hasOwn/);
  });

  it("finds what a flood's and an emergency's text says on a phone without matchAll, too (iOS 12)", async () => {
    const own = String.prototype.matchAll;
    const texts = ["", "aXbXc", "- At 4:30 AM EST Friday the stage was 20.0 feet. - At 5 AM EST Friday the stage was 21 feet.", "FLASH FLOOD EMERGENCY FOR HUNT... TORNADO EMERGENCY FOR MOORE"];
    const patterns = [/X/g, /(?:)/g, /At (\d+)(?::(\d\d))? AM/g, /(FLOOD|TORNADO) EMERGENCY/gi];
    const all = () => texts.map((s) => patterns.map((re) => [...s.matchAll(re)].map((m) => [m.index, ...m])));
    const right = all();
    try {
      // @ts-expect-error a phone that doesn't have it
      delete String.prototype.matchAll;
      vi.resetModules();
      await import("../src/lifeboat/old-phones");
      expect(String.prototype.matchAll).not.toBe(own);
      expect(all()).toEqual(right);
    } finally {
      Object.defineProperty(String.prototype, "matchAll", { configurable: true, writable: true, value: own });
    }
    // First of all: before the code that needs it.
    expect(readFileSync(path.resolve(import.meta.dirname, "../src/lifeboat/main.ts"), "utf8").match(/^import .*$/m)![0]).toBe('import "./old-phones";');
  });

  it("brings along the rest of what phones before 2019 lack", () => {
    expect(made.html).not.toMatch(/\bglobalThis\b/);
    const code = transformSync(readFileSync(path.resolve(import.meta.dirname, "../src/lifeboat/old-phones.ts"), "utf8"), { loader: "ts", format: "iife", target: "es2018" }).code;
    const use = `JSON.stringify([Object.fromEntries([["a", 1], ["b", [2]]]), [[1], [2, [3]], 4].flat(), [1, 2].flatMap((n, i) => (n > 1 ? [n, [i]] : []))])`;
    const old = vm.createContext({});
    vm.runInContext("delete Object.fromEntries; delete Array.prototype.flat; delete Array.prototype.flatMap;", old);
    expect(() => vm.runInContext(use, old)).toThrow();
    vm.runInContext(code, old);
    expect(vm.runInContext(use, old)).toBe(vm.runInNewContext(use));
  });

  it("has Spanish for all it says", () => {
    const main = readFileSync(path.resolve(import.meta.dirname, "../src/lifeboat/main.ts"), "utf8") + readFileSync(path.resolve(import.meta.dirname, "../src/lifeboat/page.html"), "utf8").replaceAll('data-t="', 't("');
    const said = [...main.matchAll(/\bt\("([^"]+)"/g)].map((m) => m[1]!).concat([...main.matchAll(/[?:] "([A-Z][^"]+ [^"]+)"/g)].map((m) => m[1]!));
    expect(said.length).toBeGreaterThan(30);
    expect(said.filter((en) => !made.spanish[en])).toEqual([]);
    // The app's word where it has one.
    for (const [en, es] of Object.entries(LIFEBOAT)) if (ES[en]) expect(es, en).toBe(ES[en]);
    for (const event of ["Tornado Warning", "Flash Flood Warning", "Take cover now"]) expect(made.spanish[event]).toBeTruthy();
  });

  it("may ask the weather service and for the position, by the headers of its host", () => {
    const own = readFileSync(path.resolve(import.meta.dirname, "../website/_headers"), "utf8").split("\n/lifeboat\n")[1]!;
    // Without these two lines Cloudflare sends both rules, and the browser goes by the stricter one.
    for (const name of ["Content-Security-Policy", "Permissions-Policy"]) expect(own.indexOf(`  ! ${name}\n`)).toBeGreaterThanOrEqual(0);
    expect(own).toMatch(/connect-src https:\/\/api\.weather\.gov https:\/\/app\.stormcentralwx\.com;/);
    expect(own).toContain("img-src 'self' https://opengeo.ncep.noaa.gov;");
    expect(own).toContain("geolocation=(self)");
  });
});

describe("what it asks", () => {
  it("reads the weather service's messages as the app has to, with fields missing or of another kind too", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-05-20T22:10:00Z"), toFake: ["Date"] });
    try {
      for (const c of checks.cases as unknown as { name: string; set: Record<string, unknown>; event?: string; cancelled?: boolean; unreadable?: boolean }[]) {
        const f = JSON.parse(JSON.stringify(checks.base)) as { properties: Record<string, Record<string, unknown>> };
        for (const [field, value] of Object.entries(c.set)) {
          const [name, inner] = field.startsWith("parameters.") ? ["parameters", field.slice(11)] : [field, null];
          const [on, key] = (inner ? [f.properties[name], inner] : [f.properties, name]) as [Record<string, unknown>, string];
          if (value === "(gone)") delete on[key];
          else on[key] = value;
        }
        for (const where of [spot, { county: "OKC027", name: "Cleveland" }]) {
          says([200, { features: [f] }]);
          const got = await ask(where);
          expect([got.alerts.map((a) => a.event), got.unread], c.name).toEqual([c.unreadable || c.cancelled ? [] : [c.event], c.unreadable ? 1 : 0]);
          if (c.unreadable) expect(wordOf(got, 0, Date.now())).toBe("partly");
        }
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks in plainer words when its question is refused, and takes it for a place abroad only then", async () => {
    says([400, {}], [200, { features: [] }]);
    expect((await ask(spot)).alerts).toEqual([]);
    expect(asked).toEqual(questions(spot));
    says([400, {}]);
    await expect(ask({ lat: 51.5, lon: -0.12 })).rejects.toBeInstanceOf(NotCovered);
    await expect(ask({ lat: 45.42, lon: -75.7 })).rejects.toBeInstanceOf(NotCovered);
    // Refused in New Jersey, on the Gulf or in Hawaii, it's a failure: there may be a warning.
    for (const [lat, lon] of [[40.86, -74.34], [28.5, -90], [21.3, -157.86]] as const) await expect(ask({ lat, lon })).rejects.not.toBeInstanceOf(NotCovered);
    await expect(ask({ county: "OKC027", name: "Cleveland" })).rejects.not.toBeInstanceOf(NotCovered);
  });

  it("never makes an empty list of an answer that isn't one", async () => {
    for (const answer of [[500, {}], [200, {}], [200, { features: null }], [200, null], [200, []]] as [number, unknown][]) {
      says(answer);
      await expect(ask(spot), JSON.stringify(answer)).rejects.toThrow();
    }
    says([200, { features: [], pagination: { next: "https://api.weather.gov/x" } }]);
    expect((await ask(spot)).unread).toBe(1);
  });

  it("puts the most dangerous first", async () => {
    says([200, { features: ["Wind Advisory", "Severe Thunderstorm Warning", "Tornado Watch", "Tornado Warning"].map((e) => alert(e)) }]);
    expect((await ask(spot)).alerts.map((a) => a.event).slice(0, 2)).toEqual(["Tornado Warning", "Severe Thunderstorm Warning"]);
  });

  it("finds a county's alerts by either of its codes, and keeps one without any", () => {
    const zones = alert("Wind Advisory", { SAME: ["040027", "040109"], UGC: ["OKZ029"] });
    const part = alert("Tornado Warning", { SAME: ["140027"] });
    const code = alert("Flood Warning", { UGC: ["OKC027"] });
    const none = alert("Special Weather Statement", null);
    const other = alert("Severe Thunderstorm Warning", { SAME: ["040109"], UGC: ["OKC109"] });
    expect(forCounty([zones, part, code, none, other], "OKC027")).toEqual([zones, part, code, none]);
    // Only a forecast zone, which may lie in the county.
    const zone = alert("Wind Advisory", { UGC: ["NJZ008"] });
    expect(forCounty([zone, other], "NJC027")).toEqual([zone]);
    for (const state of Object.keys(US_STATES)) expect(stateNumber(state), state).toMatch(/^\d\d$/);
    expect([stateNumber("AL"), stateNumber("AK"), stateNumber("OK"), stateNumber("PR")]).toEqual(["01", "02", "40", "72"]);
  });

  it("knows where NOAA has a radar picture", () => {
    const area = (lat: number, lon: number) => /,(\w+):\1_bref_qcd,/.exec(radarPicture(lat, lon, 400, 300) ?? "")?.[1];
    expect([area(35, -97), area(61, -150), area(21, -157), area(18.2, -66), area(13.4, 144.8), area(-14, -170)]).toEqual(["conus", "alaska", "hawaii", "carib", "guam", undefined]);
  });
});

describe("what it says", () => {
  const answer = (o: Partial<Answer> = {}): Answer => ({ alerts: [], unread: 0, at: NOW, ...o });
  const warned = () => readAlerts([alert("Tornado Warning")], NOW).alerts;

  it("says none only from a recent list that was read whole", () => {
    expect(wordOf(answer(), 0, NOW + 60_000)).toBe("none");
    expect(wordOf(answer(), 1, NOW + 60_000)).toBe("none");
    expect(wordOf(answer(), 2, NOW + 151_000)).toBe("old");
    expect(wordOf(answer({ unread: 1 }), 0, NOW)).toBe("partly");
    expect(wordOf(null, 0, NOW)).toBe("asking");
    expect(wordOf(null, 1, NOW)).toBe("unknown");
    expect(wordOf(null, 1, NOW, true)).toBe("abroad");
    // The clock was put back: how old the list is isn't known.
    expect(wordOf(answer(), 0, NOW - 3_600_000)).toBe("old");
  });

  it("says that there's a warning, and when the list with it is old", () => {
    expect(wordOf(answer({ alerts: warned() }), 0, NOW)).toBe("warned");
    expect(wordOf(answer({ alerts: warned() }), 3, NOW + 200_000)).toBe("old");
    // A watch alone is no warning, as in the app.
    expect(wordOf(answer({ alerts: readAlerts([alert("Tornado Watch")], NOW).alerts }), 0, NOW)).toBe("none");
  });

  it("doesn't call the end of a flood's message the end of the flood", () => {
    const flood = alert("Flood Warning") as unknown as { properties: Record<string, unknown> };
    Object.assign(flood.properties, { ends: null, headline: "Flood Warning issued by NWS Mount Holly NJ", parameters: { VTEC: ["/O.CON.KPHI.FL.W.0015.000000T0000Z-000000T0000Z/"] } });
    const until = (f: unknown) => untilOf(readAlerts([f as RawAlertFeature], NOW).alerts[0]!, "America/New_York" as never, NOW, translator("en"));
    expect(until(flood)).toBe("until further notice");
    // Half an hour before midnight in New York the end is on another day, and then the day is named: "until Tue 12:10 AM EST".
    expect(until(alert("Tornado Warning"))).toMatch(/^until (?:[A-Z][a-z]{2} )?\d/);
    const later = alert("Winter Storm Warning") as unknown as { properties: Record<string, unknown> };
    Object.assign(later.properties, { onset: time(20) });
    expect(until(later)).toMatch(/^from .+ until /);
  });

  it("says of real floods how long they last, and never puts them under \"Also out\"", () => {
    // Morris County, New Jersey, on December 25, 2026. All three messages run out that evening; none of the floods does.
    const now = Date.parse("2026-12-25T11:30:00Z");
    const { alerts } = readAlerts(floods as unknown as RawAlertFeature[], now);
    expect(forCounty(floods, "NJC027")).toHaveLength(3);
    addWords("es", ES, fillEs);
    const said = (lang: "en" | "es") => alerts.map((a) => untilOf(a, "America/New_York" as never, now, translator(lang)));
    expect(said("en")).toEqual(["until Sat 10:00 AM EST", "until further notice", "from 7:00 AM EST until Sun 10:00 PM EST"]);
    expect(said("es")[1]).toBe("hasta nuevo aviso");
    // Each by its river, not three times the same.
    const names = (lang: "en" | "es") => alerts.map((a) => nameOf(a, translator(lang)));
    expect(names("en")).toEqual(["Major flooding forecast: Pompton River at Pompton Plains", "Moderate flooding now: Rockaway River", "Minor flooding now: Passaic River at Millington"]);
    expect(names("es")[0]).toMatch(/Pompton River.*Pompton Plains$/);
    expect(floodMeans(alerts[0]!, now, translator("en"))).toBe("Flood Warning. Highest this morning. It's flooding already. Many buildings and roads can be under water.");
    expect(floodMeans(alerts[0]!, now, translator("es"))).toMatch(/^Aviso de inundación\. .+/);
    expect(floodMeans(readAlerts([alert("Tornado Warning")], NOW).alerts[0]!, NOW, translator("en"))).toBe("");
    const all = [...alerts, ...readAlerts([alert("Tornado Warning"), alert("Wind Advisory")], NOW).alerts];
    const { slabs, warnings, others } = groups(all);
    expect([slabs, warnings, others].map((g) => g.map((a) => a.event))).toEqual([["Tornado Warning"], Array(3).fill("Flood Warning"), ["Wind Advisory"]]);
  });

  it("calls an emergency by its name", () => {
    addWords("es", ES, fillEs);
    const said = (event: string, description: string, parameters: object) => {
      const f = alert(event) as unknown as { properties: Record<string, unknown> };
      Object.assign(f.properties, { description, parameters });
      const [a] = readAlerts([f as unknown as RawAlertFeature], NOW).alerts;
      return [nameOf(a!, translator("en")), nameOf(a!, translator("es"))];
    };
    const flood = "This is a FLASH FLOOD EMERGENCY for Norman. This is a PARTICULARLY DANGEROUS SITUATION. SEEK HIGHER GROUND NOW!";
    expect(said("Flash Flood Warning", flood, { flashFloodDamageThreat: ["CATASTROPHIC"] })).toEqual(["Flash Flood Emergency", "Emergencia de inundaciones repentinas"]);
    // Without the tag its words say it.
    expect(said("Flash Flood Warning", flood, {})[0]).toBe("Flash Flood Emergency");
    expect(said("Tornado Warning", "...TORNADO EMERGENCY for Norman...", { tornadoDamageThreat: ["CATASTROPHIC"] })).toEqual(["Tornado Emergency", "Emergencia de tornado"]);
    expect(said("Tornado Warning", "A tornado is possible.", {})).toEqual(["Tornado Warning", "Aviso de tornado"]);
  });

  it("asks every minute, and also when the clock was put back", () => {
    expect([isDue(NOW + EVERY_MS, NOW), isDue(NOW, NOW), isDue(NOW + EVERY_MS, NOW - 3_600_000)]).toEqual([false, true, true]);
  });
});
