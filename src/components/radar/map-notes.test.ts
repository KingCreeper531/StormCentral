import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import { MapNotes } from "./map-notes";

const page = vi.hoisted(() => ({ lang: "en" }));
const frame = { time: 1_760_000_000_000, nowcast: true, forecast: true, unknown: 0.2 };
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("@/hooks/radar-queries", () => ({ useIntlTimes: () => [] }));
vi.mock("@/hooks/use-safe-colors", () => ({ useCanRecolor: () => true }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ satImage: null, loop: { frames: [frame], index: 0, liveCount: 0, area: "conus", drawn: { frames: [] }, beside: [], without: [], missing: [] } }) }));
vi.mock("./ground-note", () => ({ GroundNote: () => null }));
vi.mock("./scan-note", () => ({ ScanNote: () => null }));

const loc = { lat: 35.2, lon: -97.4 };
const data = { loc, bbox: { west: -99, east: -96, south: 34, north: 37 }, placeName: "Norman", layers: { satellite: "off", modelField: "off" }, radar: { snow: "off" }, product: {}, alerts: {}, now: frame.time };
const notes = (led: boolean) => renderToStaticMarkup(createElement(MapNotes, { data, legends: false, led, onPickDate: () => {} } as unknown as React.ComponentProps<typeof MapNotes>));
beforeEach(() => void (page.lang = "en"));

it("under a warning, the note on the stripes is a few words: eight lines of large text lay over the place", () => {
  expect(notes(false)).toContain("Striped: what moves in there comes from beyond what the radar shows. It may rain.");
  expect(notes(true)).toContain("Striped: unknown. It may rain.");
  expect(notes(true)).not.toContain("beyond");
  page.lang = "es";
  expect(notes(true)).toContain("A rayas: no se sabe. Puede llover.");
});
