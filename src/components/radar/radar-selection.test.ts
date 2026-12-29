import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { translator } from "@/lib/i18n/core";
import { cellGone, selectionLine, selectionTitle, useActiveSelection, type ActiveSelection, type Selection } from "./radar-selection";
import type { RadarData } from "./use-radar-data";

const cell = (tvs: StormCell["tvs"]) => ({ id: "GLD-N1", tvs }) as StormCell;
const picked: Selection = { kind: "cell", id: "GLD-N1", rotation: true };

/** What the page shows of the selection after a scan with these cells. */
function after(allCells: StormCell[], { showCells = false, sel = picked as Selection | null, isFetching = false } = {}) {
  const d = { allCells, cellList: showCells ? allCells : allCells.filter((c) => c.tvs), alerts: { all: [], listed: [] }, cells: { isFetching }, layers: { showCells, showTvs: true } } as unknown as RadarData;
  let active: ActiveSelection | null = null;
  const Page = () => {
    active = useActiveSelection(sel, d);
    return null;
  };
  renderToString(createElement(Page));
  return { active: active as ActiveSelection | null, gone: cellGone(sel, d) };
}

it("a warning from the list of all opens, though the map doesn't draw its kind", () => {
  const alert = { id: "gale" };
  const d = { alerts: { all: [], listed: [alert] }, layers: {} } as unknown as RadarData;
  let active: ActiveSelection | null = null;
  const Page = () => {
    active = useActiveSelection({ kind: "alert", id: "gale" }, d);
    return null;
  };
  renderToString(createElement(Page));
  expect(active).toMatchObject({ kind: "alert", alert });
});

describe("an open rotation", () => {
  it("stays open when the next scan shows none, and says so, with the storm cells switched off too", () => {
    expect(after([cell("TVS")]).active).toMatchObject({ kind: "cell", ended: false });
    expect(after([cell("ETVS")]).active).toMatchObject({ kind: "cell", ended: false });
    for (const showCells of [false, true]) expect(after([cell(null)], { showCells }).active, `${showCells}`).toMatchObject({ kind: "cell", ended: true });
  });
  it("is let go when no radar lists the storm any more, so that nothing opens by itself later", () => {
    expect(after([])).toMatchObject({ active: null, gone: true });
    expect(after([cell(null)]).gone).toBe(false);
    // The list is on its way: not known yet.
    expect(after([], { isFetching: true }).gone).toBe(false);
    expect(after([], { sel: { kind: "alert", id: "x" } }).gone).toBe(false);
    expect(after([], { sel: null }).gone).toBe(false);
  });
  it("isn't for a storm that was picked without one, once the storm cells are switched off", () => {
    expect(after([cell(null)], { sel: { kind: "cell", id: "GLD-N1" } }).active).toBeNull();
    expect(after([cell(null)], { sel: { kind: "cell", id: "GLD-N1" }, showCells: true }).active).toMatchObject({ ended: false });
  });
});

const t = translator("en");
const storm = { kind: "storm", id: "al052024", storm: { classification: "HU", name: "Milton" } } as unknown as ActiveSelection;
const advisory = { kind: "advisory", id: "a", advisory: { kind: "convective", hazard: "convective" } } as unknown as ActiveSelection;
const post = (place: string | null) => ({ kind: "post", id: "p", post: { category: "hail", place } }) as unknown as ActiveSelection;

describe("the name of what was tapped on the map", () => {
  it("is short until its details are there, and whole with them", async () => {
    expect(selectionTitle(storm, t)).toBe("Milton");
    expect(selectionTitle(advisory, t)).toBe("Aviation weather");
    expect([selectionLine(post("Norman, OK"), t), selectionLine(post(null), t)]).toEqual(["Norman, OK", ""]);
    await import("./selection-detail");
    expect(selectionTitle(storm, t)).toBe("Hurricane Milton");
    expect(selectionTitle(advisory, t)).toBe("Convective SIGMET · Thunderstorms");
    expect(selectionLine(post("Norman, OK"), t)).toMatch(/^Hail.*, Norman, OK$/);
    expect(selectionLine(post(null), t)).toMatch(/^Hail/);
  });
});
