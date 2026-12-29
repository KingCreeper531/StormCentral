import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { warningNotification } from "../alerting/engine";
import { widgetSnapshot } from "../alerting/widget";
import type { WatchConfig } from "../alerting/types";
import type { WeatherAlert } from "../api/types";
import { airName } from "../broadcast/model";
import { loadRivers } from "../flood-part";
import { alertRow, warningName } from "../opening";
import { alertName, nameInFull, tagsBeside } from "./alert-name";
import { nameAlone } from "./name-alone";
import "./all";
import { translator } from "./core";

const NOW = Date.parse("2026-05-20T21:00:00Z");
const alert = (event: string, tags: string[] = [], over: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: event, event, tags, headline: null, description: "", instruction: null, severity: "Severe", certainty: "", urgency: "", areaDesc: "Cleveland, OK", sender: "NWS Norman",
  sent: "2026-05-20T20:50:00Z", effective: "2026-05-20T20:50:00Z", onset: null, expires: "2026-05-20T21:45:00Z", ends: null, hazards: {}, color: "#f00", rank: 1, geometry: null, ...over,
} as WeatherAlert);
const canada = (event: string, severity: string) => alert(event, [], { source: "eccc", severity } as Partial<WeatherAlert>);

describe("the name of a warning", () => {
  const place = { id: "a", name: "Norman", lat: 35.22, lon: -97.44, enabled: true };
  /** What each place in the app that names it calls it, without what it says besides. */
  const names = (a: WeatherAlert, lang: "en" | "es") => {
    const t = translator(lang);
    const cfg = { lang, places: [place], settings: { level: "all" } } as unknown as WatchConfig;
    return [alertName(lang, a), warningName(a, t), airName(a, t), widgetSnapshot(place, "F", null, [a], NOW, null, lang).alert!.event, warningNotification({ a, event: a.id, level: 0 }, [a], place, "a", NOW, cfg).title.replace(": Norman", "")];
  };
  it.each([
    [alert("Flash Flood Warning", ["FLASH FLOOD EMERGENCY"]), "Flash Flood Emergency", "Emergencia de inundaciones repentinas"],
    [alert("Tornado Warning", ["TORNADO EMERGENCY", "OBSERVED"]), "Tornado Emergency", "Emergencia de tornado"],
    [alert("Tornado Warning", ["TORNADO EMERGENCY", "PDS"]), "Tornado Emergency", "Emergencia de tornado"],
    [alert("Flash Flood Warning", ["CONSIDERABLE"]), "Flash Flood Warning", "Aviso de inundaciones repentinas"],
    [alert("Tornado Warning", ["FLASH FLOOD EMERGENCY"]), "Tornado Warning", "Aviso de tornado"],
  ])("is the same everywhere", (a, en, es) => {
    expect(new Set(names(a, "en"))).toEqual(new Set([en]));
    expect(new Set(names(a, "es"))).toEqual(new Set([es]));
  });

  it("has a particularly dangerous situation beside it, or on the air in it", () => {
    const a = alert("Tornado Warning", ["PDS"]);
    expect([alertName("en", a), tagsBeside(a), airName(a, translator("en"))]).toEqual(["Tornado Warning", ["PDS"], "PDS Tornado Warning"]);
    // An emergency's name says more than "PDS", which its bulletin mostly says too.
    for (const tag of ["TORNADO EMERGENCY", "FLASH FLOOD EMERGENCY"]) expect(airName({ event: tag.startsWith("T") ? "Tornado Warning" : "Flash Flood Warning", tags: [tag, "PDS"] }, translator("en")).toUpperCase()).toBe(tag);
  });

  it("says a particularly dangerous situation in full on a line of its own, and not of an emergency", () => {
    const say = (lang: "en" | "es") => ({ t: translator(lang), units: "imperial", now: NOW, timeZone: "America/Chicago", h24: false }) as unknown as Parameters<typeof alertRow>[1];
    const of = (tags: string[], event = "Tornado Warning") => (["en", "es"] as const).map((lang) => alertRow(alert(event, tags), say(lang)).name);
    expect(of(["PDS"])).toEqual(["Tornado Warning: particularly dangerous situation", "Aviso de tornado: situación particularmente peligrosa"]);
    expect(of(["PDS"], "Tornado Watch")[0]).toBe("Tornado Watch: particularly dangerous situation");
    expect(of(["TORNADO EMERGENCY", "PDS"])).toEqual(["Tornado Emergency", "Emergencia de tornado"]);
    expect(of(["CONSIDERABLE"], "Flash Flood Warning")[0]).toBe("Flash Flood Warning");
    // The other emergency isn't in the name: then that stays unsaid no less.
    expect(of(["PDS", "FLASH FLOOD EMERGENCY"])[0]).toBe("Tornado Warning: particularly dangerous situation");
    expect(nameInFull(alert("Tornado Warning", ["PDS"]), translator("en"))).toBe(of(["PDS"])[0]);
  });

  it("is a river's flood by how bad it gets, and where, once the code that reads it is there", async () => {
    const say = { t: translator("en"), units: "imperial", now: NOW, timeZone: "America/New_York", h24: false } as unknown as Parameters<typeof alertRow>[1];
    const a = alert("Flood Warning", [], { description: "* WHAT...Major flooding is forecast.\n\n* WHERE...Passaic River at Pine Brook." });
    await loadRivers();
    for (const name of [alertRow(a, say).name, warningName(a, say.t)]) expect(name).toBe("Major flooding forecast: Passaic River at Pine Brook");
  });

  it("isn't said twice: the tags beside it leave out what it says", () => {
    expect(tagsBeside(alert("Tornado Warning", ["TORNADO EMERGENCY", "OBSERVED"]))).toEqual(["OBSERVED"]);
    expect(tagsBeside(alert("Tornado Warning", ["FLASH FLOOD EMERGENCY"]))).toEqual(["FLASH FLOOD EMERGENCY"]);
  });

  it("has Canada's color where nothing else says it", () => {
    const [en, es] = [translator("en"), translator("es")];
    const red = canada("Rainfall Warning", "Extreme");
    expect([nameAlone(red, en), airName(red, en), alertName("en", red)]).toEqual(["Red: Rainfall Warning", "Red: Rainfall Warning", "Rainfall Warning"]);
    expect(nameAlone(red, es)).toMatch(/^Rojo: Aviso de lluvia/);
    expect(widgetSnapshot(place, "C", null, [red], NOW, null, "en").alert!.event).toBe("Red: Rainfall Warning");
  });

  it("comes from here in every place that shows one: never from the event alone", () => {
    const files = ["src", "shorts"].flatMap((dir) => (readdirSync(dir, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|i18n/.test(f)).map((f) => `${dir}/${f}`));
    // A report's check keeps the name it was given, which is this one (server/report-evidence). Under a river's flood stands what the weather service calls it.
    const alone = files.filter((f) => !["src/lib/report-check-text.ts", "src/lib/flood-part.ts"].includes(f)).filter((f) => /eventName\([\w.]+, [\w.![\]]+\.event\)|\bt\([\w.]*(?:alert|\ba|warning)\.event\)|>\s*\{[\w.]*(?:alert|\ba|warning)\.event\}/.test(readFileSync(f, "utf8")));
    expect(files.length).toBeGreaterThan(500);
    expect(alone).toEqual([]);
  });
});
