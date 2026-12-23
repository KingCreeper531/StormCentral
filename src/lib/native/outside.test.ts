import { afterEach, describe, expect, it, vi } from "vitest";
import { openOutsidePage, opensOutsidePages, outsideUrl } from "./outside";

/** The bridge every desktop app has had since 0.1; `door` is what 0.8 added. */
const desktop = (door?: (url: string, look?: unknown) => Promise<boolean>) => ({
  stormcentralDesktop: { platform: "win32", setTrayStatus() {}, showWindow() {}, getSettings: async () => ({}), setSettings: async () => ({}), ...(door && { openOutsidePage: door }) },
});
const page = { documentElement: { dataset: { theme: "light" } }, querySelector: () => ({ getAttribute: () => "#12213c" }) };

afterEach(() => vi.unstubAllGlobals());

describe("outsideUrl", () => {
  it("takes https only", () => {
    expect(outsideUrl("https://www.example.com/a?b=1")).toBe("https://www.example.com/a?b=1");
    expect(outsideUrl("http://www.example.com/a")).toBe("https://www.example.com/a");
    for (const bad of ["javascript:alert(1)", "http://www.example.com:8080/", "https://a:b@www.example.com/", "file:///x", "no address"]) expect(outsideUrl(bad), bad).toBeNull();
  });
});

describe("openOutsidePage", () => {
  it("leaves the link alone on the web and in apps from before 0.8", async () => {
    vi.stubGlobal("window", {});
    expect(opensOutsidePages()).toBe(false);
    vi.stubGlobal("window", desktop());
    expect(opensOutsidePages()).toBe(false);
    expect(await openOutsidePage("https://www.example.com/")).toBe(false);
  });

  it("hands the desktop app the address and how its bar should look", async () => {
    const door = vi.fn(async () => true);
    vi.stubGlobal("window", desktop(door));
    vi.stubGlobal("document", page);
    expect(opensOutsidePages()).toBe(true);
    expect(await openOutsidePage("http://www.example.com/a")).toBe(true);
    expect(door).toHaveBeenCalledWith("https://www.example.com/a", { bar: "#12213c", lang: "en" });
    expect(await openOutsidePage("javascript:alert(1)")).toBe(false);
    expect(door).toHaveBeenCalledTimes(1);
  });

  it("says so when the app didn't open it, so the link opens as before", async () => {
    vi.stubGlobal("document", page);
    vi.stubGlobal("window", desktop(async () => false));
    expect(await openOutsidePage("https://www.example.com/")).toBe(false);
    vi.stubGlobal("window", desktop(() => Promise.reject(new Error("Not allowed"))));
    expect(await openOutsidePage("https://www.example.com/")).toBe(false);
  });
});
