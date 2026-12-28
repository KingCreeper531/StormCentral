import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createProSync } from "@/lib/pro/sync";
import { SLOTS } from "../map/map-context";
import { ProProvider, type ProContext } from "./pro-context";
import { TdsLayer } from "./tds-layer";

const drawn = vi.hoisted(() => ({}) as { layers?: { id: string }[]; slot?: string });
const clicks = vi.hoisted(() => [] as string[][]);
vi.mock("../map/layers/use-geojson-source", () => ({ useGeoJsonLayers: (_src: string, _data: unknown, layers: (font: string[]) => { id: string }[], slot: string) => Object.assign(drawn, { layers: layers([]), slot }) }));
vi.mock("../map/layers/use-layer-click", () => ({ useLayerClick: (ids: string[]) => clicks.push(ids) }));

describe("the sign for tornado debris on a Pro panel", () => {
  it("lies over the triangle of a detected rotation, and gets the click where both are", () => {
    const value = { sync: createProSync({ lng: 0, lat: 0, zoom: 6, source: "test" }) } as unknown as ProContext;
    renderToString(createElement(ProProvider, { value }, createElement(TdsLayer, { frames: [], marks: new Map() })));
    expect(drawn.slot).toBe("slot-debris");
    expect(Object.values(SLOTS).at(-1)).toBe("slot-debris");
    // Asked together with the other marks' clicks, where the topmost one wins (use-layer-click).
    expect(clicks).toEqual([[drawn.layers![0]!.id]]);
  });
});
