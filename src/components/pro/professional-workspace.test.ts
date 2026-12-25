import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { useAppStore } from "@/store/app-store";
import { useProStore } from "@/store/pro-store";
import { ProfessionalWorkspace } from "./professional-workspace";

/** What each panel of the map was given to draw. */
interface Given {
  cells: { id: string }[];
  rotations: boolean;
}
const panes = vi.hoisted(() => [] as Given[]);
vi.mock("./pane", () => ({
  Pane: (props: Given) => {
    panes.push(props);
    return null;
  },
  PaneFailed: () => null,
}));

const cell = { id: "GLD-N1", radar: "GLD", stormId: "N1", time: new Date().toISOString(), lat: 40.17, lon: -100.89, tvs: "TVS", motion: null } as StormCell;
const settings = { app: { ...useAppStore.getInitialState() }, pro: { ...useProStore.getInitialState() } };

describe("the storm cells on the Pro panels", () => {
  let client: QueryClient;
  beforeEach(() => {
    panes.length = 0;
    client = new QueryClient();
    // What a page rendered on the server starts with.
    Object.assign(useProStore.getInitialState(), { layout: "1x1", panes: settings.pro.panes.map((p) => ({ ...p, cells: true })) });
  });
  afterEach(() => {
    client.clear();
    Object.assign(useAppStore.getInitialState(), settings.app);
    Object.assign(useProStore.getInitialState(), settings.pro);
  });
  const shown = (archiveAt: number | null) => {
    Object.assign(useAppStore.getInitialState(), { archiveAt });
    renderToString(createElement(QueryClientProvider, { client }, createElement(ProfessionalWorkspace)));
    return panes.at(-1)!.cells.map((c) => c.id);
  };

  it("are live, and go when an old storm is replayed", () => {
    client.setQueryData(qk.stormCells, { cells: [cell] });
    expect(shown(null)).toEqual(["GLD-N1"]);
    // They're still loaded, but they're today's: nothing of today belongs on a map of June 1, 2018.
    expect(shown(Date.parse("2018-06-01T23:00:00Z"))).toEqual([]);
  });
});
