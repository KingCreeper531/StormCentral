import { afterEach, describe, expect, it, vi } from "vitest";
import { isPlayApp } from "./platform";

const app = (native: boolean, ...plugins: string[]) =>
  vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => native, PluginHeaders: plugins.map((name) => ({ name })) } });

afterEach(() => vi.unstubAllGlobals());

describe("isPlayApp", () => {
  it("knows the Google Play version by its plugin", () => {
    app(true, "App", "PlayStore");
    expect(isPlayApp()).toBe(true);
  });
  it("is false in the GitHub version, in older ones without its updater, and on the web", () => {
    app(true, "App", "AppUpdater");
    expect(isPlayApp()).toBe(false);
    app(true, "App");
    expect(isPlayApp()).toBe(false);
    vi.stubGlobal("window", {});
    expect(isPlayApp()).toBe(false);
  });
});
