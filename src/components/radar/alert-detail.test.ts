import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { AlertDetail } from "./alert-detail";

const NOW = Date.parse("2026-12-24T02:00:00Z");
function facts(headingDeg: number, speedKt: number) {
  const alert = {
    id: "a", event: "Severe Thunderstorm Warning", source: "nws", color: "#f90", hazards: {}, tags: [], geometry: null, areaDesc: "Cleveland, OK", description: "", instruction: null,
    onset: null, expires: "2026-12-24T02:45:00Z", ends: null, sent: "2026-12-24T01:45:00Z", effective: "2026-12-24T01:45:00Z",
    motion: { headingDeg, speedKt, time: "2026-12-24T01:45:00Z", positions: [[-97, 35]] },
  } as unknown as WeatherAlert;
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertDetail, { alert, now: NOW, timeZone: "America/Chicago" })));
  return /Storm motion<\/dt><dd[^>]*>([^<]*)/.exec(html)?.[1]?.replace(/\s/g, " ");
}

it("says where a warning's storm is going by compass point, not in degrees", () => {
  expect(facts(45, 30)).toBe("NE at 35 mph");
  expect(facts(272, 30)).toBe("W at 35 mph");
  expect(facts(0, 0)).toBe("Stationary");
});
