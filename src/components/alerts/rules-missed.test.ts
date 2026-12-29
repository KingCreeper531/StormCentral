/** Android checks nothing in the page while the app is out of sight. Custom alerts have a turn only every half hour: one that was missed is made up as the app comes back. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";

const { ran, file } = vi.hoisted(() => {
  let come = () => {};
  const there = new Promise<void>((r) => (come = r));
  return { ran: [] as string[], file: { there, come } };
});
vi.mock("@/lib/alerting/engine", async (real) => ({ ...(await real<object>()), checkWarnings: async () => void ran.push("warnings") }));
vi.mock("./more-checks", async () => {
  await file.there;
  return { checkExtras: async () => {}, checkRules: async () => void ran.push("rules"), heldAbroad: () => [] };
});
vi.mock("./keep-my-place", () => ({ KeepMyPlace: () => null }));
vi.mock("./keep-widget", () => ({ KeepWidget: () => null }));
vi.mock("@/hooks/queries", async (real) => ({ ...(await real<object>()), useSession: () => ({ data: null }) }));
vi.mock("@/lib/platform", async (real) => ({ ...(await real<object>()), isNativeApp: () => true }));
vi.mock("@/lib/native/storm-alerts", () => ({ nativeAlertsAvailable: () => false, nativeAlerts: {} }));
vi.mock("@/lib/native/runner-bridge", () => ({ readShared: async () => null, writeShared: async () => {} }));
vi.mock("@/lib/alerting/notify-native", () => ({ askIfNeverAsked: async () => false, nativePermission: async () => "granted", showNativeNotification: async () => {} }));

let root: Root;
let sight: (seen: boolean) => Promise<void>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  const page = barePage();
  const seen = new Set<() => void>();
  const doc = Object.assign(document, {
    visibilityState: "visible",
    addEventListener: (type: string, f: () => void) => void (type === "visibilitychange" && seen.add(f)),
    removeEventListener: (_: string, f: () => void) => void seen.delete(f),
  });
  sight = (visible) =>
    act(async () => {
      Object.assign(doc, { visibilityState: visible ? "visible" : "hidden" });
      for (const f of [...seen]) f();
      await vi.advanceTimersByTimeAsync(0);
    });
  Object.assign(window, { location: { protocol: "https:", origin: "https://app.test" } });
  vi.stubGlobal("navigator", { language: "en-US", languages: ["en-US"] });
  const { useAlertsStore } = await import("@/store/alerts-store");
  const { useAppStore } = await import("@/store/app-store");
  const was = useAlertsStore.getInitialState();
  const rule = { id: "r", placeId: "a", metric: "gust", op: "above", value: 50, hours: 24, enabled: true };
  Object.assign(was, { hydrated: true, places: [{ id: "a", name: "Norman, OK", lat: 35.22, lon: -97.44 }], rules: [rule], settings: { ...was.settings, enabled: true } });
  useAlertsStore.setState(was);
  Object.assign(useAppStore.getInitialState(), { hydrated: true });
  useAppStore.setState({ hydrated: true });
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const rules = () => ran.filter((x) => x === "rules").length;

it("makes up a turn of the custom alerts that came while the app was out of sight, and only such a one", async () => {
  const { AlertChecks } = await import("./alert-checks");
  await act(async () => root.render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertChecks))));
  await act(() => vi.advanceTimersByTimeAsync(0));
  // Their code comes just as the app is out of sight.
  await sight(false);
  file.come();
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(rules()).toBe(0);
  await sight(true);
  expect(rules()).toBe(1);
  // Nothing missed: nothing to make up, however often somebody comes and goes.
  await sight(false);
  await sight(true);
  expect(rules()).toBe(1);
  // The next turn, missed too.
  await sight(false);
  await act(() => vi.advanceTimersByTimeAsync(31 * 60_000));
  expect(rules()).toBe(1);
  await sight(true);
  expect(rules()).toBe(2);
});
