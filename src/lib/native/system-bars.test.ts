import { afterEach, describe, expect, it, vi } from "vitest";
import { barStyle, barStyles, setSystemBars } from "./system-bars";

const setStyle = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isPluginAvailable: () => true },
  SystemBars: { setStyle },
  SystemBarsStyle: { Dark: "DARK", Light: "LIGHT" },
  SystemBarType: { StatusBar: "StatusBar", NavigationBar: "NavigationBar" },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  setStyle.mockClear();
});

describe("system bar icons", () => {
  it("are light on the navy frame and dark on the pale sky", () => {
    expect(barStyle("#12213c")).toBe("DARK");
    expect(barStyle("#101c34")).toBe("DARK");
    expect(barStyle("#d7e6f5")).toBe("LIGHT");
    expect(barStyle("#173354")).toBe("DARK");
    expect(barStyle("#f3f4f6")).toBe("LIGHT");
  });

  it("stay light over the window's own dark background, where the page isn't behind the bar", () => {
    expect(barStyles("#d7e6f5", "#f3f4f6", { top: 24, bottom: 48 })).toEqual({ status: "LIGHT", navigation: "LIGHT" });
    expect(barStyles("#d7e6f5", "#f3f4f6", { top: 0, bottom: 0 })).toEqual({ status: "DARK", navigation: "DARK" });
  });

  it("do nothing on the web", async () => {
    vi.stubGlobal("window", {});
    setSystemBars("#12213c", "#12213c");
    await new Promise((r) => setTimeout(r, 0));
    expect(setStyle).not.toHaveBeenCalled();
  });

  it("are set for each bar in the Android app, once per change", async () => {
    const probe = { style: {}, isConnected: true, getBoundingClientRect: () => ({ height: 24, width: 48 }) };
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true } });
    vi.stubGlobal("document", { createElement: () => probe, documentElement: { appendChild: () => {} } });
    setSystemBars("#d7e6f5", "#12213c");
    setSystemBars("#d7e6f5", "#12213c");
    await vi.waitFor(() => expect(setStyle).toHaveBeenCalledTimes(2));
    expect(setStyle).toHaveBeenNthCalledWith(1, { style: "LIGHT", bar: "StatusBar" });
    expect(setStyle).toHaveBeenNthCalledWith(2, { style: "DARK", bar: "NavigationBar" });
  });
});
