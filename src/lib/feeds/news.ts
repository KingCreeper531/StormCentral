import { cached } from "./cache";
import { parseNewsFeed, type ArticleBlock, type RawNewsItem } from "./news-parse";
import type { Feed } from "./types";
import { upstreamJson, upstreamText } from "./upstream";

/**
 * Weather news: the newest stories from a few free feeds, merged, de-duplicated
 * and tagged by topic. Headlines, publishers, times and links; the full text
 * only from public-domain sources (U.S. government works: NOAA, NASA), whose
 * stories can be read on Storm Central. Every other story opens on its
 * publisher's site: its text isn't ours to republish.
 */

export type NewsTopic = "severe" | "tropical" | "winter" | "flood" | "heat" | "fire" | "climate" | "science";

export interface NewsItem {
  id: string;
  title: string;
  url: string;
  /** ISO time; items without one are dropped. */
  published: string;
  /** Who published the story ("NOAA", "Reuters"). */
  publisher: string;
  /** Which of our sources it came from (NEWS_SOURCES' id). */
  source: string;
  summary: string | null;
  topics: NewsTopic[];
  /** The full article, for public-domain sources whose feed carries it (read on our site); otherwise null. */
  body: ArticleBlock[] | null;
  /** Storm Central's own stories: the official data each was written from. */
  sourceLinks?: { name: string; url: string }[];
}

export interface NewsResponse {
  items: NewsItem[];
  /** Sources that couldn't be read this time (the rest still show). */
  unavailable: string[];
  updated: string;
}

interface NewsSource {
  id: string;
  /** Shown as the publisher when the item doesn't name its own. */
  name: string;
  url: string;
  /** Keep only items that look like weather (for feeds that also carry other news). */
  weatherOnly?: boolean;
  /** Default topic for every item (NASA's natural hazards are all hazards). */
  topic?: NewsTopic;
  /** A U.S. government source: its articles are in the public domain, so their full text can be shown here. */
  publicDomain?: boolean;
}

const GOOGLE_QUERY =
  '(weather OR tornado OR hurricane OR "tropical storm" OR blizzard OR "winter storm" OR "severe storms" OR "flash flood" OR "heat wave" OR "National Weather Service") when:2d';

export const NEWS_SOURCES: readonly NewsSource[] = [
  // Top stories from across US outlets (Google News search; each item names its publisher).
  { id: "google", name: "Google News", url: `https://news.google.com/rss/search?q=${encodeURIComponent(GOOGLE_QUERY)}&hl=en-US&gl=US&ceid=US:en` },
  { id: "noaa", name: "NOAA", url: "https://www.noaa.gov/rss.xml", weatherOnly: true, publicDomain: true },
  { id: "nasa", name: "NASA Earth Observatory", url: "https://earthobservatory.nasa.gov/feeds/natural-hazards.rss", publicDomain: true },
  { id: "yale", name: "Yale Climate Connections", url: "https://yaleclimateconnections.org/feed/", weatherOnly: true },
];

/** Topics by keyword, checked on the headline and summary. Order is the order they're listed in. */
const TOPICS: [NewsTopic, RegExp][] = [
  ["severe", /\b(tornado(e?s)?|twister|severe (storm|weather|thunderstorm)s?|supercell|hail(storm)?|derecho|damaging winds?|storm prediction center)\b/i],
  ["tropical", /\b(hurricane|tropical (storm|depression|cyclone|wave)|typhoon|cyclone|storm surge|landfall|national hurricane center)\b/i],
  ["winter", /\b(snow(fall|storm|y)?|blizzard|winter storm|ice storm|freez(e|ing)|sleet|nor'?easter|lake[- ]effect|wind chill|arctic (air|blast|cold)|polar vortex|cold (snap|wave))\b/i],
  ["flood", /\b(flood(s|ing|ed)?|flash flood|atmospheric river|heavy rain(fall)?|downpours?|mudslides?|landslides?)\b/i],
  ["heat", /\b(heat ?waves?|extreme heat|heat (index|advisory|warning|dome)|record (heat|high|warmth)|drought|dry spell)\b/i],
  ["fire", /\b(wild ?fires?|brush ?fires?|red flag|fire weather|burn(ed|ing)? acres|smoke)\b/i],
  ["climate", /\b(climate|el ni[ñn]o|la ni[ñn]a|global warming|warmest (year|month)|emissions|sea level)\b/i],
  ["science", /\b(forecast(ing)? model|satellite|radar|research(ers)?|scientists?|study|noaa|nasa|meteorolog(y|ists?))\b/i],
];

const WEATHER = /\b(weather|storms?|forecast|tornado|hurricane|tropical|snow|rain|flood|heat|cold|wind|wildfire|drought|climate|el ni[ñn]o|la ni[ñn]a|temperature|blizzard|ice|hail|lightning|thunder|sea level|atmospher\w*|meteorolog\w*|national weather service)\b/i;

export const topicsOf = (text: string): NewsTopic[] => TOPICS.filter(([, re]) => re.test(text)).map(([t]) => t);
export const isWeather = (text: string) => WEATHER.test(text);

/** "Headline - Publisher" (Google News) → "Headline". */
function withoutPublisher(title: string, publisher: string | null) {
  if (!publisher) return title;
  const suffix = ` - ${publisher}`;
  return title.endsWith(suffix) ? title.slice(0, -suffix.length).trim() : title;
}

/** A headline reduced to its words, to spot the same story from two outlets. */
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 3));

