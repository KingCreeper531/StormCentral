import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canadaLate, lastCanadaCheck } from "@/lib/alerting/canada-check";
import { getJson, HttpError } from "@/lib/api/http";
import { alertsAt } from "@/lib/feeds/canada-alerts";
import type { EcccFeature } from "@/lib/feeds/canada-list";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { checkWarnings } from "@/lib/alerting/engine";
import type { WatchConfig } from "@/lib/alerting/types";
import { pageIO } from "./alert-checks";

vi.mock("@/lib/api/http", async (real) => ({ ...(await real<typeof import("@/lib/api/http")>()), getJson: vi.fn() }));

const NOW = Date.UTC(2026, 11, 24, 4);
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
/** One for a whole county: it comes without an outline, and the national list doesn't have it. */
const warning = { id: "w", event: "Tornado Warning", tags: [], description: "", sent: at(-5), expires: at(40), ends: at(40), areaDesc: "Cleveland, OK", geometry: null, rank: 90, vtec: "/O.NEW.KOUN.TO.W.0062.261224T0355Z-261224T0440Z/" } as unknown as WeatherAlert;
const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false }, places: [{ id: "home", name: "Norman, OK", lat: 35.22, lon: -97.44 }], rules: [], units: {} } as unknown as WatchConfig;
const round = (min: number, answer: Partial<AlertsResponse>) => {
  vi.setSystemTime(NOW + min * 60_000);
  vi.mocked(getJson).mockResolvedValueOnce({ alerts: [], updated: at(min), listChanged: at(min), ...answer });
  return checkWarnings(cfg, pageIO);
};

