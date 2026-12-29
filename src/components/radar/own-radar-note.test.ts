import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import "@/lib/radar/intl-far";
import type { MapRadarId } from "@/lib/radar/intl";
import { OwnRadarNote } from "./own-radar-note";
import type { RadarData } from "./use-radar-data";

const NOW = Date.UTC(2026, 11, 28, 20, 40);
const world = vi.hoisted(() => ({ list: {} as object, states: {} as object }));
vi.mock("@/hooks/radar-queries", () => ({ useIntlTimes: () => [world.list] }));
vi.mock("@/store/abroad-store", () => ({ useAbroad: (pick: (s: object) => unknown) => pick({ states: world.states }) }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: { index: 0, liveCount: 1, frames: [{ time: NOW }], drawn: { frames: [{ time: NOW }] } } }) }));

const say = (id: MapRadarId, [west, south, east, north]: number[], list: object, state: "in" | "loading" | "failed" | "none") => {
  world.list = list;
  world.states = { [id]: state };
  const html = renderToStaticMarkup(createElement(OwnRadarNote, { data: { bbox: { west, south, east, north }, now: NOW, timeZone: "UTC" } as unknown as RadarData }));
  return html.replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");
};
const ICELAND = [-23, 63, -20, 65];
const SOUTH = [-53, -28, -52, -26];
const times = (iso: string) => ({ isSuccess: true, data: { times: [iso] } });

it("gives a picture's time only once it's in, and says what else is the matter", () => {
  const there = times("2026-12-28T20:35:00Z");
  expect(say("opera", ICELAND, { isPending: true }, "none")).toBe("Loading radar");
  expect(say("opera", ICELAND, there, "loading")).toBe("Loading radar");
  expect(say("opera", ICELAND, there, "failed")).toBe("The radar for Europe couldn't be loaded.");
  expect(say("opera", ICELAND, there, "in")).toMatch(/^Radar in Europe: 8:35.*5 min ago\. Striped: no radar sees it\.$/);
});

it("calls a picture of more than 20 minutes ago old, and says that hills can hide rain in Brazil", () => {
  expect(say("brazil", SOUTH, times("2026-12-28T20:10:00Z"), "in")).toMatch(/^Radar in Brazil: 8:10.*30 min ago\. That is old: rain has moved since\. Hills can hide rain from these radars\.$/);
});
