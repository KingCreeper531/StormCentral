import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { ChaserStreams } from "./chaser-streams";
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

it("says what's missing in Spanish too", () => {
  const es = translator("es");
  for (const what of [...lists.map(([, w]) => w), "the NWS storm reports", "the spotter posts", "the live cameras", "the NHC storms"]) expect(es(what), what).toMatch(/^l[ao]s /);
});
