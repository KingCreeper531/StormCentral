import { expect, it } from "vitest";
import { useAppStore } from "@/store/app-store";
import type { WeatherAlert } from "./api/types";
import { announceOver, type Held } from "./calm-words";
import { translator } from "./i18n/core";
import { loadWords } from "./i18n/words";

const NOW = Date.UTC(2026, 4, 1, 22);
const PLACE = { name: "Norman, OK", lat: 35.2, lon: -97.4 };
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const alert = (event: string, more: Partial<WeatherAlert> = {}) =>
  ({ id: event, event, tags: [], rank: 100, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), references: [], motion: null, geometry: null, ...more }) as unknown as WeatherAlert;
const say = (lang: "en" | "es" = "en", min = 0) => ({ t: translator(lang), units: useAppStore.getState().units, now: NOW + min * 60_000, timeZone: "America/Chicago" }) as Parameters<typeof announceOver>[4];
const tornado = alert("Tornado Warning");
const flood = alert("Flash Flood Warning");

it("says once that a warning is over", () => {
  const held: Held = new Map();
  expect(announceOver([tornado], true, held, PLACE, say())).toBeNull();
  expect(announceOver([], true, held, PLACE, say())).toBe("No longer in effect for Norman: Tornado Warning.");
  expect(announceOver([], true, held, PLACE, say())).toBeNull();
});

it("says so when its time is up, too", () => {
  const held: Held = new Map();
  announceOver([tornado], true, held, PLACE, say());
  expect(announceOver([tornado], true, held, PLACE, say("en", 31))).toContain("No longer in effect");
});

it("says nothing while nobody has answered, and nothing gets lost by it", () => {
  const held: Held = new Map();
  announceOver([tornado], true, held, PLACE, say());
  expect(announceOver([], false, held, PLACE, say())).toBeNull();
  expect(announceOver([tornado], true, held, PLACE, say())).toBeNull();
  expect(announceOver([], true, held, PLACE, say())).toContain("Tornado Warning");
});

it("never sounds as if it were over while another one holds", () => {
  const held: Held = new Map();
  announceOver([tornado, flood], true, held, PLACE, say());
  // The next tornado warning in the first one's place: the alarm says that, and nothing else is said.
  expect(announceOver([alert("Tornado Warning", { id: "next" }), flood], true, held, PLACE, say())).toBeNull();
  expect(announceOver([flood], true, held, PLACE, say())).toBe("No longer in effect for Norman: Tornado Warning. Still in effect: Flash Flood Warning.");
});

it("leaves out what was never said: a watch, and on a page of red ones an orange one", () => {
  const held: Held = new Map();
  announceOver([alert("Tornado Watch")], true, held, PLACE, say());
  expect(announceOver([], true, held, PLACE, say())).toBeNull();
  announceOver([flood], true, held, PLACE, say(), true);
  expect(announceOver([], true, held, PLACE, say(), true)).toBeNull();
});

it("says it in Spanish", async () => {
  await loadWords("es");
  const held: Held = new Map();
  announceOver([tornado, flood], true, held, PLACE, say("es"));
  expect(announceOver([flood], true, held, PLACE, say("es"))).toBe("Ya no vigente en Norman: Aviso de tornado. Sigue vigente: Aviso de inundaciones repentinas.");
});
