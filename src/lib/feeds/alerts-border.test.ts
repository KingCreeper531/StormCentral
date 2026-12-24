import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { HttpError } from "../api/http-error";
import type { AlertsResponse } from "../api/types";
import { alertsFeed } from "./alerts";
import { setUpstreamTransport } from "./upstream";

vi.mock("../us-outline-exact", () => {
  throw new Error("Failed to load chunk");
});

const over = (id: string, lat: number, lon: number) => ({
  properties: { id, event: "Tornado Warning", sent: new Date().toISOString(), expires: new Date(Date.now() + 3_600_000).toISOString(), parameters: {}, affectedZones: [] },
  geometry: { type: "Polygon", coordinates: [[[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2], [-0.2, -0.2]].map(([x, y]) => [lon + x!, lat + y!])] },
});
/** Files come in real time, while the clock of these tests runs ahead: they're here before it starts, and each step leaves a moment. */
const moment = setTimeout.bind(globalThis);
beforeAll(async () => void (await Promise.all([import("./everything"), import("./hazards")])));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("passes a warning on to a place at a border too when the weather service refuses its question and the outline of the US doesn't load", async () => {
  setUpstreamTransport(async (url) => {
    if (url.includes("point=") || url.includes("/points/")) throw new HttpError("no", 503, url);
    return { features: [over("detroit", 42.332, -83.046), over("keywest", 24.556, -81.78)] };
  });
  for (const [id, place] of [["detroit", "lat=42.332&lon=-83.046"], ["keywest", "lat=24.556&lon=-81.78"]] as const) {
    let got: AlertsResponse | undefined;
    void alertsFeed.load(new URLSearchParams(place)).then((r) => (got = r as AlertsResponse));
    let waited = 0;
    for (; !got && waited < 20_000; waited += 250) {
      await vi.advanceTimersByTimeAsync(250);
      await new Promise((r) => moment(r, 5));
    }
    // The outline is waited for once, for 1.5 seconds.
    expect(waited).toBeLessThan(8_000);
    expect(got).toMatchObject({ partial: true, alerts: [{ id }] });
  }
});
