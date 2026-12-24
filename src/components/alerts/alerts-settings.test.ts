import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { useAlertsStore } from "@/store/alerts-store";
import { AlertsSettings } from "./alerts-settings";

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
