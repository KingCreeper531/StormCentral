import { withClock } from "../clock";
import { translator, type Translator, type Vars } from "../i18n/core";
import { PUBLIC_APP_URL } from "../platform";

/**
 * The pictures shown with news stories: only the government's own and the ones kept with Storm Central's stories
 * (stories/pictures.ts). An outlet's pictures belong to it and are never shown.
 */
export interface NewsPicture {
  /** Where it is: https on a government site, or one of ours (`/api/news/pictures/…`). `pictureUrl` makes it an address to load. */
  src: string;
  /** A copy about 800 px wide, for phones. */
  medium: string | null;
  /** A copy about 240 px wide, for the list. Without one the list shows no picture, or it would load the big one. */
  small: string | null;
  /** The size of `src`, so its place is kept while it loads. */
  width: number;
  height: number;
  /** What it shows, for someone who can't see it. */
  alt: string;
  /** What it shows, under it. Null when the headline already says so. */
  caption: string | null;
  credit: string;
  /** Its page at the source, or the picture itself there. */
  creditUrl: string | null;
  /** What goes into the {gaps} of `alt` and `caption` (pictureText). Only our own stories' pictures have them. */
  vars?: Record<string, string>;
}

// ─── Whose picture is it ────────────────────────────────────────────────────

/** Sites whose pictures may be loaded, with everything under them. */
const PICTURE_SITES = ["noaa.gov", "weather.gov"];

/** An address of a picture on a government site, or null. */
export function officialPictureUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    const known = PICTURE_SITES.some((s) => u.hostname === s || u.hostname.endsWith(`.${s}`));
    return known && u.protocol === "https:" && !u.port && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** US government bodies as they stand in picture credits; an office's name may follow ("NOAA Fisheries"). */
