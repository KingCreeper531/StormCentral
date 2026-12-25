import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { preloadPart } from "@/hooks/use-part";
import { useOpening } from "@/hooks/use-opening";
import { OpeningLead } from "../opening";
import { AlertBanner } from "./alert-banner";
import { PlaceHeader } from "./place-header";
import { RedBar } from "./red-bar";
import { loadRedBar, RedWarning } from "./red-warning";
import { UnderWarnings } from "./under-warnings";

const place = vi.hoisted(() => ({ example: false }));
// The place the store starts with stands for one the reader chose.
vi.mock("@/lib/first-visit", async (real) => ({ ...(await real<object>()), isExample: () => place.example }));

const page = vi.hoisted(() => ({ path: "/news", late: false, about: null as string | null }));
vi.mock("@/hooks/use-lasting", () => ({ useLasting: (on: boolean) => on && page.late }));
vi.mock("./page-place", () => ({ usePagePlace: (pick: (s: { name: string | null }) => unknown) => pick({ name: page.about }) }));
vi.mock("next/navigation", () => ({ usePathname: () => page.path, useRouter: () => ({ push: () => {} }) }));

// The clock stands at noon: near midnight the bar names the day too ("until Thu 12:10 AM").
vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 12) });
const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const alert = (event: string, o: Partial<WeatherAlert> = {}) =>
  ({ id: event, event, tags: [], rank: 100, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), motion: null, geometry: null, ...o }) as unknown as WeatherAlert;
const draw = (el: React.ReactNode, alerts?: WeatherAlert[]) => {
  const client = new QueryClient();
  if (alerts) client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: at(0) });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, el));
};

/** What Daily and Radar open with. */
const Daily = () => createElement(OpeningLead, { model: useOpening({ estimate: false }), size: "bar" });

describe("the red warning's bar", () => {
  // Around midnight the times come with their day.
  beforeEach(() => void vi.useFakeTimers({ now: Date.parse("2026-05-20T18:00:00Z"), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  const bar = (...alerts: WeatherAlert[]) => draw(createElement(RedBar), alerts);

  it("says what to do and until when", () => {
    const html = bar(alert("Tornado Warning"));
    expect(html).toContain("Take cover now");
    expect(html).toMatch(/Tornado Warning until (\w{3} )?\d/);
    expect(html).toContain("Open radar");
    // The practice warning goes by it, so as not to say the same one again.
    expect(html).toContain('data-red-bar="Tornado Warning"');
  });

  it("says nothing of the example's place while its warnings are asked for: there's no notice of them to show", () => {
    Object.assign(page, { path: "/alerts", late: true });
    expect(draw(createElement(RedBar))).toContain("data-red-bar");
    place.example = true;
    expect(draw(createElement(RedBar))).not.toContain("data-red-bar");
    place.example = false;
    Object.assign(page, { path: "/news", late: false });
  });

  it("names its place where the page's top names another one", () => {
    expect(bar(alert("Tornado Warning"))).not.toContain("Norman, OK: ");
    page.about = "Moore, Oklahoma";
    expect(draw(createElement(PlaceHeader))).toMatch(/Moore, Oklahoma/);
    expect(draw(createElement(PlaceHeader))).not.toMatch(/Norman/);
    expect(bar(alert("Tornado Warning"))).toMatch(/Norman, OK: Tornado Warning until (\w{3} )?\d/);
    page.about = null;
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

  it("says that warnings are being checked, once that takes a moment, on the alerts', the history's and the spotters' pages only", () => {
    const client = new QueryClient();
    const got = Date.now() - 180 * 60_000;
    client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [], updated: at(-180) }, { updatedAt: got });
    const on = (path: string, late = true) => {
      Object.assign(page, { path, late });
      const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(RedBar)));
      Object.assign(page, { path: "/news", late: false });
      return html;
    };
    for (const path of ["/alerts", "/history", "/community", "/community/scorecard"]) {
      expect(on(path), path).toMatch(/Checking warnings\. Last checked /);
      expect(on(path, false), path).not.toContain("Checking warnings");
    }
    // The history of another town: whose warnings.
    page.about = "Moore, Oklahoma";
    expect(on("/history").replace(/<[^>]*>/g, "")).toContain(`${DEFAULT_LOCATION.name}: Checking warnings. Last checked `);
    page.about = null;
    expect(on("/history")).not.toContain(DEFAULT_LOCATION.name);
    for (const path of ["/settings", "/news", "/news/read", "/login", "/pro", "/privacy"]) expect(on(path), path).not.toContain("Checking warnings");
  });

  it("says how old \"nothing\" has become once the services refuse, as Daily, Radar and Air do, and in the end that it can't be checked", () => {
    page.path = "/alerts";
    const shows = (min: number, error: Error | null, screen: React.ComponentType = RedBar, failed = 0) => {
      const client = new QueryClient();
      const queryKey = qk.localAlerts(DEFAULT_LOCATION);
      const got = Date.now() - min * 60_000;
      client.getQueryCache().build(client, { queryKey }).setState({ status: error ? "error" : "success", data: { alerts: [], updated: at(-min) }, dataUpdatedAt: got, error, errorUpdatedAt: error ? Date.now() - failed * 60_000 : 0, errorUpdateCount: error ? 3 : 0, fetchStatus: "idle" });
      const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(screen)));
      return /Warnings as of [^,]+, the weather service isn(?:'|&#x27;)t answering|We can(?:'|&#x27;)t check warnings right now/.exec(html)?.[0].replace("&#x27;", "'") ?? null;
    };
    const refused = new Error("403");
    for (const screen of [RedBar, Daily, AlertBanner]) {
      expect(shows(1, refused, screen)).toBeNull();
      expect(shows(3, null, screen)).toBeNull();
      expect(shows(3, refused, screen)).toMatch(/^Warnings as of \d/);
      expect(shows(3, refused, screen, 2.5)).toBeNull();
      expect(shows(11, refused, screen)).toBe("We can't check warnings right now");
    }
    page.path = "/settings";
    expect(shows(3, refused)).toBeNull();
    page.path = "/news";
  });

  it("asks newcomers whether they're at the example's place, and says what to do there", () => {
    place.example = true;
    const html = bar(alert("Tornado Warning"));
    expect(html).toMatch(/on-warn.*Norman, OK: Tornado Warning until \d.*Are you there\? Take cover now\. In a mobile home or outdoors: go to the closest sturdy building\./);
    expect(bar(alert("Severe Thunderstorm Warning"))).not.toContain("data-red-bar");
    // On the Pro page too, whose own voice is quiet about an example.
    expect(draw(createElement(RedBar, { told: true }), [alert("Tornado Warning")])).toContain('role="status"');
    place.example = false;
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
