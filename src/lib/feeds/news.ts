import { cached } from "./cache";
import { isFeed, parseNewsFeed, type ArticleBlock, type RawNewsItem } from "./news-parse";
import { storedPicture, type NewsPicture } from "./news-pictures";
import { spcOutlook } from "./news-spc";
import type { Feed } from "./types";
import { upstreamJson, upstreamText } from "./upstream";
import { trueNow } from "./true-time";

/**
 * Weather news: the newest stories from a few free feeds, merged, de-duplicated
 * and tagged by topic. Our own stories and works of the U.S. government (the
 * National Weather Service, NOAA, NASA) are read on Storm Central in full, with
 * the pictures that are theirs. An outlet's text and pictures belong to it: its
 * stories get a page with the headline, the outlet, the time and a button that
 * leads there.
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
  /** The full article, for our own stories and public-domain sources whose feed carries it; otherwise null. */
  body: ArticleBlock[] | null;
  /** The picture at the top, ours or the government's own; never an outlet's. */
  picture: NewsPicture | null;
  /** Storm Central's own stories: the official data each was written from. */
  sourceLinks?: { name: string; url: string }[];
  /** An outlet's story: the id of one of ours that is certainly about the same storm or fire. */
  ours?: string;
  /** An official forecast: when it ends. It isn't news after that. */
  ends?: string;
}

export interface NewsResponse {
  items: NewsItem[];
  /** Sources that couldn't be read this time (the rest still show). */
  unavailable: string[];
  updated: string;
}

/** GET /api/news?id=: one story, or null when there is none anymore. */
export interface NewsStoryResponse {
  item: NewsItem | null;
}

interface NewsSource {
  id: string;
  /** Shown as the publisher when the item doesn't name its own. */
  name: string;
  url: string;
  /** Keep only items that look like weather (for feeds that also carry other news). */
  weatherOnly?: boolean;
  /** Keep only items on a weather topic, not just any science (for feeds about all of it). */
  topicOnly?: boolean;
  /** Default topic for every item. */
  topic?: NewsTopic;
  /** A U.S. government source: its articles are in the public domain, so they can be shown here in full. */
  publicDomain?: boolean;
}

/** The Storm Prediction Center's forecasts as they come out. Its newest outlook is shown when severe storms are likely (news-spc.ts). */
const SPC_FEED = { name: "Storm Prediction Center", url: "https://www.spc.noaa.gov/products/spcrss.xml" };

const GOOGLE_QUERY =
  '(weather OR tornado OR hurricane OR "tropical storm" OR blizzard OR "winter storm" OR "severe storms" OR "flash flood" OR "heat wave" OR "National Weather Service") when:2d';

export const NEWS_SOURCES: readonly NewsSource[] = [
  // Top stories from across US outlets (Google News search; each item names its publisher).
  { id: "google", name: "Google News", url: `https://news.google.com/rss/search?q=${encodeURIComponent(GOOGLE_QUERY)}&hl=en-US&gl=US&ceid=US:en` },
  { id: "noaa", name: "NOAA", url: "https://www.noaa.gov/rss.xml", weatherOnly: true, publicDomain: true },
  // Once the Earth Observatory's natural hazards. The address now leads to NASA's news on every kind of science.
  { id: "nasa", name: "NASA", url: "https://earthobservatory.nasa.gov/feeds/natural-hazards.rss", topicOnly: true, publicDomain: true },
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
  /** Maps kept with the story: the first goes at the top, the next into the text. Stories from before there were any have none. */
  pictures?: unknown[];
}

/** After which paragraph a story's second picture goes. */
const SECOND_PICTURE_AFTER = 2;

const publishedAt = (s: { published: string }) => Number.isFinite(Date.parse(s.published));
const listOf = <T>(raw: unknown, key: string): T[] => {
  const list = (raw as Record<string, unknown> | null)?.[key];
  return Array.isArray(list) ? (list as T[]).filter((x) => x && typeof x === "object") : [];
};
const paragraphs = (texts: unknown): ArticleBlock[] =>
  (Array.isArray(texts) ? texts : []).filter((p): p is string => typeof p === "string" && !!p.trim()).map((text) => ({ type: "p", text: text.trim() }));

