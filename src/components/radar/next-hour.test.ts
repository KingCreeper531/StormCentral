import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import { NextHourSaid } from "./next-hour";

const page = vi.hoisted(() => ({ lang: "en", little: false }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("@/hooks/queries", () => ({ useForecast: () => ({ data: { current: { temp: 20 } } }) }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => page.little }));
vi.mock("@/lib/next-hour/next-hour", async (real) => ({ ...(await real<object>()), toldAt: () => ({ state: "chance", tenths: 0 }) }));

const time = Date.UTC(2026, 5, 1, 18);
const data = { nextHour: { status: "ready", map: { cells: new Uint8Array(), time } }, radar: { nextHourKind: "rain" }, bbox: null, loc: { lat: 35.2, lon: -97.4 }, placeName: "Norman, Oklahoma", now: time, timeZone: "America/Chicago" };
const words = (as: "line" | "part") => renderToStaticMarkup(createElement(NextHourSaid, { as, data } as unknown as React.ComponentProps<typeof NextHourSaid>)).replace(/<[^>]+>/g, "");

it("on a low screen or with large text the map has the place's sentence and that it's no warning, and the panel the rest", () => {
  expect(words("line")).toContain("Outside the lines it can still come.");
  page.little = true;
  expect(words("line")).toMatch(/^Norman: rain, more than drizzle, by 2:00\sPM CDT, less than 1 in 10\. Experiment, not a warning\.$/);
  expect(words("part")).toContain("Outside the lines it can still come.");
  expect(words("part")).toContain("Radar from");
  page.lang = "es";
  expect(words("line")).toContain("Experimento, no es un aviso.");
});
