import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([["", false], ["stand-in", false], ["choice", true], ["all", true]])("with NEXT_PUBLIC_OWN_FORECAST_FOR=%s everybody finds it in the list: %s", async (setting, offered) => {
  vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", setting);
  vi.stubGlobal("window", { location: { search: "" } });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.resetModules();
  expect((await import("./own-offered")).ownOffered()).toBe(offered);
  const { OWN_STANDS_IN, OWN_FOR_ALL } = await import("./own-forecast");
  expect([OWN_STANDS_IN, OWN_FOR_ALL]).toEqual([setting !== "", setting === "all"]);
});
