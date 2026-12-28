import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { LayerPart, OnceThere } from "./layer-part";

const file = vi.hoisted(() => ({ Part: undefined as (() => string) | undefined, failed: false, gone: false, retry: () => {}, late: false }));
vi.mock("@/hooks/use-part", () => ({ usePart: () => file }));
const waits = vi.hoisted(() => [] as boolean[]);
vi.mock("@/lib/until-there", () => ({ askAgain: (_: () => void, urgent?: boolean) => (waits.push(!!urgent), () => {}) }));
vi.mock("react", async (real) => ({ ...(await real<typeof import("react")>()), useEffect: (run: () => void) => void run() })); // drawn without a browser
vi.mock("@/hooks/use-lasting", () => ({ useLasting: (on: boolean) => on && file.late }));

const load = async () => () => null;
const says = { loading: "Loading flood zones", failed: "Flood zones didn't load. Trying again." };
const key = (on = true) => renderToStaticMarkup(createElement(LayerPart, { load, on, props: {}, says }));
const map = () => renderToStaticMarkup(createElement(OnceThere, { load }, "patterns"));
beforeEach(() => void Object.assign(file, { Part: undefined, failed: false, gone: false, late: false }));

it("says so when what explains a layer is late, can't be had or is gone, and the layer isn't drawn without it", () => {
  expect([key(), map()]).toEqual(["", ""]);
  file.late = true;
  expect(key()).toContain("Loading flood zones");
  file.failed = true;
  expect(key()).toContain("Flood zones didn&#x27;t load");
  expect(map()).toBe("");
  file.gone = true;
  expect(key()).toContain("Reload the page to go on");
  expect(key()).toContain("<button");
  expect(map()).toBe("");
});

it("shows both once it's there, and nothing of a layer that's off", () => {
  file.Part = () => "what the patterns mean";
  expect([key(), map()]).toEqual(["what the patterns mean", "patterns"]);
  Object.assign(file, { Part: undefined, failed: true });
  expect(key(false)).toBe("");
});

it("asks for one that tells of a warning on its own, not with the others", () => {
  waits.length = 0;
  file.failed = true;
  const draw = (urgent?: boolean) => renderToStaticMarkup(createElement(LayerPart, { load, urgent, props: {} }));
  draw(true);
  const first = waits.splice(0);
  draw();
  expect([first.length > 0 && first.every(Boolean), waits.length > 0 && !waits.some(Boolean)]).toEqual([true, true]);
});