const showing = new Set<string>();
const says: string[] = [];
beforeEach(() => {
  says.length = 0;
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  class Note {
    static permission = "granted";
    body: string;
    constructor(public title: string, o: { body: string }) {
      this.body = o.body;
      showing.add(title);
      says.push(`${title} ${o.body}`);
    }
    close() {
      showing.delete(this.title);
    }
  }
  vi.stubGlobal("window", { Notification: Note });
  vi.stubGlobal("Notification", Note);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("takes a warning's notification down by the place's own list, never by the national one standing in for it", async () => {
  await round(0, { alerts: [warning] });
  expect([...showing]).toEqual(["Tornado Warning: Norman, OK"]);
  await round(2, { partial: true });
  expect([...showing]).toEqual(["Tornado Warning: Norman, OK"]);
  await round(4, {});
  expect([...showing]).toEqual(["Tornado Warning: Norman, OK"]);
  await round(6, {});
  expect([...showing]).toEqual([]);
});

it("doesn't turn an emergency back into a warning by an older list, whole or only the national one", async () => {
  const message = (id: string, min: number, over: Partial<WeatherAlert>) => ({ ...warning, id, sent: at(min), vtec: "/O.CON.KOUN.TO.W.0063.000000T0000Z-261224T0440Z/", ...over }) as WeatherAlert;
  const first = message("e1", 10, {});
  const emergency = message("e2", 20, { tags: ["TORNADO EMERGENCY"], expires: at(70), ends: at(70) });
  await round(10, { alerts: [first] });
  await round(20, { alerts: [emergency] });
  const told = says.length;
  await round(22, { alerts: [first], listChanged: at(12), old: 480 });
  await round(24, { alerts: [first], listChanged: at(13), partial: true });
  expect(says.slice(told)).toEqual([]);
  // A newer one does.
  await round(26, { alerts: [message("e3", 25, { expires: at(75), ends: at(75) })] });
  expect(says).toHaveLength(told + 1);
  expect(says.at(-1)).toMatch(/^Tornado Warning: Norman, OK /);
});

it("changes a notification's words only by a list from after it, also by one that may lack some", async () => {
  const id = (await round(0, { alerts: [warning] })).sent[0]!.id;
  const words = { id, title: "Tornado Warning: Norman, OK", body: "Older words.", kind: "warning" as const };
  const by = async (min: number, more: Partial<AlertsResponse>) => {
    await round(min, { alerts: [warning], ...more });
    says.length = 0;
    await pageIO.replace!(id, words, cfg.places[0]!);
    return says.length;
  };
  expect(await by(10, { listChanged: at(-3), partial: true })).toBe(0);
  expect(await by(12, { listChanged: at(-3), unread: 1 })).toBe(0);
  expect(await by(14, { listChanged: at(13), partial: true })).toBe(1);
});

/** One entry of Environment Canada's, of an evening in December 2026, and rounds of checks at its place with what our server makes of it. */
function inCanada(key: string, name: string, more: Partial<WatchConfig["settings"]> = {}) {
  const { at: [lat, lon], after } = (JSON.parse(readFileSync(join(__dirname, "../../lib/feeds/__fixtures__/canada-alerts.json"), "utf8")) as { alerts: Record<string, { at: [number, number]; after: EcccFeature }> }).alerts[key]!;
  const place = { ...cfg, settings: { ...cfg.settings, ...more }, places: [{ id: "ca", name, lat, lon }] } as WatchConfig;
  const asked: string[] = [];
  /** `us`: how the National Weather Service answers. `canada`: the entry's changes, null once it's gone, or an error. */
  const check = (min: number, canada: Partial<EcccFeature["properties"]> | null | Error, answer: Partial<AlertsResponse> = {}, us: Error | AlertsResponse = new HttpError("Not covered", 400)) => {
    const now = NOW + 4 * 3_600_000 + min * 60_000;
    vi.setSystemTime(now);
    vi.mocked(getJson).mockImplementation(async (url: string) => {
      asked.push(url.split("?")[0]!);
      const said = url.startsWith("/api/alerts?") ? us : canada instanceof Error ? canada : null;
      if (said instanceof Error) throw said;
      if (said) return said;
      const lang = url.includes("lang=fr") ? "fr" : "en";
      const features = canada ? [{ ...after, properties: { ...after.properties, ...(canada as object) } }] : [];
      const asOf = new Date(now).toISOString();
      return { alerts: alertsAt({ features, asOf, partial: false, unread: 0 }, { lat, lon }, lang, now), updated: asOf, listChanged: asOf, ...answer };
    });
    return checkWarnings(place, pageIO);
  };
  return { check, asked };
}

it("tells of one of Canada's warnings once, however often it's published anew, and takes it down when it's over", async () => {
  const { check, asked } = inCanada("rain", "Baie-Saint-Paul");
  const told = async (...of: Parameters<typeof check>) => (await check(...of)).sent.map((n) => n.title);
  expect(await told(0, {})).toEqual(["Rainfall warning: Baie-Saint-Paul"]);
  expect(await told(2, { publication_datetime: "2026-12-24T08:01:00Z", alert_text_en: "Rain goes on.\n\nMore." })).toEqual([]);
  // Marked as ended: it's no longer in what the server says of the place.
  expect([...showing]).toContain("Rainfall warning: Baie-Saint-Paul");
  expect(await told(4, { status_en: "ended" })).toEqual([]);
  // Gone for good once a second list lacks it too, as with the National Weather Service's.
  expect([...showing]).toContain("Rainfall warning: Baie-Saint-Paul");
  expect(await told(6, { status_en: "ended" })).toEqual([]);
  expect([...showing]).not.toContain("Rainfall warning: Baie-Saint-Paul");
  // The National Weather Service said once that it doesn't warn there.
  expect(asked).toEqual(["/api/alerts", "/api/canada-alerts", "/api/canada-alerts", "/api/canada-alerts", "/api/canada-alerts"]);
});

it("tells again when Canada's color gets worse, not when it gets better", async () => {
  const { check } = inCanada("accent", "Mabou");
  const told = async (min: number, color: string) => (await check(min, { risk_colour_en: color })).sent.map((n) => n.body.split(" ")[0]);
  expect(await told(0, "yellow")).toEqual(["Yellow."]);
  expect(await told(2, "orange")).toEqual(["Orange."]);
  expect(await told(4, "orange")).toEqual([]);
  expect(await told(6, "yellow")).toEqual([]);
  expect(await told(8, "red")).toEqual(["Red."]);
});

it("takes nothing of Canada's down by a list that may lack some, or by none", async () => {
  const { check } = inCanada("replaces", "White River");
  const title = "Snow squall warning: White River";
  await check(0, {});
  expect([...showing]).toContain(title);
  await check(2, null, { partial: true });
  expect([...showing]).toContain(title);
  await check(4, new HttpError("Bad gateway", 502));
  expect([...showing]).toContain(title);
  // An older list than the notification: one of their servers, or our stand-in, is behind.
  await check(6, null, { listChanged: new Date(NOW + 4 * 3_600_000 - 60_000).toISOString() });
  expect([...showing]).toContain(title);
  await check(8, null);
  expect([...showing]).toContain(title);
  await check(10, null);
  expect([...showing]).not.toContain(title);
});

it("knows how long Canada's list hasn't come", async () => {
  const { check } = inCanada("republished", "Paulatuk");
  await check(0, {});
  expect(canadaLate(lastCanadaCheck()!)).toBe(false);
  await check(10, new HttpError("Bad gateway", 502));
  expect(canadaLate(lastCanadaCheck()!)).toBe(false);
  await check(14, new HttpError("Bad gateway", 502));
  expect(canadaLate(lastCanadaCheck()!)).toBe(true);
  await check(16, {});
  expect(canadaLate(lastCanadaCheck()!)).toBe(false);
});

it("asks Canada when the National Weather Service fails, and takes only a warning for an answer, not an empty list", async () => {
  const down = new HttpError("Service unavailable", 503);
  // (A place no test has asked for: the page remembers whom to ask.)
  const { check } = inCanada("orange watch", "Burk's Falls", { level: "all" });
  expect((await check(0, {}, {}, down)).sent.map((n) => n.title)).toEqual(["Snow squall watch: Burk's Falls"]);
  const none = await check(2, null, {}, down);
  expect(none.alerts.size).toBe(0);
  expect([...showing]).toContain("Snow squall watch: Burk's Falls");
});

it("leaves an orange watch out where only warnings are wanted", async () => {
  const { check } = inCanada("orange watch", "Burk's Falls");
  expect((await check(0, {})).sent).toEqual([]);
});

it("doesn't take the National Weather Service's word that it doesn't warn in the 48 states, and asks it again", async () => {
  const { check, asked } = inCanada("ends", "Somewhere");
  const ours = new HttpError("The National Weather Service warns there, not Canada", 409);
  // Each time it's a check that failed, not one that found nothing: nothing is known of the place.
  for (const min of [0, 2, 4]) expect((await check(min, ours)).alerts.size).toBe(0);
  expect(asked).toEqual(["/api/alerts", "/api/canada-alerts", "/api/alerts", "/api/canada-alerts", "/api/alerts", "/api/canada-alerts"]);
});
