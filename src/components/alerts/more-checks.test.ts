/** The checks beside the warnings' have a file of their own (./more-checks). Nothing may wait for it, and nothing may be left out because it came late. */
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
  return {
    checkExtras: async (_cfg: unknown, _io: unknown, _asks: unknown, want: Record<string, boolean>) => void ran.push(...Object.keys(want).filter((k) => want[k])),
    checkRules: async (cfg: { rules: unknown[] }) => void ran.push(`${cfg.rules.length} rule`),
    heldAbroad: () => [],
  };
});
vi.mock("./keep-my-place", () => ({ KeepMyPlace: () => null }));
vi.mock("@/hooks/queries", async (real) => ({ ...(await real<object>()), useSession: () => ({ data: null }) }));

let root: Root;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  const page = barePage();
  Object.assign(window, { location: { protocol: "https:", origin: "https://app.test" }, Notification: { permission: "granted" } });
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("navigator", { language: "en-US", languages: ["en-US"] });
  const { useAlertsStore } = await import("@/store/alerts-store");
  const { useAppStore } = await import("@/store/app-store");
  const rule = { id: "r", placeId: "a", metric: "gust", op: "above", value: 50, hours: 24, enabled: true };
  const was = useAlertsStore.getInitialState();
  Object.assign(was, { hydrated: true, places: [{ id: "a", name: "Norman, OK", lat: 35.22, lon: -97.44 }], rules: [rule], settings: { ...was.settings, enabled: true, lightning: { enabled: true, radiusKm: 16 } } });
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

it("a warning doesn't wait for them, and they run once as soon as their code is there", async () => {
  const { AlertChecks } = await import("./alert-checks");
  await act(async () => root.render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertChecks))));
  expect(ran).toEqual(["warnings"]);
  // The file still isn't there two rounds on.
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(ran).toEqual(["warnings", "warnings", "warnings"]);
  file.come();
  await act(async () => void (await vi.waitFor(() => expect(ran.length).toBeGreaterThan(4))));
  expect([...ran.slice(3)].sort()).toEqual(["1 rule", "lightning"]);
  // From here on they have their own turns.
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(ran.filter((x) => x === "lightning")).toHaveLength(2);
});
