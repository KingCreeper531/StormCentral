import { afterEach, describe, expect, it, vi } from "vitest";
import { MODE_CODE, onceOpen } from "./mode-parts";

const mapCode = vi.hoisted(() => {
  let came = () => {};
  return { asked: 0, promise: new Promise<void>((ok) => (came = ok)), came: () => came() };
});
vi.mock("../radar/radar-map-came", () => ({ radarMapCame: mapCode.promise }));
vi.mock("../modes/severe-mode-file", () => ({ start: () => null, radarMap: () => (mapCode.asked++, Promise.resolve(null)), radarMapFile: () => (mapCode.asked++, Promise.resolve(null)) }));

describe("the other modes' code", () => {
  afterEach(() => void vi.restoreAllMocks());
  const tick = () => new Promise((r) => setTimeout(r));

  it("waits until the open mode's own is in", async () => {
    let come: (Part: React.ComponentType) => void = () => {};
    vi.spyOn(MODE_CODE, "severe").mockReturnValue(new Promise((r) => (come = r)));
    const begin = vi.fn();
    onceOpen("severe", begin);
    await tick();
    expect(begin).not.toHaveBeenCalled();
    // The radar's map is a file of its own, and the largest: others would share the line with it.
    come(() => null);
    await tick();
    // Nor does this ask for it: the page does, once its first picture is seen.
    expect(mapCode.asked).toBe(0);
    expect(begin).not.toHaveBeenCalled();
    mapCode.came();
    await tick();
    expect(begin).toHaveBeenCalledOnce();
  });

  it("isn't asked for once another mode is opened, and comes when the open one's can't be had", async () => {
    vi.spyOn(MODE_CODE, "severe").mockRejectedValue(new Error("offline"));
    const [left, stayed] = [vi.fn(), vi.fn()];
    onceOpen("severe", left)();
    onceOpen("severe", stayed);
    await tick();
    expect(left).not.toHaveBeenCalled();
    expect(stayed).toHaveBeenCalledOnce();
  });
});

describe("the code of our own map", () => {
  const asked = vi.fn();
  /** The page's first code, where the head's script (lib/opening-boot) has said whose the maps are. Whether it asks for that code. */
  async function opens(ownMap?: boolean) {
    asked.mockClear();
    vi.resetModules();
    vi.doMock("../map/own-map-protocol", () => (asked(), {}));
    vi.stubGlobal("window", { __ownMap: ownMap, location: { search: "" }, localStorage: { getItem: () => null }, addEventListener: () => {} });
    vi.stubGlobal("navigator", { language: "en", languages: ["en"] });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
    vi.stubGlobal("document", {});
    const m = await import("./mode-parts");
    for (const mode of Object.keys(m.MODE_CODE) as (keyof typeof m.MODE_CODE)[]) vi.spyOn(m.MODE_CODE, mode).mockResolvedValue(() => null);
    m.loadOpeningCode();
    // Where it should come, however long a busy machine takes; where it shouldn't, a moment.
    await vi.waitFor(() => expect(asked).toHaveBeenCalled(), { timeout: ownMap ? 15_000 : 300 }).catch(() => {});
    return asked.mock.calls.length > 0;
  }
  afterEach(() => {
    vi.doUnmock("../map/own-map-protocol");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("comes with the page's first script where that map is on, beside the open mode's, and never where it's off", async () => {
    expect(await opens(true)).toBe(true);
    expect(await opens(false)).toBe(false);
    expect(await opens()).toBe(false);
  });
});

describe("the radar's page when the app opens", () => {
  /** The page as it opens at this address, with a clock that stands still, and whether its code has been handed over. */
  async function opens(search: string) {
    vi.resetModules();
    const page = () => null;
    const start = vi.fn(() => page);
    vi.doMock("../modes/severe-mode-file", () => ({ start, radarMapFile: () => Promise.resolve(null) }));
    vi.stubGlobal("window", { location: { search }, localStorage: { getItem: () => null }, addEventListener: () => {} });
    vi.stubGlobal("navigator", { language: "en", languages: ["en"] });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
    vi.stubGlobal("document", {});
    const m = await import("./mode-parts");
    await import("../modes/severe-mode-file");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    if (search) m.loadOpeningCode();
    const there = vi.fn();
    void m.MODE_CODE.severe().then(there);
    return { m, there, page, start };
  }
  afterEach(() => (vi.useRealTimers(), void vi.unstubAllGlobals()));
  /** Whatever else is on its way has long come by then. */
  const aWhile = () => new Promise<void>((r) => {
    const id = setInterval(() => (clearInterval(id), r()), 300);
  });

  it("waits until the loading screen has shown the warning", async () => {
    const { m, there, page, start } = await opens("?mode=severe");
    await aWhile();
    expect(there).not.toHaveBeenCalled();
    // Its code hasn't even run.
    expect(start).not.toHaveBeenCalled();
    m.warningSaid();
    await aWhile();
    expect(there).toHaveBeenCalledWith(page);
  });

  it("comes after a moment all the same", async () => {
    const { there } = await opens("?mode=severe");
    await aWhile();
    vi.advanceTimersByTime(350);
    await aWhile();
    expect(there).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    await aWhile();
    expect(there).toHaveBeenCalledOnce();
  });

  it("doesn't wait when somebody comes from another page", async () => {
    const { there } = await opens("");
    await aWhile();
    expect(there).toHaveBeenCalledOnce();
  });
});
