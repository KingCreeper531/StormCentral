import { afterEach, expect, it, vi } from "vitest";
import "../i18n/all";
import { baseRank, HAZARD_COLORS, readAlerts, type RawAlertFeature } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { byUrgency } from "../opening";
import { urgency } from "../warning-advice";
import { UNIT_PRESETS } from "../weather/units";
import { checkWarnings, type EngineIO } from "./engine";
import file from "./told-first-checks.json";
import type { WatchConfig } from "./types";

const NOW = Date.parse(file.now);
const HOME = { id: "home", name: "Home", lat: 35.22, lon: -97.44 };
const CFG = { settings: { enabled: true, level: "all", watchCurrent: false, custom: false }, places: [HOME], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;

afterEach(() => void vi.useRealTimers());

async function toldFirst(alerts: WeatherAlert[]): Promise<string[]> {
const first: string[] = [];
  const kv = new Map<string, string>();
  await checkWarnings(CFG, {
    now: () => NOW,
    fetchAlerts: async () => alerts,
    kvGet: (k: string) => kv.get(k) ?? null,
    kvSet: (k: string, v: string) => void kv.set(k, v),
    notify: async (n: { title: string }) => (first.push(n.title.replace(/: Home$/, "")), true),
    replace: async () => {},
  } as unknown as EngineIO);
  return first;
}

it("every kind's rank is in the file for Android", () => {
  for (const event of [...Object.keys(HAZARD_COLORS), ...Object.keys(file.kinds)]) expect([event, file.kinds[event as keyof typeof file.kinds]]).toEqual([event, baseRank(event)]);
});

/** Every kind, with what a bulletin can add (`ways`). */
const kinds = Object.entries(file.urgency).flatMap(([event, { severity, is }]) =>
  file.ways.slice(0, is.length).map((way, i) => {
    const properties = { id: event, event, severity, sent: file.now, effective: file.now, expires: "2026-05-20T21:45:00Z", description: way.description, parameters: way.parameters, areaDesc: "", status: "Actual", messageType: "Alert" };
    const a = readAlerts([{ type: "Feature", geometry: null, properties }] as unknown as RawAlertFeature[], NOW).alerts[0]!;
    return { name: `${event}, ${way.name}`, a, is: is[i] };
  }),
);

it("how urgent every kind is is in the file for Android", () => {
  expect(Object.keys(file.urgency)).toEqual(expect.arrayContaining(Object.keys(HAZARD_COLORS)));
  for (const { name, a, is } of kinds) expect([name, urgency(a)]).toEqual([name, is]);
});

it("an order that holds comes before every watch and advisory, and behind a tornado, flash flood or thunderstorm warning", () => {
  const orders = kinds.filter(({ name }) => /^(Evacuation Immediate|(Shelter In Place|Civil Danger|Nuclear Power Plant|Radiological Hazard|Hazardous Materials|Law Enforcement|Fire) Warning), nothing/.test(name));
  expect(orders).toHaveLength(8);
  for (const { a: order } of orders) {
    for (const { name, a } of kinds.filter(({ a }) => /(Watch|Advisory)$/.test(a.event))) expect([name, byUrgency(order, a) < 0]).toEqual([name, true]);
    for (const { name, a } of kinds.filter(({ a }) => /^(Tornado|Flash Flood|Severe Thunderstorm) Warning$/.test(a.event))) expect([name, byUrgency(order, a) > 0]).toEqual([name, true]);
  }
});

it("of more than are told one by one, an order isn't left out for a watch", async () => {
  const listed = [["Tornado Watch", "Extreme"], ["Severe Thunderstorm Watch", "Severe"], ["Blizzard Warning", "Extreme"], ["Winter Storm Warning", "Severe"], ["Ice Storm Warning", "Severe"], ["High Wind Warning", "Severe"], ["Evacuation Immediate", "Severe"]];
  const told = await toldFirst(readAlerts(listed.map(([event, severity]) => ({ type: "Feature", geometry: null, properties: { id: event, event, severity, sent: file.now, expires: "2026-05-20T21:45:00Z", description: "", parameters: {}, status: "Actual", messageType: "Alert" } })) as unknown as RawAlertFeature[], NOW).alerts);
  expect(told[0]).toBe("Evacuation Immediate");
});

it.each(file.cases)("$name", async ({ listed, told }) => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  expect(await toldFirst(readAlerts(listed, NOW).alerts)).toEqual(told);
});

it("a tsunami warning before Canada's red rain", () => {
  const rain = { id: "r", event: "Rainfall Warning", severity: "Extreme", source: "eccc", tags: [], advice: { level: "red", kind: "flashFlood" }, rank: 83 } as unknown as WeatherAlert;
  const tsunami = kinds.find((k) => k.name === "Tsunami Warning, nothing")!.a;
  expect([urgency(rain), urgency(tsunami)]).toEqual([2083, 2118]);
});
