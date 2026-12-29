import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("@/lib/platform");
  vi.doUnmock("./storm-alerts");
});

const HAS = { features: ["warnings", "canada"] };
it.each([
  ["a browser", false, false, null, false],
  ["the app", true, true, async () => HAS, false],
  ["one from before December 2026", true, true, async () => ({ features: ["warnings"] }), true],
  ["one that names nothing", true, true, async () => ({}), true],
  ["one without checks of its own", true, false, null, true],
  ["one that doesn't answer", true, true, async () => Promise.reject(new Error("x")), true],
])("%s", async (_, native, available, status, usOnly) => {
  vi.resetModules();
  vi.doMock("@/lib/platform", () => ({ isNativeApp: () => native }));
  vi.doMock("./storm-alerts", () => ({ nativeAlertsAvailable: () => available, nativeAlerts: { status } }));
  const { askUsOnly, useUsOnly } = await import("./us-only");
  expect(useUsOnly.getState().usOnly).toBeNull();
  askUsOnly();
  await vi.waitFor(() => expect(useUsOnly.getState().usOnly).toBe(usOnly));
});