/** stories.json's stories as news items: read on our site, credited to the data they came from. */
export function ownStoryItems(raw: unknown): NewsItem[] {
  return listOf<OwnStory>(raw, "stories")
    .filter((s) => typeof s.id === "string" && /^[\w-]{1,120}$/.test(s.id) && typeof s.headline === "string" && Array.isArray(s.paragraphs) && publishedAt(s))
    .map((s) => {
      const topics = topicsOf(`${s.headline} ${s.dek}`);
      const own = STORY_TOPICS[s.topic];
      if (own && !topics.includes(own)) topics.unshift(own);
      const [picture = null, ...more] = (Array.isArray(s.pictures) ? s.pictures : []).map(storedPicture).filter((p) => p !== null);
      const body = paragraphs(s.paragraphs);
      if (body.length) body.splice(SECOND_PICTURE_AFTER, 0, ...more.map((p) => ({ type: "picture" as const, picture: p })));
      return {
        id: s.id,
        title: s.headline,
        url: `https://www.stormcentralwx.com/article?id=${encodeURIComponent(s.id)}`,
        published: new Date(s.published).toISOString(),
        publisher: "Storm Central",
        source: "stormcentral",
        summary: s.dek || null,
        topics,
        body,
        picture,
        sourceLinks: (s.sourceLinks ?? []).filter((l) => l && typeof l.name === "string" && /^https:\/\//.test(l.url)),
      };
    });
}

/** A National Weather Service office's own picture story, gathered by the same job (stories/offices.ts). */
interface OfficeStory {
  id: string;
  publisher: string;
  title: string;
  paragraphs: string[];
  published: string;
  /** When the forecast in it is over. */
  ends: string;
  url: string;
  picture: unknown;
}

/** stories.json's Weather Service stories as news items, each until its forecast is over. */
export function officeStoryItems(raw: unknown): NewsItem[] {
  return listOf<OfficeStory>(raw, "offices")
    .filter(
      (s) =>
        typeof s.id === "string" && /^[\w-]{1,120}$/.test(s.id) && typeof s.title === "string" && typeof s.publisher === "string" &&
        /^https:\/\/www\.weather\.gov\//.test(s.url) && publishedAt(s) && Number.isFinite(Date.parse(s.ends)),
    )
    .map((s) => {
      const body = paragraphs(s.paragraphs);
      return {
        id: s.id,
        title: s.title,
        url: s.url,
        published: new Date(s.published).toISOString(),
        publisher: s.publisher,
        source: "nws",
        summary: body[0]?.type === "p" ? body[0].text : null,
        topics: topicsOf(`${s.title} ${body.map((b) => (b.type === "p" ? b.text : "")).join(" ")}`),
        body,
        picture: storedPicture(s.picture),
        ends: new Date(s.ends).toISOString(),
      };
    })
    .filter((s) => s.body.length > 0);
}

/**
 * The storms and fires our stories name, as the official data names them ("storm:Melissa", "fire:Aspen Acres Fire:Colorado"),
 * each with the newest story about it. The job writes them down (stories/main.ts), so nothing is guessed from words here.
 */
export function namedEvents(raw: unknown): Map<string, string> {
  const events = new Map<string, string>();
  const stories = listOf<OwnStory & { events?: unknown }>(raw, "stories").filter((s) => typeof s.id === "string" && publishedAt(s));
  for (const s of stories.sort((a, b) => b.published.localeCompare(a.published)))
    for (const e of Array.isArray(s.events) ? s.events : []) if (typeof e === "string" && !events.has(e)) events.set(e, s.id);
  return events;
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The states, longest name first, so that "West Virginia" isn't read as Virginia. */
const STATES =
  "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming"
    .split("|")
    .sort((a, b) => b.length - a.length);
const STATE = new RegExp(`\\b(${STATES.join("|")})\\b`, "gi");
/** After "Aspen Acres Fire": the people who put fires out, not a fire. */
const FIRE_SERVICE = "(?!\\W+(and rescue|rescue|department|dept|district|protection|authority|station|company|chief|marshal|academy|hall|house|crews?|fighters?|safety|weather)\\b)";

/**
 * Whether a headline is certainly about a storm or fire our data names. A storm's name has to stand after what it is
 * ("Hurricane Ida"). Fires are named after a place nearby, and many places share a name, so the fire's state has to be
 * there, and no other one.
 */
export function namesEvent(title: string, event: string): boolean {
  const [kind, name = "", state = ""] = event.split(":");
  if (name.length < 3) return false;
  if (kind === "storm") return new RegExp(`\\b(hurricane|typhoon|cyclone|(sub)?tropical (storm|depression))\\s+${escaped(name)}\\b`, "i").test(title);
  if (kind !== "fire" || !state) return false;
  const fire = new RegExp(`\\b${escaped(name)}\\b${FIRE_SERVICE}`, "gi");
  // The name itself may hold a state's ("Texas Creek Fire").
  const states = [...title.replace(fire, " ").matchAll(STATE)].map((m) => m[1]!.toLowerCase());
  return title.search(fire) >= 0 && states.length > 0 && states.every((s) => s === state.toLowerCase());
}

/** How many items to serve, and how old an item can be. */
export const MAX_ITEMS = 60;
export const MAX_AGE_MS = 7 * 86_400_000;
/**
 * Places kept for others, or a week of our own stories would fill the list: this many for official ones, and at most
 * this many for stories that can only be read elsewhere, as long as there are ENOUGH_TO_READ here.
 */
const OFFICIAL_PLACES = 18;
const OUTLET_PLACES = 12;
const ENOUGH_TO_READ = 30;

/** Something that happened, not a forecast that ours and the Weather Service's own cover: a headline about damage, injuries, deaths, rescues... */
const HAPPENED =
  /\b(kill(s|ed)?|dead(ly)?|dies?|died|deaths?|fatal(ity|ities)?|injur(y|ies|ed)|hurt|missing|trapped|rescue[ds]?|evacuat\w+|damag\w+|destroy\w*|devastat\w+|collaps\w+|destruction|wreckage|outages?|without power|state of emergency|confirm(s|ed)|landfall|aftermath|survivors?)\b/i;
export const happened = (title: string) => HAPPENED.test(title);

const newest = (a: NewsItem, b: NewsItem) => b.published.localeCompare(a.published);

interface FreshNews {
  /** Storm Central's own. */
  ours: NewsItem[];
  /** The Weather Service's, NOAA's and NASA's. */
  government: NewsItem[];
  /** Read at the outlet. */
  outlets: NewsItem[];
}

/**
 * Every story there is now, newest first: about the weather, not older than MAX_AGE_MS, and no forecast that is over.
 * `events` are the storms and fires our own stories (`own`) name (namedEvents).
 */
export function freshNews(
  bySource: { source: NewsSource; items: RawNewsItem[] }[],
  now = trueNow(),
  own: NewsItem[] = [],
  { official = [], events = new Map() }: { official?: NewsItem[]; events?: ReadonlyMap<string, string> } = {},
): FreshNews {
  const fresh = (i: { published: string; ends?: string }) => {
    const age = now - Date.parse(i.published);
    // A few minutes ahead is clock skew; much further is a bad date.
    return age <= MAX_AGE_MS && age >= -3_600_000 && !(i.ends && Date.parse(i.ends) <= now);
  };
  const government: NewsItem[] = official.filter(fresh);
  const outlets: NewsItem[] = [];
  for (const { source, items } of bySource) {
    for (const it of items) {
      if (!it.published || !fresh({ published: it.published })) continue;
      const title = withoutPublisher(it.title, it.publisher);
      // NOAA's site has put its own trial pages in the feed.
      if (/^test\b/i.test(title)) continue;
      const text = `${title} ${it.summary ?? ""} ${it.tags ?? ""}`;
      if (source.weatherOnly && !isWeather(text)) continue;
      const topics = topicsOf(text);
      if (source.topicOnly && !topics.some((t) => t !== "science")) continue;
      if (source.topic && !topics.includes(source.topic)) topics.unshift(source.topic);
      const ours = source.publicDomain ? undefined : [...events].find(([event]) => namesEvent(title, event))?.[1];
      (source.publicDomain ? government : outlets).push({
        id: idOf(it.url),
        title,
        url: it.url,
        published: it.published,
        publisher: it.publisher ?? source.name,
        source: source.id,
        summary: it.summary,
        topics,
        body: source.publicDomain ? it.body : null,
        picture: source.publicDomain ? it.picture : null,
        ...(ours && { ours }),
      });
    }
  }
  return { ours: own.filter(fresh).sort(newest), government: government.sort(newest), outlets: outlets.sort(newest) };
}

/**
 * The list: one item per story, and places for each kind. What can be read here comes first when two cover the same
 * news: Storm Central's own stories, then the official ones. A story without a place keeps its page (newsFeed's `id`).
 */
export function newsList({ ours, government, outlets }: FreshNews): NewsItem[] {
  const different = (kept: readonly NewsItem[], i: NewsItem) => !kept.some((k) => k.url === i.url || sameStory(k.title, i.title));
  const add = (kept: NewsItem[], item: NewsItem) => (different(kept, item) && different(ours, item) ? [...kept, item] : kept);
  const governmentKept = government.reduce(add, [] as NewsItem[]);
  const readable = ours.length + governmentKept.length;
  // News of what happened gets an outlet's places first, then the newest of the rest.
  const elsewhere = [...outlets]
    .sort((a, b) => Number(happened(b.title)) - Number(happened(a.title)) || newest(a, b))
    .reduce((kept, item) => (different(governmentKept, item) ? add(kept, item) : kept), [] as NewsItem[])
    .slice(0, Math.max(OUTLET_PLACES, ENOUGH_TO_READ - readable));

  const officialPlaces = Math.max(OFFICIAL_PLACES, MAX_ITEMS - elsewhere.length - ours.length);
  const list = [...elsewhere, ...governmentKept.slice(0, officialPlaces)].slice(0, MAX_ITEMS);
  return [...list, ...ours.slice(0, MAX_ITEMS - list.length)].sort(newest);
}

/** The list from what the feeds sent (freshNews, newsList). */
export const mergeNews = (...from: Parameters<typeof freshNews>): NewsItem[] => newsList(freshNews(...from));

/** Everything the feeds have, and the list made of it. */
const readNews = () =>
  cached("news", 10 * 60_000, async (): Promise<{ list: NewsResponse; all: FreshNews }> => {
    // Most news feeds send no CORS headers (noCors: the phone's native HTTP in the Android app).
    const feed = async (url: string) => {
      const xml = await upstreamText(url, { timeoutMs: 10_000, noCors: true });
      if (!isFeed(xml)) throw new Error("Not a feed");
      return xml;
    };
    const [results, spc, stories] = await Promise.all([
      Promise.allSettled(NEWS_SOURCES.map((s) => feed(s.url))),
      feed(SPC_FEED.url).catch(() => null),
      upstreamJson<unknown>(OWN_STORIES_URL, { timeoutMs: 10_000 }).catch(() => null),
    ]);
    const read = results.flatMap((r, i) => (r.status === "fulfilled" ? [{ source: NEWS_SOURCES[i]!, items: parseNewsFeed(r.value, NEWS_SOURCES[i]!.url) }] : []));
    const own = ownStoryItems(stories);
    if (!read.length && !own.length) throw new Error("No news feed could be read");
    const outlook = spc ? spcOutlook(spc) : null;
    const all = freshNews(read, trueNow(), own, { official: [...officeStoryItems(stories), ...(outlook ? [outlook] : [])], events: namedEvents(stories) });
    return {
      all,
      list: {
        items: newsList(all),
        unavailable: [
          ...NEWS_SOURCES.filter((_, i) => results[i]!.status === "rejected").map((s) => s.name),
          ...(spc ? [] : [SPC_FEED.name]),
          ...(stories ? [] : ["Storm Central stories"]),
        ],
        updated: new Date(trueNow()).toISOString(),
      },
    };
  });

/** GET /api/news: the newest weather stories, or with ?id= one story, which needn't be in the list. */
export const newsFeed: Feed<NewsResponse | NewsStoryResponse> = {
  path: "/api/news",
  maxAge: 600,
  load: async (params) => {
    const { list, all } = await readNews();
    const id = params.get("id");
    if (id == null) return list;
    return { item: [...all.ours, ...all.government, ...all.outlets].find((i) => i.id === id) ?? null };
  },
};
