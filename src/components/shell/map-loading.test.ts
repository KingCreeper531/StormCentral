import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { RadarLoading } from "./map-loading";
import { afterWarnings } from "./mode-parts";

// The place the store starts with stands for one the reader chose.
vi.mock("@/lib/first-visit", async (real) => ({ ...(await real<object>()), isExample: () => false }));
// The clock stands at noon: near midnight the bar names the day too ("until Thu 12:10 AM").
vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 12) });
const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const tornado = { id: "t1", event: "Tornado Warning", tags: [], rank: 120, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), motion: null, geometry: null } as unknown as WeatherAlert;

describe("the radar while its code comes in", () => {
  const page = (alerts: WeatherAlert[]) => {
    const client = new QueryClient();
    client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: at(0) });
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(RadarLoading)));
  };

  it("shows the place's warning, until when, and what to do", () => {
    const html = page([tornado]);
    expect(html).toMatch(/Tornado warning/i);
    expect(html).toMatch(/until (\w{3} )?\d/);
    expect(html).toContain("What to do");
    // OpeningHost tells screen readers: a second live region here would say it twice.
    expect(html).not.toMatch(/role="(alert|status)"|aria-live/);
  });

  // The page's own rules (hooks/use-opening, lib/opening): the loading screen has none of its own.
  it("shows none that has ended or is another place's", () => {
    const shows = (a: Partial<WeatherAlert>) => page([{ ...tornado, ...a }]).includes("What to do");
    expect(shows({})).toBe(true);
    expect(shows({ expires: at(-1), ends: at(-1) })).toBe(false);
    const client = new QueryClient();
    client.setQueryData(qk.localAlerts({ lat: 36.85, lon: -76.29 }), { alerts: [tornado], updated: at(0) });
    expect(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(RadarLoading)))).not.toContain("What to do");
  });

  it("shows no warning where there is none", () => {
    expect(page([])).not.toContain("What to do");
  });
});

describe("afterWarnings", () => {
  afterEach(() => void vi.useRealTimers());
  const settled = async (p: Promise<unknown>, ms: number) => {
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(ms);
    return done;
  };

  it("lets the radar's code wait for what shows the warning, on a slow line only", async () => {
    vi.useFakeTimers();
    let come = () => {};
    const feeds = new Promise<void>((r) => (come = r));
    expect(await settled(afterWarnings([feeds], 800), 0)).toBe(true);
    const slow = afterWarnings([feeds, undefined], 4000);
    expect(await settled(slow, 500)).toBe(false);
    come();
    expect(await settled(slow, 0)).toBe(true);
  });

  it("doesn't wait for it forever, nor when it fails", async () => {
    vi.useFakeTimers();
    expect(await settled(afterWarnings([new Promise(() => {})], 4000), 4000)).toBe(true);
    expect(await settled(afterWarnings([Promise.reject(new Error("offline"))], 4000), 0)).toBe(true);
  });
});
