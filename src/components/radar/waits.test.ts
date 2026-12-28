import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { HttpError } from "@/lib/api/http-error";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { ChaserStreams } from "./chaser-streams";
import { ReportsTab } from "./reports-tab";
import { StormsTab } from "./storms-tab";
import { Waits } from "./waits";

type Asked = React.ComponentProps<typeof ChaserStreams>["streams"];
const first: Asked = { data: undefined, error: null, errorUpdateCount: 0, fetchStatus: "fetching" };
const words = (e: React.ReactElement) => renderToStaticMarkup(e).replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'");
const lists: [name: string, what: string, say: (q: Asked) => string][] = [
  ["a list on Radar", "the NEXRAD storm cells", (query) => words(createElement(Waits, { query, what: "the NEXRAD storm cells" }))],
  ["the Chasers tab", "the storm chaser streams", (streams) => words(createElement(ChaserStreams, { streams, chaserFor: () => null, onShowOnMap: () => {}, now: 0 }))],
];
afterEach(() => void vi.unstubAllGlobals());

it.each(lists)("%s: \"Loading\" only while the first answer is on its way", (_, what, say) => {
  const why = (q: Partial<Asked>) => say({ ...first, ...q } as Asked);
  expect(why({})).toBe("Loading");
  expect(why({ fetchStatus: "paused" })).toBe(`Couldn't load ${what}. Check your connection and try again.`);
  expect(why({ fetchStatus: "idle", error: new Error("Upstream 503"), errorUpdateCount: 1 })).toContain("The service isn't answering right now.");
  // Asked again, with the error cleared: a source that refuses would say "Loading" every two minutes.
  expect(why({ errorUpdateCount: 1 })).toBe(`Couldn't load ${what}. The service isn't answering right now. Try again in a few minutes.`);
  // Opened without a connection, nothing pauses: the tries just fail.
  vi.stubGlobal("navigator", { onLine: false });
  expect(why({})).toBe("Loading");
  expect(why({ errorUpdateCount: 1 })).toContain("Check your connection");
});

/** As on the page: a tab may ask for something itself. */
const client = new QueryClient();
/** Radar's tabs with one question in them. */
const tab = (Tab: typeof StormsTab | typeof ReportsTab, layers: { showStormReports?: true; showReports?: true }, q: Asked) =>
  createElement(QueryClientProvider, { client }, createElement(Tab, { data: { layers, radar: layers, loc: DEFAULT_LOCATION, storms: [], nearby: [], none: {}, lsr: { isPending: !q.data && !q.error, ...q }, nearPosts: q, typhoons: {} }, selection: null, onFocus: () => {} } as unknown as React.ComponentProps<typeof StormsTab>));
const tabs: [name: string, page: (q: Asked) => React.ReactElement][] = [
  ["Storms", (q) => tab(StormsTab, { showStormReports: true }, q)],
  ["Reports", (q) => tab(ReportsTab, { showStormReports: true }, q)],
  ["Reports (the spotters')", (q) => tab(ReportsTab, { showReports: true }, q)],
  ["Chasers", (streams) => createElement(ChaserStreams, { streams, chaserFor: () => null, onShowOnMap: () => {}, now: 0 })],
];

type Drawn = { textContent: string; nodeValue?: string; kids: Drawn[] };
/** A page that stays open, and what stands on it after each step. */
function open() {
  const at = barePage() as unknown as Drawn;
  const grow = (el: Drawn) => {
    const leave = (kid: Drawn) => void (el.kids = el.kids.filter((k) => k !== kid));
    const add = (kid: Drawn, before?: Drawn) => (leave(kid), el.kids.splice(before ? el.kids.indexOf(before) : el.kids.length, 0, kid));
    return Object.assign(el, { kids: [], appendChild: (kid: Drawn) => add(kid), insertBefore: add, removeChild: leave });
  };
  const make = document.createElement.bind(document) as unknown as (name: string) => Drawn;
  Object.assign(document, { createElement: (name: string) => grow(make(name)), createTextNode: (text: string) => Object.assign(make("#text"), { nodeValue: text, kids: [] }) });
  const root = createRoot(grow(at) as unknown as Element);
  const read = (el: Drawn): string => el.nodeValue ?? (el.textContent || el.kids.map(read).join(""));
  return { show: async (page: React.ReactElement) => (await act(async () => root.render(page)), read(at)), close: () => act(async () => root.unmount()) };
}

it.each(tabs)("the %s tab: a new try leaves the reason of the last one, until it has failed for another", async (_, page) => {
  const { show, close } = open();
  const say = (q: Partial<Asked>) => show(page({ ...first, ...q } as Asked));
  vi.stubGlobal("navigator", { onLine: true, languages: ["en-US"] });
  expect(await say({})).toContain("Loading");
  for (const [error, why] of [[new TypeError("Failed to fetch"), "Check your connection and try again."], [new HttpError("Upstream 503", 503, "/x"), "The service isn't answering right now."], [new DOMException("x", "TimeoutError"), "It took too long to answer."]] as const)
    for (const q of [{ error, fetchStatus: "idle" }, {}] as const) {
      const said = await say({ ...q, errorUpdateCount: 1 });
      expect(said).toContain(why);
      expect(said.match(/Couldn't load/g)).toHaveLength(1);
      expect(said).not.toContain("Loading");
    }
  await close();
});

it.each(tabs.slice(0, 3))("the %s tab: another view's or time's answer, standing in while a question that failed is asked again, doesn't bring \"Loading\" back", async (_, page) => {
  const { show, close } = open();
  const say = (q: object) => show(page({ ...first, ...q } as Asked));
  const other = { data: { reports: [] }, isPlaceholderData: true };
  const moved = await say(other);
  expect(moved).toContain("Loading");
  expect(moved).not.toContain("Couldn't load");
  for (const q of [{ error: new Error("Upstream 503"), fetchStatus: "idle" }, other]) {
    const said = await say({ ...q, errorUpdateCount: 1 });
    expect(said).toContain("The service isn't answering right now.");
    expect(said).not.toContain("Loading");
  }
  await close();
});

it("says what's missing in Spanish too", () => {
  const es = translator("es");
  for (const what of [...lists.map(([, w]) => w), "the NWS storm reports", "the spotter posts", "the live cameras", "the NHC storms"]) expect(es(what), what).toMatch(/^l[ao]s /);
});
