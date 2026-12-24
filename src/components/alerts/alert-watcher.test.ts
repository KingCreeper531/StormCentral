/** The notification checks load on their own (./alert-watcher): a file that doesn't come must not cost anyone a warning. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import type { EngineIO } from "@/lib/alerting/engine";
import type { AppNotification } from "@/lib/alerting/types";
import { untilThere } from "@/lib/until-there";

const NOW = Date.parse("2026-05-20T21:00:00Z");
const TORNADO = {
  id: "t1", event: "Tornado Warning", headline: "Tornado Warning", severity: "Extreme", urgency: "Immediate", certainty: "Observed",
  sent: "2026-05-20T20:58:00Z", effective: "2026-05-20T20:58:00Z", expires: "2026-05-20T21:45:00Z", ends: null, areaDesc: "Cleveland, OK",
  sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#ff0000", rank: 90, motion: null, geometry: null,
} as WeatherAlert;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("the notification checks' code", () => {
  it("tells a new tornado warning also when its file failed to load at first", async () => {
    let tries = 0;
    const load = untilThere(async () => {
      if (++tries <= 6) throw new Error("ChunkLoadError");
      return import("@/lib/alerting/engine");
    });
    const sent: AppNotification[] = [];
    const io: EngineIO = {
      now: () => NOW,
      fetchAlerts: async () => [TORNADO],
      fetchForecast: () => Promise.reject(new Error("not needed")),
      fetchAir: () => Promise.reject(new Error("not needed")),
      kvGet: () => null,
      kvSet: () => {},
      notify: (n) => void sent.push(n),
    };
    const told = load().then(({ checkWarnings }) =>
      checkWarnings(
        { settings: { enabled: true, level: "warnings", watchCurrent: true }, places: [{ id: "a", name: "Norman, OK", lat: 35.22, lon: -97.44 }], rules: [], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: "sub250" } },
        io,
      ),
    );
    await vi.advanceTimersByTimeAsync(16_000);
    await told;
    expect(tries).toBe(7);
    expect(sent.map((n) => n.title)).toEqual([expect.stringContaining("Tornado Warning")]);
  });

  it("asks again within a second, and never waits longer than four", async () => {
    const waits: number[] = [];
    let tries = 0;
    await untilThere(
      async () => {
        if (++tries <= 30) throw new Error("offline");
      },
      async (ms) => void waits.push(ms),
    )();
    expect(waits[0]).toBeLessThanOrEqual(1000);
    expect(waits).toHaveLength(30);
    expect(Math.max(...waits)).toBe(4000);
  });
});
