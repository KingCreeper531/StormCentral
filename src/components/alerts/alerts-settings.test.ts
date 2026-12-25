import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { lastCheckText } from "@/lib/native/last-check";
import { CURRENT_PLACE_ID } from "@/lib/alerting/types";
import { DEFAULT_ALERT_SETTINGS, useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { AlertsSettings, NativeStatus } from "./alerts-settings";

it("says which custom alert a switch and a delete button belong to", () => {
  const rule = { placeId: "p1", op: "above", hours: 24, enabled: true } as const;
  Object.assign(useAlertsStore.getInitialState(), {
    hydrated: true,
    places: [{ id: "p1", name: "Moore, OK", lat: 35.34, lon: -97.49 }],
    rules: [
      { ...rule, id: "r1", metric: "gust", value: 20 },
      { ...rule, id: "r2", metric: "temp", value: 30 },
    ],
  });
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertsSettings)));
  const named = (start: string) => [...html.matchAll(new RegExp(`aria-label="(${start}[^"]*)"`, "g"))].map((m) => m[1]);
  expect(new Set(named("Delete alert: ")).size).toBe(2);
  const switches = named("On, ");
  expect(new Set(switches).size).toBe(2);
  expect(switches[0]).toContain("Moore, OK");
});

it("says what Android's last check found, or only when it ran", () => {
  const line = (more: object) =>
    renderToStaticMarkup(createElement(NativeStatus, { status: { allowed: true, batteryUnrestricted: true, lastRun: Date.now(), lastResult: null, ...more } })).match(/last ran [^<]*/)?.[0];
  const check = { lastCheck: '{"watched":1,"known":1,"warnings":0,"sent":0,"problems":[]}' };
  expect(line({ ...check, say: lastCheckText })).toContain("(none of the warnings you chose for 1 place).");
  expect(line({ lastResult: "no active warnings for 1 place", say: lastCheckText })).toContain("(none of the warnings you chose for 1 place).");
  // Neither codes nor an old sentence as they are: without its words, or with something it can't read.
  for (const more of [check, { lastResult: "all quiet", say: lastCheckText }]) expect(line(more)).toMatch(/^last ran [^(]*\.$/);
});

it("says that notifications need a place while there's only the example, never that its warnings come", () => {
  const shown = (source: "default" | "search", exampleWatched = false) => {
    Object.assign(useAppStore.getInitialState(), { hydrated: true, exampleWatched, location: { ...useAppStore.getInitialState().location, source } });
    Object.assign(useAlertsStore.getInitialState(), { hydrated: true, places: [], rules: [{ id: "r", placeId: CURRENT_PLACE_ID, metric: "gust", op: "above", value: 20, hours: 24, enabled: true }], settings: { ...DEFAULT_ALERT_SETTINGS, enabled: true } });
    return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertsSettings)));
  };
  const example = shown("default");
  expect(example).toContain("Notifications need a place.");
  expect(example).toContain("Where are you?</button>");
  expect(example).toContain("I live in Norman");
  expect(example).toContain("Waiting for a place to watch");
  expect(example).not.toContain("start at Norman");
  expect(example).not.toContain("Selected location (Norman");
  // For whom they go on: for which place, and the same way to choose.
  const before = shown("default", true);
  expect(before).toContain("Notifications are on for Norman, OK.");
  expect(before).toContain("Is this your place? Say where you are.</button>");
  expect(before).toContain("I live in Norman");
  expect(before).not.toContain("Waiting for a place to watch");
  const own = shown("search");
  expect(own).not.toContain("Notifications are on for");
  expect(own).not.toContain("Notifications need a place.");
  expect(own).toContain("start at Norman, OK");
});

it("has the practice right after the notifications, where somebody looks who thinks about warnings", () => {
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertsSettings)));
  const at = ["Notify me", "Practice a tornado warning", "More notifications", "Saved places", "Custom alerts"].map((x) => html.indexOf(x));
  expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(at[0]).toBeGreaterThan(0);
});
