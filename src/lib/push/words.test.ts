import { expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import { EVENTS } from "../i18n/es/events";
import { DO_SO } from "../hurricane-says";
import { TOLD_TO } from "./message";
import { fillEs } from "../i18n/es/fill";

/** The device's time zone, wherever the tests run: not the place's. */
vi.hoisted(() => void (process.env.TZ = "UTC"));

const NOW = Date.parse("2026-05-20T21:00:00Z");
const alertOf = (event: string, tags: string[], description = "") =>
  ({ id: "a", event, tags, headline: "Something in English issued May 20", severity: "Severe", certainty: "Observed", urgency: "Immediate", sent: "2026-05-20T20:55:00Z", effective: "2026-05-20T20:55:00Z", onset: "2026-05-20T20:55:00Z", expires: "2026-05-20T21:45:00Z", ends: "2026-05-20T21:45:00Z", areaDesc: "Cleveland, OK", description, instruction: null, hazards: {}, color: "#888", rank: 1, motion: null, geometry: null, source: "nws" }) as unknown as WeatherAlert;

/** What the notifications take from the bulletin's own text (alerting/said.ts), for a place called Casa. */
const TEXTS = {
  what: "* WHAT...Dangerous conditions expected.",
  feet: "Peak Storm Surge Inundation: The potential for 8-12 feet above ground somewhere within surge prone areas",
  few: "Peak Storm Surge Inundation: The potential for up to 2 feet above ground somewhere within surge prone areas",
  ...Object.fromEntries(TOLD_TO.map((says, i) => [`tells ${i}`, `Peak Storm Surge Inundation: The potential for 8-12 feet above ground somewhere. ${says}`])),
  tornado: "* The tornado will be near...\n  Casa around 430 PM CDT.",
  storm: "* This storm will be near...\n  Casa around 430 PM CDT.",
};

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
      for (const beside of [[], [alertOf("Flash Flood Warning", [])], [alertOf("Tornado Warning", [])], [alertOf("Extreme Wind Warning", [])], [alertOf("Storm Surge Warning", [])]] as WeatherAlert[][]) {
        const a = alertOf(event, tags);
        const n = warningNotification({ a, event: event, level: 1 } as never, [a, ...beside], place, "home", NOW, config as never);
        all[`${event} ${name} ${beside[0]?.event ?? ""}`] = `${n.title} | ${n.body}`;
      }
  for (const event of Object.keys(EVENTS))
    for (const [name, text] of Object.entries(TEXTS)) {
      const a = alertOf(event, [], text);
      all[`${event}, ${name}`] = warningNotification({ a, event, level: 1 } as never, [a], place, "home", NOW, config as never).body;
    }
  return all;
}

it("has every word a push message needs: what the page says in Spanish, the service worker does", async () => {
  const [worker, page] = [await said(async () => (await import("./words")).WORDS), await said(async () => (await import("../i18n/es")).ES)];
  expect(Object.keys(worker).length).toBeGreaterThan(500);
  expect(worker).toEqual(page);
  // The sentences are really among them.
  const surge = DO_SO.map((_, i) => page[`Storm Surge Warning, tells ${i}`]!.replace(" Posible agua de 8 a 12 pies sobre el suelo cerca de la costa. Hasta las 4:45 p. m. CDT.", ""));
  expect(surge).toEqual(["Haz lo que digan las autoridades.", "Evacúa ahora si te lo indican.", "Refúgiate ahora: ya es tarde para evacuar.", "Quédate adentro, lejos de ventanas. Si entra agua, sube a otro piso.", "Refúgiate adentro, lejos de ventanas y del agua."]);
  expect(page["Storm Surge Warning, few"]).toContain("Posible agua de hasta 2 pies sobre el suelo cerca de la costa.");
  expect(page["Hurricane Warning plain Extreme Wind Warning"]).toContain("sube a otro piso");
  expect(page["Evacuation Immediate plain "]).toContain("Haz ya lo que digan las autoridades.");
  expect(page["Tornado Warning, tornado"]).toContain("Tornado hacia las 4:30 p. m. CDT cerca de Casa.");
  expect(page["Tornado Warning, storm"]).toContain("Tormenta hacia las 4:30 p. m. CDT cerca de Casa.");
  expect(page["Blizzard Warning, what"]).toContain("No conduzcas.");
  expect(page["Flash Flood Warning plain "]).toContain("Ve a un terreno más alto ahora.");
});
