import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import type { TvsLayer } from "../map/layers/tvs-layer";
import type { StormCellsLayer } from "../map/layers/storm-cells-layer";
import { GLOSSARY } from "@/lib/pro/guide";
import { createProSync } from "@/lib/pro/sync";
import { useProStore } from "@/store/pro-store";
import { SLOTS } from "../map/map-context";
import { Pane } from "./pane";
import { ProProvider, type ProContext } from "./pro-context";

const drawn = vi.hoisted(() => ({}) as { tvs?: Parameters<typeof TvsLayer>[0]; cells?: Parameters<typeof StormCellsLayer>[0] });
const keep = vi.hoisted(() => (key: "tvs" | "cells") => (props: never) => {
  drawn[key] = props;
  return null;
});
vi.mock("../map/layers/tvs-layer", () => ({ TvsLayer: keep("tvs") }));
vi.mock("../map/layers/storm-cells-layer", () => ({ StormCellsLayer: keep("cells"), CELL_COLORS: [], CELL_LEVEL_LABEL: [] }));
vi.mock("../map/map-view", async (real) => ({ ...(await real<object>()), MapView: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("./frame-sources", () => ({ EMPTY_FEED: { frames: [] }, FrameSource: () => null, useTrailFrames: (f: unknown) => f }));
vi.mock("./pane-header", () => ({ PaneHeader: () => null }));

const cell = (id: string, tvs: StormCell["tvs"]) => ({ id, tvs, lat: 40.1, lon: -100.9 }) as StormCell;
const selectCell = vi.fn();

function pane(more: Partial<Parameters<typeof Pane>[0]> = {}) {
  const config = { ...useProStore.getInitialState().panes[0]!, cells: true };
  const ctx = { sync: createProSync({ lng: 0, lat: 0, zoom: 6, source: "test" }), probes: new Map(), tools: { selectCell }, followed: false } as unknown as ProContext;
  const props = {
    config, n: 1, site: "KGLD", frameCount: 5, basis: true, tool: "inspect", alerts: [], selectedAlert: null, cells: [cell("GLD-N1", "TVS"), cell("GLD-Q9", null)], selectedCell: null, rotations: true, shapes: { toaPoints: [] },
    home: { lat: 40.2, lon: -100.8 }, compact: false, caps: {}, layer: null, srv: null, onBasisFeed: () => {}, onBasisStatus: () => {}, ...more,
  } as unknown as Parameters<typeof Pane>[0];
  return renderToString(createElement(ProProvider, { value: ctx }, createElement(Pane, props)));
}

describe("radar-detected rotation on a Pro panel", () => {
  beforeEach(() => {
    delete drawn.tvs;
    delete drawn.cells;
    selectCell.mockClear();
  });

  it("opens its details with a click, as a storm's dot does", () => {
    pane({ selectedCell: "GLD-N1" });
    expect(drawn.tvs!.detections.map((d) => d.id)).toEqual(["GLD-N1"]);
    drawn.tvs!.onSelect!("GLD-N1");
    drawn.cells!.onSelect("GLD-Q9");
    expect(selectCell.mock.calls).toEqual([["GLD-N1"], ["GLD-Q9"]]);
    expect([drawn.tvs!.selectedId, drawn.cells!.selectedId]).toEqual(["GLD-N1", "GLD-N1"]);
  });
  it("isn't there when Broadcast mode leaves it off its picture: the storm has its dot again", () => {
    pane({ rotations: false });
    expect(drawn.tvs).toBeUndefined();
    expect(drawn.cells).toMatchObject({ triangles: false });
  });
  it("lies under the sign for tornado debris", () => {
    const order = Object.values(SLOTS) as string[];
    expect(order.indexOf("slot-debris")).toBeGreaterThan(order.indexOf(SLOTS.tvs));
  });
  it("is explained in the guide, as a detection and not a tornado", () => {
    const say = (term: string) => GLOSSARY.find((g) => g.term === term)?.meaning ?? "";
    expect(say("TVS")).toContain("Most of these happen without a tornado.");
    expect(say("ETVS")).toContain("higher up in the storm");
  });
});
