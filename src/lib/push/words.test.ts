import { expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import { EVENTS } from "../i18n/es/events";
import { fillEs } from "../i18n/es/fill";

const NOW = Date.parse("2026-05-20T21:00:00Z");
const alertOf = (event: string, tags: string[]) =>
  ({ id: "a", event, tags, headline: "Something in English issued May 20", severity: "Severe", certainty: "Observed", urgency: "Immediate", sent: "2026-05-20T20:55:00Z", effective: "2026-05-20T20:55:00Z", onset: "2026-05-20T20:55:00Z", expires: "2026-05-20T21:45:00Z", ends: "2026-05-20T21:45:00Z", areaDesc: "Cleveland, OK", description: "", instruction: null, hazards: {}, color: "#888", rank: 1, motion: null, geometry: null, source: "nws" }) as unknown as WeatherAlert;

/** What the notification of each kind says in Spanish, with these words and no others. */
async function said(words: () => Promise<Record<string, string>>): Promise<Record<string, string>> {
  vi.resetModules();
  const { addWords } = await import("../i18n/core");
  addWords("es", await words(), fillEs);
  const { warningNotification } = await import("../alerting/engine");
  const place = { id: "home", name: "Casa", lat: 35.22, lon: -97.44 };
  const config = { settings: { enabled: true, level: "warnings", watchCurrent: false }, places: [place], units: { temp: "F", wind: "mph", distance: "mi" }, lang: "es" };
  const all: Record<string, string> = {};
  for (const event of Object.keys(EVENTS))
    for (const [name, tags] of Object.entries({ plain: [], pds: ["PDS"], worst: ["TORNADO EMERGENCY"], flood: ["FLASH FLOOD EMERGENCY"], wind: ["DESTRUCTIVE"] }))
      for (const beside of [[], [alertOf("Flash Flood Warning", [])], [alertOf("Tornado Warning", [])]] as WeatherAlert[][]) {
        const a = alertOf(event, tags);
        const n = warningNotification({ a, event: event, level: 1 } as never, [a, ...beside], place, "home", NOW, config as never);
        all[`${event} ${name} ${beside[0]?.event ?? ""}`] = `${n.title} | ${n.body}`;
      }
  return all;
}

it("has every word a push message needs: what the page says in Spanish, the service worker does", async () => {
  const [worker, page] = [await said(async () => (await import("./words")).WORDS), await said(async () => (await import("../i18n/es")).ES)];
  expect(Object.keys(worker).length).toBeGreaterThan(500);
  expect(worker).toEqual(page);
});
