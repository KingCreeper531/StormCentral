import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POLYGON_EVENTS } from "../alerts";
import { eventName, TRANSLATED_EVENTS } from "./nws-events";

describe("NWS event names in Spanish", () => {
  it("cover every storm-based warning the map draws", () => {
    expect(POLYGON_EVENTS.filter((e) => !TRANSLATED_EVENTS[e])).toEqual([]);
  });

  it("are the same in the Android notifications", () => {
    const java = readFileSync("android/app/src/main/java/io/github/kingcreeper531/stormcentral/Lang.java", "utf8");
    const list = java.slice(java.indexOf("EVENTS = new HashMap"), java.indexOf("EVENTS.put"));
    const pairs = Object.fromEntries([...list.matchAll(/\{"([^"]+)", "([^"]+)"\}/g)].map((m) => [m[1], m[2]]));
    expect(pairs).toEqual(TRANSLATED_EVENTS);
  });

  it("stay as sent when unknown, and in English", () => {
    expect(eventName("es", "Something New Warning")).toBe("Something New Warning");
    expect(eventName("en", "Tornado Warning")).toBe("Tornado Warning");
  });
});
