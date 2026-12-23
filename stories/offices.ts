/**
 * The National Weather Service's own picture stories: every local office writes a few a day, a map with a short text,
 * free to use. Each run takes them from the offices with the most serious warnings out, one per office, and keeps
 * them until their forecast is over. They are shown whole and unchanged, as the office's words.
 */
import type { StoredPicture } from "../src/lib/feeds/news-pictures";
import { plainText } from "../src/lib/feeds/news-parse";
import { STATE_NAMES } from "../shorts/narration";
import { fetchPicture, fileName, saveDrawn, type Get, type Save } from "./pictures";
import type { Studio } from "./studio";

const NWS = "https://api.weather.gov";

/** One story as stories.json has it (read by src/lib/feeds/news.ts). */
export interface OfficeStory {
  id: string;
  office: string;
  publisher: string;
  title: string;
  paragraphs: string[];
  published: string;
  ends: string;
  url: string;
  picture: StoredPicture;
}

/** What the API has for each. */
interface RawStory {
  startTime?: string;
  endTime?: string;
  updateTime?: string;
  title?: string;
  description?: string;
  altText?: string;
  priority?: boolean;
  order?: number;
  download?: string;
}

/** How serious each kind of warning is. Anything else out counts a little. */
const WEIGHT: [RegExp, number][] = [
  [/^(tornado|hurricane|extreme wind|storm surge|tsunami) warning$/i, 8],
  [/^(blizzard|ice storm|flash flood|tropical storm) warning$/i, 6],
  [/^(winter storm|severe thunderstorm|high wind|extreme cold|extreme heat|excessive heat) warning$/i, 5],
  [/^(tornado|hurricane) watch$/i, 5],
  [/^(flood|red flag|freeze|dust storm|snow squall|lake effect snow) warning$/i, 3],
  [/ watch$/i, 2],
];
/** Alerts about the sea or the beach: not what this news is about. A plain "Storm Warning" is one for ships. */
const AT_SEA = /\b(marine|gale|small craft|seas|surf|rip current|beach|freezing spray|low water)|^(hurricane force wind|storm) (warning|watch)$/i;

type Alert = { properties?: { event?: string; parameters?: { VTEC?: string[] }; geocode?: { UGC?: string[] } } };

/** The offices with the most serious alerts on land out now, the most first. Each kind of alert counts once per office. */
export function busiestOffices(alerts: readonly Alert[]): string[] {
  const events = new Map<string, Set<string>>();
  for (const { properties: p } of alerts) {
    // "/O.NEW.KSGF.SV.W.0433.…/": who issued it. The offices outside the lower 48 start with P or T.
    const office = /^\/\w\.\w{3}\.[KPT](\w{3})\./.exec(p?.parameters?.VTEC?.[0] ?? "")?.[1];
    const onLand = (p?.geocode?.UGC ?? []).some((z) => z.slice(0, 2) in STATE_NAMES);
    if (!office || !p?.event || !onLand || AT_SEA.test(p.event)) continue;
    events.set(office, (events.get(office) ?? new Set()).add(p.event));
  }
  const score = (names: Set<string>) => [...names].reduce((n, name) => n + (WEIGHT.find(([re]) => re.test(name))?.[1] ?? 1), 0);
  return [...events].map(([office, names]) => ({ office, score: score(names) })).sort((a, b) => b.score - a.score || a.office.localeCompare(b.office)).map((o) => o.office);
}

