import { afterEach, describe, expect, it } from "vitest";
import "../i18n/all";
import { normalizeAlert, type RawAlertFeature } from "../alerts";
import { warningNotification } from "./engine";
import { cutTo, isMilder } from "./said";
import checks from "./told-what-to-do-checks.json";
import type { WatchConfig } from "./types";

// Android: SaidTest.java.
const read = (properties: object) => normalizeAlert({ geometry: null, properties } as unknown as RawAlertFeature);

describe("what a warning's notification says first", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone == null) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  it.each(checks.says)("$name", ({ place, lat, lon, phone, at, properties, en, es, ...more }) => {
    process.env.TZ = phone;
    const a = read(properties);
    const listed = "beside" in more ? [a, read(more.beside as object)] : [a];
    const says = (lang: "en" | "es") => warningNotification({ a, event: "e", level: 1 }, listed, { id: "home", name: place, lat, lon }, "home", Date.parse(at), { lang, settings: {} } as unknown as WatchConfig).body;
    expect([says("en"), says("es")]).toEqual([en, es]);
  });
});

it.each(checks.milder)("one in place of a worse one: $name", ({ properties, told, quiet }) => {
  expect(isMilder(read(properties), Object.fromEntries(told.map((k) => [k, 1])), "home")).toBe(quiet);
});

it("cuts at the end of a sentence where there is one", () => {
  expect(cutTo("Short.", 20)).toBe("Short.");
  expect(cutTo("Heavy snow and wind until noon. More of it after that.", 40)).toBe("Heavy snow and wind until noon.");
  expect(cutTo("Snow. Then a very long sentence that goes on and on without end", 40)).toBe("Snow. Then a very long sentence that …");
});
