import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import { Doubt, LATER, UNANSWERED } from "./doubt";
import { RiskLine } from "./outside-when-needed";

vi.mock("@/hooks/use-part", () => ({ usePart: (_: unknown, wanted = true) => ({ Part: wanted ? () => "They could be severe." : null }) }));

it("says how severe the day's thunderstorms could be, unless a warning or a watch for them does", () => {
  const line = (doubt: number | null) => renderToString(createElement(Doubt, { value: doubt }, createElement(RiskLine, { f: {} as Forecast, at: 1, today: true })));
  // Nothing on, nobody can say, or a tropical storm's or a winter storm's warning alone (`doubt` in stage.tsx).
  for (const doubt of [null, UNANSWERED, LATER]) expect(line(doubt), String(doubt)).toBe("They could be severe.");
  for (const doubt of [0, 1_800_000_000_000]) expect(line(doubt), String(doubt)).toBe("");
});
