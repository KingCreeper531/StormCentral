import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import { storyOnPage } from "@/hooks/later-queries";
import type { NewsItem } from "@/lib/feeds/news";
import { NewsReader } from "./news-reader";

const page = vi.hoisted(() => ({ id: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams({ id: page.id }), useRouter: () => ({}), usePathname: () => "/news/read" }));

const NOW = Date.parse("2026-12-23T08:00:00Z");
const story = (id: string, over: Partial<NewsItem> = {}): NewsItem => ({
  id,
  title: `Headline of ${id}`,
  url: `https://app.example/${id}`,
  published: "2026-12-22T08:00:00.000Z",
  publisher: "Storm Central",
  source: "stormcentral",
  summary: null,
  topics: ["flood"],
  body: [{ type: "p", text: `All of ${id}.` }],
  picture: null,
  ...over,
});

/** The page's words, with this list loaded and these stories answered for by themselves. */
function read(id: string, list: NewsItem[], alone: Record<string, NewsItem | null> = {}) {
  page.id = id;
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const client = new QueryClient();
  client.setQueryData(qk.news, { items: list, unavailable: [], updated: new Date(NOW).toISOString() });
  for (const [key, item] of Object.entries(alone)) client.setQueryData(qk.newsStory(key), { item });
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(NewsReader)));
  return { busy: html.includes("aria-busy"), text: html.replace(/<[^>]*>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ") };
}

describe("a story's page", () => {
  afterEach(() => vi.useRealTimers());

  it("shows a story of last week that no longer has a place in the list", () => {
    expect(read("old", [story("new")]).busy).toBe(true);
    const { busy, text } = read("old", [story("new")], { old: story("old") });
    expect(busy).toBe(false);
    expect(text).toContain("All of old.");
  });

  it("says that a story is gone only when it is, without a promise that isn't true for each kind", () => {
    const { text } = read("gone", [story("new")], { gone: null });
    expect(text).toContain("This story isn't available anymore");
    expect(text).toContain("Our own stories stay for a week.");
    expect(text).not.toContain("Stories stay in the news for a week.");
    expect(read("", [story("new")]).text).toContain("This story isn't available anymore");
  });

  it("leads from an outlet's story to ours about it, wherever ours is", () => {
    const outlet = story("outlet", { source: "google", publisher: "KOCO", body: null, ours: "old" });
    expect(read("outlet", [outlet], { old: story("old") }).text).toMatch(/Our story about this .*Headline of old/);
  });

  it("says when the forecast on it is out of date", () => {
    const forecast = (ends: string) => read("f", [story("f", { source: "nws", publisher: "NWS Topeka, KS", ends })]).text;
    expect(forecast("2026-12-23T07:00:00.000Z")).toContain("This forecast is out of date.");
    expect(forecast("2026-12-23T20:00:00.000Z")).not.toContain("This forecast is out of date.");
  });

  it("stays open when a refresh no longer has the story, and follows it when it is brought up to date", () => {
    const open = story("a");
    const newer = story("a", { title: "Brought up to date" });
    expect(storyOnPage("a", undefined, undefined, open)).toBe(open);
    expect(storyOnPage("a", undefined, null, open)).toBe(open);
    expect(storyOnPage("a", newer, undefined, open)).toBe(newer);
    expect(storyOnPage("a", undefined, newer, open)).toBe(newer);
    // Another story's address: the open one has nothing to do with it.
    expect(storyOnPage("b", undefined, null, open)).toBeNull();
  });
});
