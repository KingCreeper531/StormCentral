import type { NewsItem } from "./news";
import { plainText, wordsIn, type ArticleBlock } from "./news-parse";
import { officialPictureUrl, PICTURE_WORDS, RISK_WORDS } from "./news-pictures";

/**
 * The Storm Prediction Center's newest Day 1 outlook as a story: what its forecasters wrote, whole and in their own
 * words, with their map. Only on days with at least a Slight Risk, and only until the outlook ends. Watches and
 * discussions in the same feed are left out: they matter for a few hours, and the app shows them live on the map.
 */

const RISKS = ["MARGINAL", "SLIGHT", "ENHANCED", "MODERATE", "HIGH"];
const NAMES = ["marginal", "slight", "enhanced", "moderate", "high"];
/** The lowest risk worth a story: Slight, the second of five. */
const LEAST = 1;

/** "231200" (day, hour, minute in UTC), in the month closest to `near`. */
function utcTime(ddhhmm: string, near: number): number {
  const [day, hour, minute] = [ddhhmm.slice(0, 2), ddhhmm.slice(2, 4), ddhhmm.slice(4, 6)].map(Number) as [number, number, number];
  const d = new Date(near);
  const at = (month: number) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + month, day, hour, minute);
  return [-1, 0, 1].map(at).reduce((best, t) => (Math.abs(t - near) < Math.abs(best - near) ? t : best));
}

/** The forecasters' text as paragraphs and headings ("...Synopsis..." on a line of its own), without the header and the signature. */
function forecastBlocks(text: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  const after = text.slice(text.search(/Valid\s+\d{6}Z/)).replace(/^.*\n/, "");
  for (const part of after.split(/\n\s*\n/)) {
    const lines = part.split("\n").map((l) => l.trim()).filter(Boolean);
    const heading = /^\.{2,3}(.+?)\.{2,3}$/.exec(lines[0] ?? "");
    // The risk itself stands between dots too, in capitals and over several lines: that's a sentence, not a heading.
    if (heading && lines.length > 1) {
      lines.shift();
      blocks.push({ type: "h", text: heading[1]! });
    }
    const body = lines.join(" ").replace(/\s+/g, " ");
    if (!body || /^\.\.\S.*\.\.\s*\d\d\/\d\d\/\d{4}/.test(body)) continue;
    blocks.push({ type: "p", text: body.replace(/^\.{3}|\.{3}$/g, "") });
  }
  return blocks;
}

export function spcOutlook(xml: string): NewsItem | null {
  const item = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((m) => m[0]).find((i) => /<title>[^<]*Day 1 Convective Outlook/i.test(i));
  const pre = item && /<pre>([\s\S]*?)<\/pre>/i.exec(item)?.[1];
  const issued = item ? Date.parse(plainText(/<pubDate>([^<]*)/i.exec(item)?.[1] ?? "")) : NaN;
  const valid = pre ? /Valid\s+(\d{6})Z\s*-\s*(\d{6})Z/.exec(pre) : null;
  if (!pre || !valid || !Number.isFinite(issued)) return null;

  const text = pre.replace(/<[^>]*>/g, "").split("\n").map((l) => l.trimEnd()).join("\n");
  const flat = text.replace(/\s+/g, " ");
  const level = Math.max(-1, ...[...flat.matchAll(/THERE IS AN? (MARGINAL|SLIGHT|ENHANCED|MODERATE|HIGH) RISK OF SEVERE/g)].map((m) => RISKS.indexOf(m[1]!)));
  if (level < LEAST) return null;
  const body = forecastBlocks(text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  if (wordsIn(body) < 40) return null;

  const from = utcTime(valid[1]!, issued);
  const stamp = new Date(from).toISOString().replace(/[-:]/g, "");
  // The archive keeps each outlook and its map at an address of its own; the feed's addresses always show the newest.
  const page = `https://www.spc.noaa.gov/products/outlook/archive/${stamp.slice(0, 4)}/day1otlk_${stamp.slice(0, 8)}_${stamp.slice(9, 13)}`;
  // A day of outlooks runs from morning to morning, so what is out at night still belongs to the day before.
  const date = new Date(from - 12 * 3_600_000 + 1);
  const weekday = date.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" });
  const day = date.toISOString().slice(0, 10);
  const summary = body.findIndex((b) => b.type === "h" && /^summary$/i.test(b.text));
  const lead = body[summary + 1];
  return {
    // One for the day, not for the hour: the next outlook a few hours later is the same story, brought up to date.
    id: `spc-day1-${day.replaceAll("-", "")}`,
    title: `Severe storm outlook for ${weekday}: ${NAMES[level]} risk, level ${level + 1} of 5`,
    url: `${page}.html`,
    published: new Date(issued).toISOString(),
    publisher: "NOAA Storm Prediction Center",
    source: "spc",
    summary: summary >= 0 && lead?.type === "p" ? lead.text : null,
    topics: ["severe"],
    body,
    picture: {
      src: officialPictureUrl(`${page}_prt.png`)!,
      medium: null,
      small: null,
      width: 1630,
      height: 1110,
      ...PICTURE_WORDS.severe,
      credit: "NOAA/NWS Storm Prediction Center",
      creditUrl: `${page}.html`,
      vars: { date: day, risk: RISK_WORDS[level]! },
    },
    ends: new Date(utcTime(valid[2]!, issued)).toISOString(),
  };
}
