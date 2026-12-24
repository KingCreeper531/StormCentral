import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getJson, HttpError } from "@/lib/api/http";
import type { Forecast } from "@/lib/api/open-meteo";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { checkRules, checkWarnings } from "@/lib/alerting/engine";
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

it("a custom alert for bad air goes by what a station nearby measures, and by the model where there is none", async () => {
  const hour = Math.floor(NOW / 3_600_000) * 3600;
  const time = Array.from({ length: 48 }, (_, i) => hour + (i - 24) * 3600);
  const model = { timezone: "America/Chicago", hourly: { time, us_aqi: time.map(() => 57) } };
  const station = (aqi: number, from = hour - 2 * 3600) => ({ id: "s", name: "Moore", agency: "", lat: 35.32, lon: -97.49, km: 11.7, values: { pm25: { aqi, from } } });
  const days = { time: [hour], tMax: [], tMin: [] };
  const run = async (stations: unknown) => {
    vi.setSystemTime(NOW + 10 * 60_000);
    localStorage.setItem("stormcentral:alerts:kv:fired-rules", "{}");
    vi.mocked(getJson).mockImplementation(async (url: string) => {
      if (url.includes("air-quality")) return model;
      if (stations instanceof Error) throw stations;
      return { stations };
    });
    const rules = { ...cfg, rules: [{ id: "air", placeId: "home", metric: "aqi", op: "above", value: 100, hours: 12, enabled: true }], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 100, profileId: "" } } as unknown as WatchConfig;
    const io = { ...pageIO, fetchForecast: async () => ({ utcOffsetSeconds: -21_600, hourly: { time }, daily: days }) as unknown as Forecast };
    return (await checkRules(rules, io)).sent.map((n) => `${n.title} ${n.body}`);
  };
  expect(await run([station(162)])).toEqual(["Norman, OK: US AQI above 100 US AQI 162 now."]);
  // The model says 57, and so it stays without a station, without an answer, or by a value that is too old.
  expect(await run([])).toEqual([]);
  expect(await run(new HttpError("Bad gateway", 502))).toEqual([]);
  expect(await run([station(162, hour - 6 * 3600)])).toEqual([]);
  expect(await run([station(40)])).toEqual([]);
});
