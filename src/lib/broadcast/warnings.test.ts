import { expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { broadcastWarnings } from "./warnings";

const NOW = Date.parse("2026-10-20T22:00:00Z");
const alert = (p: Partial<WeatherAlert>): WeatherAlert => ({ id: "x", event: "Tornado Warning", tags: [], rank: 1, expires: "2026-10-20T22:45:00Z", ends: null, ...p }) as WeatherAlert;

it("follows official warnings in effect, each once, most serious first", () => {
  const tor = alert({ id: "t", rank: 9 });
  const svr = alert({ id: "s", event: "Severe Thunderstorm Warning", rank: 5 });
  const over = alert({ id: "f", event: "Flash Flood Warning", rank: 4, expires: "2026-10-20T21:00:00Z" });
  const watch = alert({ id: "w", event: "Tornado Watch", rank: 8 });
  const spotter = alert({ id: "sp", source: "spotter", rank: 10 });
  expect(broadcastWarnings([svr, watch, over, spotter, tor, tor], NOW).map((a) => a.id)).toEqual(["t", "s"]);
});
