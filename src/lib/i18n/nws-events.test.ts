import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HAZARD_COLORS, POLYGON_EVENTS } from "../alerts";
import "./all";
import { EVENTS } from "./es/events";
import { eventName } from "./nws-events";

describe("NWS event names in Spanish", () => {
  it("cover every storm-based warning the map draws", () => {
    expect(POLYGON_EVENTS.filter((e) => !EVENTS[e])).toEqual([]);
  });

  it("cover all that the weather service can send, by themselves: a closed browser and Android have no other words", () => {
    // api.weather.gov/alerts/types, December 2026, has "Test" besides.
    expect(Object.keys(HAZARD_COLORS).filter((e) => !EVENTS[e] && e !== "Test")).toEqual([]);
    expect(EVENTS["Tsunami Warning"]).toBe("Aviso de tsunami");
    expect(EVENTS["911 Telephone Outage"]).toBe("Falla del servicio telefónico 911");
  });

  it("have the rare ones too, a dam's break above all", () => {
    for (const e of ["Dam Break Emergency", "Child Abduction Emergency", "Blue Alert", "Low Water Advisory", "Thunderstorm Warning", "Hazardous Weather Outlook", "Hydrologic Outlook", "Short Term Forecast", "Administrative Message"]) expect(EVENTS[e], e).toBeTruthy();
  });

  it("are the same in the Android notifications", () => {
    const java = readFileSync("android/app/src/main/java/io/github/kingcreeper531/stormcentral/Lang.java", "utf8");
    const list = java.slice(java.indexOf("EVENTS = new HashMap"), java.indexOf("EVENTS.put"));
    const pairs = Object.fromEntries([...list.matchAll(/\{"([^"]+)", "([^"]+)"\}/g)].map((m) => [m[1], m[2]]));
    expect(pairs).toEqual(EVENTS);
  });

  it("has Environment Canada's too, all that it had out in December 2026 among them", () => {
    const names = ["Snowfall Warning", "Wind Warning", "Freezing Rain Warning", "Coastal Flooding Statement", "Storm Surge Statement", "Snow Squall Watch", "Fog Advisory", "Blowing Snow Advisory", "Les Suêtes Wind Warning", "Rainfall Warning", "Coastal Flooding Warning", "Wreckhouse Wind Warning", "Squall Warning", "Heat Warning", "Flash Freeze Warning", "Arctic Outflow Warning", "Special Air Quality Statement",
      // What its pages name besides (canada.ca, weather impact guides and marine warnings).
      "Cold Warning", "Freezing Drizzle Advisory", "Frost Advisory", "Dust Storm Advisory", "Air Quality Warning", "Hurricane Watch", "Tropical Storm Watch", "Squall Watch", "Weather Warning", "Cold-Air Waterspout Watch"];
    expect(names.filter((n) => eventName("es", n) === n)).toEqual([]);
    expect(eventName("es", "Rainfall Warning")).toBe("Aviso de lluvia intensa");
    expect(eventName("es", "Les Suêtes Wind Warning")).toBe("Aviso de viento Les Suêtes");
    expect(eventName("es", "Arctic Outflow Warning")).toBe("Aviso de aire ártico");
    expect(eventName("es", "Special Air Quality Statement")).toBe("Comunicado especial de calidad del aire");
  });

  it("stay as sent when unknown, and in English", () => {
    expect(eventName("es", "Something New Warning")).toBe("Something New Warning");
    expect(eventName("en", "Tornado Warning")).toBe("Tornado Warning");
    expect(eventName("es", "Tornado Warning")).toBe("Aviso de tornado");
  });
});
