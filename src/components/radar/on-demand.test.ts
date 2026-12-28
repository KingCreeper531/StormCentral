import type { Map as MlMap } from "maplibre-gl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { FloatingDetail, Key, MapTool } from "./on-demand";

// Drawn without a browser: effects run right away, and what they'd do to the page is noted.
vi.mock("react", async (real) => ({ ...(await real<typeof import("react")>()), useEffect: (run: () => void) => void run() }));
const page = vi.hoisted(() => ({ Part: undefined as (() => string) | undefined, keys: {} as Record<string, () => void>, claimed: [] as boolean[], buffered: 0, now: undefined as boolean | undefined }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: { buffered: page.buffered } }) }));
vi.mock("@/hooks/use-dialog-part", () => ({ useDialogPart: (_: unknown, __: boolean, now?: boolean) => {
    page.now = now;
    return { Part: page.Part, failed: false, gone: false, retry: () => {} };
  } }));
vi.mock("@/hooks/use-hotkeys", () => ({ useHotkeys: (keys: Record<string, () => void>, on = true) => void (page.keys = on ? keys : {}) }));
vi.mock("../map/layers/use-layer-click", async (real) => ({ ...(await real<object>()), claimClicks: (_: MlMap, on: boolean) => void page.claimed.push(on) }));

vi.stubGlobal("document", { activeElement: null });
const onClose = vi.fn();
const draw = (open: boolean) => renderToStaticMarkup(createElement(MapTool, { load: async () => () => null, open, onClose, map: {} as MlMap, props: {} }));
beforeEach(() => {
  Object.assign(page, { Part: undefined, keys: {}, claimed: [], buffered: 0 });
  onClose.mockClear();
});

it("closes with Escape and has the map's clicks while a tool's code is late or missing", () => {
  draw(true);
  page.keys.Escape!();
  expect(onClose).toHaveBeenCalledOnce();
  expect(page.claimed).toEqual([true]);
});

it("leaves both to the tool once it's there, and to the map while none is open", () => {
  draw(false);
  expect([page.keys, page.claimed]).toEqual([{}, []]);
  page.Part = () => "the tool";
  expect(draw(true)).toBe("the tool");
  expect([page.keys, page.claimed]).toEqual([{}, []]);
});

it("shows the card of what's selected without the fade's code too", () => {
  const card = (id: string | null) => renderToStaticMarkup(createElement(FloatingDetail, { id }, "the storm"));
  expect(card("cell-1")).toContain("the storm");
  expect(card(null)).toBe("");
  page.Part = () => "fading";
  expect(card("cell-1")).toBe("fading");
});

it("answers the key's press at once, and gets its code with the first radar picture", () => {
  const key = (open: boolean) => renderToStaticMarkup(createElement(Key, { open, onClose } as never));
  expect(key(false)).toBe("");
  expect(page.now).toBe(false);
  expect(key(true)).toMatch(/aria-label="Key and credits".*role="status"[^>]*>Loading</);
  page.buffered = 1;
  key(false);
  expect(page.now).toBe(true);
  page.Part = () => "the key";
  expect(key(true)).toBe("the key");
});
