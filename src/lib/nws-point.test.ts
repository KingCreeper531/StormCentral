import { afterEach, expect, it, vi } from "vitest";
import { forecasterNotesFeed } from "./feeds/forecaster-notes";
import { nwsPoint } from "./nws-point";

afterEach(() => vi.unstubAllGlobals());

it("the forecaster's notes and the forecast share one question about a place", async () => {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const json = url.includes("/points/")
        ? { properties: { forecastGridData: "https://api.weather.gov/gridpoints/OUN/100,83", timeZone: "America/Chicago", cwa: "OUN" } }
        : { productText: "AREA FORECAST DISCUSSION\n\n.SHORT TERM...\nCold.\n\n&&", issuanceTime: "2026-12-24T00:00:00Z" };
      return new Response(JSON.stringify(json));
    }),
  );
  const [notes, point] = await Promise.all([forecasterNotesFeed.load(new URLSearchParams({ lat: "35.2", lon: "-97.44" })), nwsPoint(35.2001, -97.4399)]);
  expect(notes.office).toBe("OUN");
  expect(point.timeZone).toBe("America/Chicago");
  await nwsPoint(35.2, -97.44);
  expect(urls.filter((u) => u.includes("/points/"))).toEqual(["https://api.weather.gov/points/35.2,-97.44"]);
});