/** Titles that say nothing away from the office's own page. */
const BARE = /^((mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow|this (week|weekend)|weather story|headlines?|graphic|overview|[\w-]+ forecast|[\w-]+ outlook|(daily )?(decision support )?briefing|(daily |forecast |weather )*summary)\W*$/i;
/** Advice, the sea, records and calls for volunteers: useful there, but no news of the day. */
const NOT_NEWS = /\b(marine|boat\w*|small craft|rip currents?|beach\w*|tides?|surf|safety|tips|prepare\w*|guide|travel(er|ing)\b.*\?|climate|cocorahs|volunteers?|spotter|outreach|how to|did you know)\b/i;
/** Pictures with photos in them, which don't say whose they are, and posters of advice. */
const PHOTO = /\b(photo\w*|famil(y|ies)|person|man|woman|child(ren)?|dogs?|cats?|pets?|pipes|stock)\b/i;
const NEWS = /\b(tornado\w*|severe|storms?|blizzard|snow\w*|ice|icy|freez\w+|sleet|flood\w*|rain\w*|wind\w*|hurricane|tropical|heat|hot|cold|chills?|fire|smoke|fog|warnings?|watch|advisory)\b/i;
const MIN_WORDS = 18;

const HOUR = 3_600_000;
/** Older than this, or over sooner than this: not worth a place. */
const MAX_AGE = 24 * HOUR;
const MIN_LEFT = 4 * HOUR;
/** Some stay up for weeks; the news keeps none longer than this. */
const MAX_LIFE = 48 * HOUR;

/** An office's text as paragraphs: its own line breaks where they end a sentence or a list item, not where a line was just full. */
export function officeParagraphs(description: string): string[] {
  const out: string[] = [];
  let open = false;
  for (const raw of description.split("\n")) {
    const line = plainText(raw).replace(/\p{Extended_Pictographic}\uFE0F?|\uFE0F|(?<=^|\s)#\w+/gu, "").trim();
    const item = /^[•♦*▪◦-]\s*/.exec(line);
    const text = item ? line.slice(item[0].length).trim() : line;
    if (!text) {
      open = false;
      continue;
    }
    if (open && !item) out[out.length - 1] += ` ${text}`;
    else out.push(text);
    // A full line of about 60 characters without an end goes on in the next one.
    open = !item && text.length > 50 && !/[.!?:;…)]$/.test(text);
  }
  // Greetings, and links to the page this was made for.
  return out.filter((p) => !/^(good (morning|afternoon|evening)|hello|happy \w+)\W*$/i.test(p) && !/\b(social media pages|for more (info|information|details)\b[^.]*\b(visit|see))\b/i.test(p));
}

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** The office's best story for the news, or null: fresh, about weather on land, and with something to say. */
export function pickStory(stories: readonly RawStory[], now: number): RawStory | null {
  const good = stories.filter((s) => {
    const [updated, ends] = [Date.parse(s.updateTime ?? ""), Date.parse(s.endTime ?? "")];
    if (!s.title?.trim() || !s.description || !s.download?.startsWith(`${NWS}/offices/`)) return false;
    // Some say they were updated in 1970.
    if (!(now - updated < MAX_AGE) || !(updated <= now + HOUR) || !(ends - now > MIN_LEFT)) return false;
    if (BARE.test(s.title.trim()) || NOT_NEWS.test(s.title) || PHOTO.test(s.altText ?? "") || !NEWS.test(`${s.title} ${s.description}`)) return false;
    return words(officeParagraphs(s.description).join(" ")) >= MIN_WORDS;
  });
  const rank = (s: RawStory) => (s.priority ? 0 : 10) + (NEWS.test(s.title!) ? 0 : 5) + (s.order ?? 9);
  return good.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** How many offices to ask, how many new stories to take, and how many to keep in all. */
const ASK = 16;
const TAKE = 8;
export const KEEP = 14;

/** San Juan writes in English and Spanish at once, which reads as neither. */
const LEFT_OUT = ["SJU"];

/** This run's stories from the busiest offices, with their pictures made and saved. An office that fails is left out. */
export async function officeStories(get: Get, studio: Studio, save: Save, now = Date.now(), log: (line: string) => void = console.warn): Promise<OfficeStory[]> {
  const json = async <T>(url: string) => {
    const res = await get(url);
    if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
    return (await res.json()) as T;
  };
  const alerts = await json<{ features?: Alert[] }>(`${NWS}/alerts/active?status=actual&message_type=alert`);
  const offices = busiestOffices(alerts.features ?? []).filter((o) => !LEFT_OUT.includes(o)).slice(0, ASK);
  const out: OfficeStory[] = [];
  for (const office of offices) {
    if (out.length >= TAKE) break;
    try {
      const story = pickStory((await json<{ stories?: RawStory[] }>(`${NWS}/offices/${office}/weatherstories`)).stories ?? [], now);
      if (!story) continue;
      const place = (await json<{ name?: string }>(`${NWS}/offices/${office}`)).name?.replace(/^NWS\s+/, "").trim() || office;
      const original = await fetchPicture(get, story.download!);
      if (!original) continue;
      const file = fileName(`nws-${office.toLowerCase()}`, `${story.download} ${story.updateTime}`);
      const title = story.title!.replace(/\s+/g, " ").trim();
      const url = `https://www.weather.gov/${office.toLowerCase()}`;
      const alt = plainText(story.altText ?? "").trim();
      out.push({
        id: file,
        office,
        publisher: `NWS ${place}`,
        // Many are just "Flood Watch": with the place it is a headline, and two offices' aren't taken for one story.
        title: `${place}: ${title}`,
        paragraphs: officeParagraphs(story.description!),
        published: new Date(story.updateTime!).toISOString(),
        ends: new Date(Math.min(Date.parse(story.endTime!), Date.parse(story.updateTime!) + MAX_LIFE)).toISOString(),
        url,
        picture: {
          file,
          ...saveDrawn(file, await studio.draw(original), save),
          alt: (alt || `Picture from the National Weather Service in ${place}: ${title}`).slice(0, 1900),
          caption: null,
          credit: `National Weather Service, ${place}`,
          creditUrl: url,
        },
      });
    } catch (err) {
      log(`No story from the Weather Service's ${office}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return out;
}

/** The kept stories with this run's: one per office, none whose forecast is over, newest first. */
export function mergeOffices(previous: readonly OfficeStory[], fresh: readonly OfficeStory[], now = Date.now()): OfficeStory[] {
  const asked = new Set(fresh.map((s) => s.office));
  return [...fresh, ...previous.filter((s) => !asked.has(s.office))]
    .filter((s) => Date.parse(s.ends) > now)
    .sort((a, b) => b.published.localeCompare(a.published))
    .slice(0, KEEP);
}
