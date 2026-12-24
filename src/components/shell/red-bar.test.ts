import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { preloadPart } from "@/hooks/use-part";
import { RedBar } from "./red-bar";
import { loadRedBar, RedWarning } from "./red-warning";
import { UnderWarnings } from "./under-warnings";

const page = vi.hoisted(() => ({ path: "/news" }));
vi.mock("next/navigation", () => ({ usePathname: () => page.path, useRouter: () => ({ push: () => {} }) }));

const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const alert = (event: string, o: Partial<WeatherAlert> = {}) =>
  ({ id: event, event, tags: [], rank: 100, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), motion: null, geometry: null, ...o }) as unknown as WeatherAlert;
const draw = (el: React.ReactNode, alerts?: WeatherAlert[]) => {
  const client = new QueryClient();
  if (alerts) client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: at(0) });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, el));
};

describe("the red warning's bar", () => {
  const bar = (...alerts: WeatherAlert[]) => draw(createElement(RedBar), alerts);

  it("says what to do and until when", () => {
    const html = bar(alert("Tornado Warning"));
    expect(html).toContain("Take cover now");
    expect(html).toMatch(/Tornado Warning until \d/);
    expect(html).toContain("Open radar");
  });

  it("says that warnings can't be checked where the page is about warnings, not on News and Settings", () => {
    const client = new QueryClient();
    const key = qk.localAlerts(DEFAULT_LOCATION);
    client.getQueryCache().build(client, { queryKey: key }).setState({ status: "error", error: new Error("offline"), errorUpdatedAt: Date.now(), errorUpdateCount: 5, fetchFailureCount: 5 });
    const on = (path: string) => {
      page.path = path;
      return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(RedBar)));
    };
    for (const path of ["/alerts", "/history", "/community"]) expect(on(path), path).toContain("We can&#x27;t check warnings right now");
    for (const path of ["/settings", "/news", "/news/read"]) expect(on(path), path).not.toContain("check warnings");
    page.path = "/news";
  });

  it("is for what the opening counts as red, while it lasts", () => {
    expect(bar(alert("Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] }))).toContain("data-red-bar");
    for (const other of [alert("Severe Thunderstorm Warning"), alert("Tornado Watch"), alert("Tornado Warning", { expires: at(-1), ends: at(-1) })]) expect(bar(other), other.event).not.toContain("data-red-bar");
    expect(bar()).not.toContain("data-red-bar");
  });
});

it("isn't in the page React goes over first, even when its code is there already: the server's has none", async () => {
  await preloadPart(loadRedBar);
  expect(draw(createElement(RedWarning), [alert("Tornado Warning")])).toBe("");
});

it("holds a page back until it's known whether a warning goes above it", () => {
  const page = createElement(UnderWarnings, null, "the page");
  expect(draw(page)).not.toContain("the page");
  expect(draw(page, [])).toContain("the page");
});