/** Two headlines about the same story: most of the shorter one's words are in the other. */
export function sameStory(a: string, b: string): boolean {
  const wa = words(a), wb = words(b);
  const [small, big] = wa.size <= wb.size ? [wa, wb] : [wb, wa];
  if (small.size < 3) return a.toLowerCase() === b.toLowerCase();
  let shared = 0;
  for (const w of small) if (big.has(w)) shared++;
  return shared / small.size >= 0.7;
}

/** A short, stable id for an item (its URL hashed). */
function idOf(url: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * Storm Central's own stories, written twice a day from official data (stories/ in the repo; the workflow
 * keeps them in stories.json on the stories-data branch, which GitHub serves with CORS for the phone too).
 */
export const OWN_STORIES_URL = "https://raw.githubusercontent.com/KingCreeper531/StormCentral/stories-data/stories.json";
const STORY_TOPICS: Record<string, NewsTopic | null> = { severe: "severe", tropical: "tropical", winter: "winter", flood: "flood", heat: "heat", fire: "fire", wind: null, outlook: "severe", other: null };

interface OwnStory {
  id: string;
  headline: string;
  dek: string;
  topic: string;
  region: string;
  importance: number;
  paragraphs: string[];
  published: string;
  sourceLinks: { name: string; url: string }[];
}

/** stories.json's stories as news items: read on our site, credited to the data they came from. */
export function ownStoryItems(raw: unknown): NewsItem[] {
  const stories = (raw as { stories?: unknown })?.stories;
  if (!Array.isArray(stories)) return [];
  return (stories as OwnStory[])
    .filter((s) => s && typeof s.id === "string" && /^[\w-]{1,120}$/.test(s.id) && typeof s.headline === "string" && Array.isArray(s.paragraphs) && Number.isFinite(Date.parse(s.published)))
    .map((s) => {
      const topics = topicsOf(`${s.headline} ${s.dek}`);
      const own = STORY_TOPICS[s.topic];
      if (own && !topics.includes(own)) topics.unshift(own);
      return {
        id: s.id,
        title: s.headline,
        url: `https://www.stormcentralwx.com/article?id=${encodeURIComponent(s.id)}`,
        published: new Date(s.published).toISOString(),
        publisher: "Storm Central",
        source: "stormcentral",
        summary: s.dek || null,
        topics,
        body: s.paragraphs.filter((p) => typeof p === "string" && p.trim()).map((text) => ({ type: "p" as const, text })),
        sourceLinks: (s.sourceLinks ?? []).filter((l) => l && typeof l.name === "string" && /^https:\/\//.test(l.url)),
      };
    });
}

/** How many items to serve, and how old an item can be. */
export const MAX_ITEMS = 60;
export const MAX_AGE_MS = 7 * 86_400_000;

/**
 * Merges the sources' items: weather only where asked, newest first, one per story, within MAX_AGE_MS of `now`.
 * Storm Central's own stories (`own`) come first when two cover the same news.
 */
export function mergeNews(bySource: { source: NewsSource; items: RawNewsItem[] }[], now = Date.now(), own: NewsItem[] = []): NewsItem[] {
  const all: NewsItem[] = [];
  for (const { source, items } of bySource) {
    for (const it of items) {
      if (!it.published) continue;
      const age = now - Date.parse(it.published);
      // A few minutes ahead is clock skew; much further is a bad date.
      if (age > MAX_AGE_MS || age < -3_600_000) continue;
      const title = withoutPublisher(it.title, it.publisher);
      const text = `${title} ${it.summary ?? ""}`;
      if (source.weatherOnly && !isWeather(text)) continue;
      const topics = topicsOf(text);
      if (source.topic && !topics.includes(source.topic)) topics.unshift(source.topic);
      all.push({
        id: idOf(it.url),
        title,
        url: it.url,
        published: it.published,
        publisher: it.publisher ?? source.name,
        source: source.id,
        summary: it.summary,
        topics,
        body: source.publicDomain ? it.body : null,
      });
    }
  }
  all.sort((a, b) => b.published.localeCompare(a.published));
  const fresh = (i: NewsItem) => {
    const age = now - Date.parse(i.published);
    return age <= MAX_AGE_MS && age >= -3_600_000;
  };
  const kept: NewsItem[] = own.filter(fresh);
  for (const item of all) {
    if (kept.length >= MAX_ITEMS) break;
    if (kept.some((k) => k.url === item.url || sameStory(k.title, item.title))) continue;
    kept.push(item);
  }
  return kept.sort((a, b) => b.published.localeCompare(a.published)).slice(0, MAX_ITEMS);
}

/** GET /api/news: the newest weather stories. */
export const newsFeed: Feed<NewsResponse> = {
  path: "/api/news",
  maxAge: 600,
  load: () =>
    cached("news", 10 * 60_000, async () => {
      // Most news feeds send no CORS headers (noCors: the phone's native HTTP in the Android app).
      const [results, own] = await Promise.all([
        Promise.allSettled(NEWS_SOURCES.map((s) => upstreamText(s.url, { timeoutMs: 10_000, noCors: true }))),
        upstreamJson<unknown>(OWN_STORIES_URL, { timeoutMs: 10_000 }).then(ownStoryItems, () => null),
      ]);
      const read = results.flatMap((r, i) => (r.status === "fulfilled" ? [{ source: NEWS_SOURCES[i]!, items: parseNewsFeed(r.value, NEWS_SOURCES[i]!.url) }] : []));
      if (!read.length && !own?.length) throw new Error("No news feed could be read");
      return {
        items: mergeNews(read, Date.now(), own ?? []),
        unavailable: [...NEWS_SOURCES.filter((_, i) => results[i]!.status === "rejected").map((s) => s.name), ...(own ? [] : ["Storm Central stories"])],
        updated: new Date().toISOString(),
      };
    }),
};
