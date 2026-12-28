import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AutoOutlookState } from "@/hooks/use-auto-outlook";
import { follow } from "@/hooks/use-followed-area";
import type { WeatherAlert } from "@/lib/api/types";
import { outline } from "@/lib/auto-outlook/areas";
import { COLS, middleOf } from "@/lib/auto-outlook/grid";
import type { AutoArea, AutoOutlook } from "@/lib/auto-outlook/types";
import "@/lib/i18n/all";
import { AutoOutlookDetail } from "./auto-outlook-detail";

const RUN = Date.parse("2026-05-12T21:00:00Z");
const now = RUN + 1.3 * 3_600_000;
const iso = (h: number) => new Date(RUN + h * 3_600_000).toISOString();
const START = 80 * COLS + 120;
/** 9 by 9 squares, `east` squares farther. */
const area = (id: string, east = 0): AutoArea => ({
  id,
  ring: outline(Array.from({ length: 81 }, (_, i) => START + east + (i % 9) + Math.floor(i / 9) * COLS)),
  km2: 26_000,
  states: [{ code: "OK", part: "ne" }],
  chance: { any: 0.8, tornado: 0.4, hail: 0.5, wind: 0.7 },
  place: { middle: 0.2, most: 0.5 },
  air: { cape: [1500, 2400, 3150], cin: [-90, -60, -20], shear: [14, 18, 21], spin: [60, 120, 180], base: [500, 800, 1100], dew: [18, 20, 21] },
  model: { storms: 0.7, from: null, to: null, wind: 27, motion: { speed: 13, to: 48 } },
  radar: { strong: 3, hail: 0 },
  balloon: null,
  stations: null,
});
const ready = (...areas: AutoArea[]): AutoOutlookState => ({ status: "ready", outlook: { v: 1, run: iso(0), made: iso(1.2), radar: iso(1.15), from: iso(2), to: iso(7), areas } satisfies AutoOutlook, areas });

/** A small warning at the western edge of where the first area lies. */
const [lat, lon] = middleOf(START + 4 * COLS + 1);
const box = (d: number) => [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]];
const tornado = { id: "tor", event: "Tornado Warning", tags: [], rank: 120, source: "nws", color: "#f00", sent: iso(1), expires: iso(2), ends: iso(2), geometry: { type: "Polygon", coordinates: box(0.1) } } as unknown as WeatherAlert;

describe("an official warning stays in the open text while it's in force", () => {
  const show = (step: ReturnType<typeof follow>, state: AutoOutlookState, at = now) =>
    renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AutoOutlookDetail, { openId: "a-1", ...step, state, alerts: [tornado], alertsFailed: false, now: at, timeZone: "America/Chicago" })));
  const text = (html: string) => html.replace(/&#x27;/g, "'");
  const opened = follow("a-1", [], ready(area("a-1")));

  it("when it's opened", () => {
    const html = text(show(opened, ready(area("a-1"))));
    expect(html).toContain("Tornado Warning");
    // Who wrote ours, then what's official, then ours.
    expect(html.indexOf("not by the Storm Prediction Center")).toBeLessThan(html.indexOf("Tornado Warning"));
    expect(html.indexOf("Tornado Warning")).toBeLessThan(html.indexOf("Storms with"));
  });

  it("when a new file names the areas anew, and when the area moves off the warning", () => {
    const renamed = ready(area("b-3"));
    const second = follow("a-1", opened.had, renamed);
    expect(text(show(second, renamed))).toMatch(/Tornado Warning.*Storms with/s);
    const moved = ready(area("c-1", 5));
    const third = follow("a-1", second.had, moved);
    expect(third.area?.id).toBe("c-1");
    expect(text(show(third, moved))).toMatch(/Tornado Warning.*Storms with/s);
  });

  it("and no longer", () => {
    expect(show(opened, ready(area("a-1")), RUN + 2.5 * 3_600_000)).not.toContain("Tornado Warning");
  });

  it("when the new file has no area here", () => {
    for (const none of [ready(), ready(area("d-1", 60))]) {
      const html = text(show(follow("a-1", opened.had, none), none));
      expect(html).toContain("Tornado Warning");
      expect(html).toContain("The newest outlook draws no area here. That doesn't mean the danger is over: severe storms can still happen.");
    }
  });

  it("when the file fails, and when it's being loaded again", () => {
    for (const status of ["unavailable", "loading"] as const) {
      const state: AutoOutlookState = { status, outlook: null, areas: [] };
      const html = text(show(follow("a-1", opened.had, state), state));
      expect(html).toContain("Tornado Warning");
      expect(html).toContain("Not available right now.");
    }
  });
});
