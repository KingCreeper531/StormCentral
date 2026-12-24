import { afterEach, describe, expect, it, vi } from "vitest";
import { MODE_CODE, onceOpen } from "./mode-parts";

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
    come(() => null);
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
  /** The page's first script, with the map switched on or off for everybody and `saved` in this browser. Whether it asks for that code. */
  async function opens(forAll: string, search = "", saved: string | null = null) {
    asked.mockClear();
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OWN_MAP_URL", "https://map.example");
    vi.stubEnv("NEXT_PUBLIC_OWN_MAP", forAll);
    vi.doMock("../map/own-map-protocol", () => (asked(), {}));
    vi.stubGlobal("window", { location: { search }, localStorage: { getItem: () => null }, addEventListener: () => {} });
    vi.stubGlobal("localStorage", { getItem: () => saved });
    vi.stubGlobal("navigator", { language: "en", languages: ["en"] });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
    vi.stubGlobal("document", {});
    const m = await import("./mode-parts");
    for (const mode of Object.keys(m.MODE_CODE) as (keyof typeof m.MODE_CODE)[]) vi.spyOn(m.MODE_CODE, mode).mockResolvedValue(() => null);
    m.loadOpeningCode();
    await vi.waitFor(() => expect(asked).toHaveBeenCalled(), { timeout: 300 }).catch(() => {});
    return asked.mock.calls.length > 0;
  }
  afterEach(() => {
    vi.doUnmock("../map/own-map-protocol");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("comes with the page's first script where that map is on, beside the open mode's", async () => {
    expect(await opens("on")).toBe(true);
    expect(await opens("", "?ownmap=on")).toBe(true);
    expect(await opens("", "", "on")).toBe(true);
  });

  it("is never asked for where it's off", async () => {
    expect(await opens("")).toBe(false);
    expect(await opens("on", "?ownmap=off")).toBe(false);
    expect(await opens("on", "", "off")).toBe(false);
  });
});