const AGENCY =
  /^(the )?(NOAA|NWS|NASA|USGS|FEMA|USDA|NIFC|National Oceanic and Atmospheric Administration|National Weather Service|National Hurricane Center|Storm Prediction Center|Weather Prediction Center|Climate Prediction Center|National Ocean Service|(U\.?S\.? )(Geological Survey|Forest Service|Coast Guard|Army|Navy|Air Force|Department of [A-Z]\w+)|National Park Service|Bureau of Land Management|National Interagency Fire Center)(?=$|[\s'’-])/i;
/** Universities and people work with the agencies and are credited under their names ("NOAA Cooperative Institute", "NOAA Sea Grant"). */
const NOT_ITS_OWN = /\b(universit\w*|college|cooperative|institute|sea grant|grantees?|partners?|volunteers?|contractors?|funded|getty|photo|image|copyright)\b|©/i;
/** The agencies' offices and missions that are known by one word. Any other word after an agency is somebody else's name ("NOAA CIRA" is a university's). */
const ONE_WORD =
  /^(Fisheries|Satellites|Research|NESDIS|NWS|OAR|OMAO|NOS|NMFS|NCEI|NHC|SPC|WPC|CPC|OPC|AOML|PMEL|GFDL|NSSL|GLERL|Goddard|Ames|Langley|Landsat|MODIS|Aqua|Terra|HVO|AVO|CVO)$/;
/** What an office's longer name ends with ("Monterey Bay National Marine Sanctuary"), which a person's doesn't. */
const OFFICE = /\b(services?|centers?|sanctuary|office|fisheries|laborator(y|ies)|lab|survey|program|division|administration|satellites?|research|exploration|nesdis|nws|corps|landsat|earth observatory|forest)$/i;

/**
 * Whether a credit names nobody but the US government, whose works anyone may show. No credit, or any other name
 * beside it (a photographer, an agency abroad, a university), and the picture isn't shown.
 */
export function governmentCredit(credit: string | null | undefined): boolean {
  if (!credit || /\bcourtesy\b/i.test(credit)) return false;
  const parts = credit
    .split(/[/,;|&+:]|\s(?:and|via|with|by|from|for)\s/i)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    parts.length > 0 &&
    parts.every((p) => {
      if (!AGENCY.test(p)) return false;
      const rest = p.replace(AGENCY, "").replace(/^['’]s\b/, "").trim();
      return !rest || (/\s/.test(rest) ? !NOT_ITS_OWN.test(rest) && OFFICE.test(rest) : ONE_WORD.test(rest));
    })
  );
}

// ─── Our own ────────────────────────────────────────────────────────────────

/** Where the app hands out the pictures kept with Storm Central's stories (src/app/api/news/pictures). */
const OWN_PICTURES = "/api/news/pictures/";
export const OWN_PICTURE_NAME = /^[a-z0-9][a-z0-9-]{0,90}-(large|medium|small)\.webp$/;

/** One picture as the stories file has it. */
export interface StoredPicture extends Omit<NewsPicture, "src" | "medium" | "small"> {
  /** Its name without the size: `<file>-large.webp`, `-medium.webp` and `-small.webp`. */
  file: string;
}

const size = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 50 && n <= 10_000;
const text = (s: unknown, max: number): s is string => typeof s === "string" && s.trim().length > 0 && s.length <= max;

/** A picture from the stories file, checked, or null when anything about it is off: the story then goes without. */
export function storedPicture(raw: unknown): NewsPicture | null {
  const p = raw as Partial<StoredPicture> | null;
  if (!p || typeof p.file !== "string" || !OWN_PICTURE_NAME.test(`${p.file}-large.webp`)) return null;
  if (!size(p.width) || !size(p.height) || !text(p.alt, 2000) || !text(p.credit, 200)) return null;
  const vars = p.vars && typeof p.vars === "object" ? Object.fromEntries(Object.entries(p.vars).filter((e): e is [string, string] => typeof e[1] === "string")) : null;
  return {
    src: `${OWN_PICTURES}${p.file}-large.webp`,
    medium: `${OWN_PICTURES}${p.file}-medium.webp`,
    small: `${OWN_PICTURES}${p.file}-small.webp`,
    width: p.width!,
    height: p.height!,
    alt: p.alt.trim(),
    caption: text(p.caption, 600) ? p.caption.trim() : null,
    credit: p.credit.trim(),
    creditUrl: typeof p.creditUrl === "string" && /^https:\/\//.test(p.creditUrl) ? p.creditUrl : null,
    ...(vars && Object.keys(vars).length > 0 && { vars }),
  };
}

/** An address the page can load. The bundled phone app has no server of its own, so it asks the hosted one. */
export const pictureUrl = (src: string, bundled = false): string => (bundled && src.startsWith("/") ? PUBLIC_APP_URL + src : src);

/**
 * The words under the maps of our own stories. The writing job (stories/pictures.ts) stores them as they are here,
 * with what belongs in the gaps, so the app can say them in the reader's language.
 */
export const PICTURE_WORDS = {
  severe: {
    caption: "Where severe storms were forecast for {date}. The darker and redder the area, the higher the risk.",
    alt: "Map of the United States with the Storm Prediction Center's severe storm outlook for {date}. The highest risk on it: {risk}.",
  },
  rain: {
    caption: "Where too much rain in a short time was forecast for {date}, which can bring flash floods.",
    alt: "Map of the United States with the Weather Prediction Center's flash flood outlook for {date}. The highest risk on it: {risk}.",
  },
  winter: {
    caption: "How much trouble snow, ice and wind were forecast to cause from {time} to {end}.",
    alt: "Map of the United States with the winter storm severity index from {time} to {end}. The highest level on it: {risk}.",
  },
  warnings: {
    caption: "The watches, warnings and advisories out on {time}. Each kind has its own color.",
    alt: "Map of the United States with every weather watch, warning and advisory out on {time}, each kind in its own color.",
  },
  radar: {
    caption: "Rain and snow on the radar on {time}, with the storm warnings outlined.",
    alt: "Radar map of the states in this story on {time}, from light rain or snow in blue and green to the heaviest in red.",
  },
  cone: {
    caption: "Where the center of {storm} was forecast to go, as of {time}. Dangerous weather reaches beyond the cone.",
    alt: "Map with the National Hurricane Center's forecast cone for {storm}, as of {time}.",
  },
  tropics: {
    caption: "Where new tropical storms could form over the next 7 days, as of {time}.",
    alt: "Map with the National Hurricane Center's 7-day tropical outlook, as of {time}.",
  },
} as const;
export type PictureTopic = keyof typeof PICTURE_WORDS;

/** The outlooks' risks as the maps name them, for {risk}. */
export const RISK_WORDS = [
  "Marginal (1 of 5)", "Slight (2 of 5)", "Enhanced (3 of 5)", "Moderate (4 of 5)", "High (5 of 5)",
  "Marginal (1 of 4)", "Slight (2 of 4)", "Moderate (3 of 4)", "High (4 of 4)",
  "Minor impacts", "Moderate impacts", "Major impacts", "Extreme impacts",
] as const;

const EN = translator("en");

/** `alt` or `caption` with its gaps filled: days and times as people write them, the rest in the reader's language. */
export function pictureText(words: string, vars: Record<string, string> | undefined, t: Translator = EN): string {
  if (!vars) return words;
  const filled: Vars = {};
  for (const [name, value] of Object.entries(vars)) {
    const day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value);
    const time = /^\d{4}-\d\d-\d\dT/.test(value) ? Date.parse(value) : NaN;
    if (day) filled[name] = new Date(Date.UTC(+day[1]!, +day[2]! - 1, +day[3]!, 12)).toLocaleDateString(t.locale, { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
    else if (Number.isFinite(time)) filled[name] = new Date(time).toLocaleString(t.locale, withClock({ month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }));
    else filled[name] = t(value);
  }
  return t(words, filled);
}
