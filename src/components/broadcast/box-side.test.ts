import type { Map as MlMap } from "maplibre-gl";
import { act, createElement } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { airFormat, type AirLayout } from "@/lib/broadcast/layout";
import type { BoxAt } from "@/lib/broadcast/map-layout";
import type { PolygonalGeometry } from "@/lib/geo";
import { useBoxSide } from "./use-air-camera";

/** As much of a page as React needs for a component that draws nothing. */
function page() {
  const events = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const document = { ...events, nodeType: 9, activeElement: null };
  vi.stubGlobal("window", { ...events, document, HTMLIFrameElement: class {} });
  vi.stubGlobal("document", document);
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  return { ...events, nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: document, firstChild: null, textContent: "" } as unknown as Element;
}

const format = airFormat(1920, 1080);
const area: PolygonalGeometry = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };
/** The box covers the lower or the upper third. */
const arrange = (side: BoxAt) => ({ parts: [{ part: "warning", box: { x: 0, y: side === "bottom" ? 720 : 0, w: 1920, h: 360 } }] }) as unknown as AirLayout;

/** A map on which the storm stands this far down, and that can be moved. */
function stormMap() {
  const rest = new Set<() => void>();
  let y = 900;
  const map = {
    isMoving: () => false,
    on: (_: string, f: () => void) => rest.add(f),
    off: (_: string, f: () => void) => rest.delete(f),
    project: ([lon, lat]: [number, number]) => ({ x: 800 + lon * 100, y: y + lat * 100 }),
  } as unknown as MlMap;
  return { map, move: (to: number) => ((y = to), rest.forEach((f) => f())) };
}

describe("where the warning's box sits", () => {
  let root: Root;
  let side: BoxAt | null;
  type Options = Parameters<typeof useBoxSide>[0];
  const Box = (o: Options) => {
    side = useBoxSide(o);
    return null;
  };
  const show = async (o: Partial<Options> & { map: MlMap }) => {
    await act(async () => root.render(createElement(Box, { area, format, boxAt: "auto", held: false, arrange, ...o })));
    // The next frame, in which it looks for the first time.
    await act(() => new Promise<void>((r) => setTimeout(r, 40)));
  };
  beforeEach(async () => {
    const at = page();
    const { createRoot } = await import("react-dom/client");
    root = createRoot(at);
    side = null;
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it("goes off the storm whenever the map comes to rest", async () => {
    const { map, move } = stormMap();
    await show({ map });
    expect(side).toBe("top");
    await act(async () => move(100));
    expect(side).toBe("bottom");
  });

  it("stays on a picture that's held, whatever the map underneath does", async () => {
    const { map, move } = stormMap();
    await show({ map });
    expect(side).toBe("top");
    await show({ map, held: true });
    await act(async () => move(100));
    expect(side).toBe("top");
    // Let go: where the next picture wants it.
    await show({ map });
    expect(side).toBe("bottom");
  });
});
