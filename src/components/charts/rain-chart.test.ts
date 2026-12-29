import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import { useAppStore } from "@/store/app-store";
import { RainChart } from "./rain-chart";

const NOW = Date.parse("2026-05-20T18:00:00Z");
/** The figures over the bars, and what a screen reader has for them. */
function chart(mm: number[], precip: "in" | "mm") {
  const state = useAppStore.getInitialState();
  Object.assign(state, { units: { ...state.units, precip } });
  const f = { timezone: "America/Chicago", current: {}, hourly: { time: [] }, minutely15: { time: mm.map((_, i) => NOW / 1000 + (i + 1) * 900), precip: mm } } as unknown as Forecast;
  const html = renderToString(createElement(RainChart, { f, now: NOW }));
  return { figures: [...html.matchAll(/<span aria-hidden="true" class="[^"]*bottom[^"]*|tabular[^>]*style="bottom[^>]*>([^<]+)</g)].flatMap((m) => m[1] ?? []), read: [...html.matchAll(/sr-only">[^<]*?: ([^<]+)</g)].map((m) => m[1]!.replace("&lt;", "<").replace("\u00a0", " ")) };
}

it("a bar has no figure that says 0.00, and a screen reader hears that it's less than the smallest one", () => {
  const some = [0.11, 0.12, 0.1, 0, 2.5, 0, 0, 0, 0, 0, 0, 0, 0];
  const inches = chart(some, "in");
  expect(inches.figures).toEqual(["0.10"]);
  expect(inches.read).toEqual(expect.arrayContaining(["<0.01 in", "0.00 in", "0.10 in"]));
  expect(chart(some, "mm").figures).toEqual(expect.arrayContaining(["2.5", "0.1"]));
  expect(chart([0.11, 0.12, ...Array<number>(11).fill(0)], "in").figures).toEqual([]);
});
