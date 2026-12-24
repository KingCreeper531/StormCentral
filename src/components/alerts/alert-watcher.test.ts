import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getJson } from "@/lib/api/http";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { checkWarnings } from "@/lib/alerting/engine";
import type { WatchConfig } from "@/lib/alerting/types";
import { pageIO } from "./alert-watcher";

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
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  class Note {
    static permission = "granted";
    body: string;
    constructor(public title: string, o: { body: string }) {
      this.body = o.body;
      showing.add(title);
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
  expect([...showing]).toEqual([]);
});
