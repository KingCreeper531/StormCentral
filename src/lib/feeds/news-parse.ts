/**
 * RSS 2.0 and Atom, read with regular expressions like the app's other XML
 * (no DOM on the server, and the feeds are small). Only what a headline list
 * needs: the title, the link, when, who published it and a short summary,
 * and the full text as plain blocks when the feed carries it.
 */

/** One block of an article's text: a paragraph, a heading, a list item or a quote. Plain text only. */
export interface ArticleBlock {
  type: "p" | "h" | "li" | "quote";
  text: string;
}

export interface RawNewsItem {
  title: string;
  /** An http(s) link to the story (anything else is dropped). */
  url: string;
  /** ISO time, or null when the feed has none. */
  published: string | null;
  /** The publisher named in the item (Google News' <source>), when there is one. */
  publisher: string | null;
  /** Plain text, at most SUMMARY_MAX characters, or null. */
  summary: string | null;
  /** The article's full text, when the feed carries at least FULL_TEXT_WORDS of it (else null). */
  body: ArticleBlock[] | null;
}

/** Below this many words a feed's text is a teaser, not the article. */
export const FULL_TEXT_WORDS = 150;
const MAX_BLOCKS = 200;
const TAGS: Record<string, ArticleBlock["type"]> = { p: "p", h1: "h", h2: "h", h3: "h", h4: "h", li: "li", blockquote: "quote" };
/** Lines that are page furniture, not the story ("Download Image", share prompts, a lone dateline). */
const FURNITURE = /^(download (image|photo)|share( this)?|related|media contact|\(?image credit[^)]*\)?|[A-Z][a-z]+\.? \d{1,2}, \d{4})$/i;

/**
 * The article's text as blocks, from a feed item's HTML (NOAA's descriptions carry the whole page body,
 * in Drupal fields: only the body field is kept, not the photo, its caption, tags or the sidebar).
 */
export function articleBlocks(rawHtml: string): ArticleBlock[] | null {
  let html = rawHtml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  if (/&lt;\/?[a-z]/i.test(html)) html = decodeEntities(html);
  const start = html.search(/c-field--name-field-body\b/);
  if (start >= 0) {
    const rest = html.slice(start);
    const end = rest.search(/c-field--name-field-(updates|node-focus-area|tags|sidebar)/);
    html = end > 0 ? rest.slice(0, end) : rest;
  }
  html = html.replace(/<(script|style|figure|figcaption)\b[\s\S]*?<\/\1>/gi, " ");
  const blocks: ArticleBlock[] = [];
  for (const m of html.matchAll(/<(p|h[1-4]|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    // A <p> inside a <blockquote> or <li> is taken with its parent. Links become their text: no space before
    // the punctuation that followed them, and no screen-reader labels ("offsite link").
    const text = tidy(plainText(m[2]!.replace(/<span[^>]*(visually-hidden|sr-only|element-invisible)[^>]*>[\s\S]*?<\/span>/gi, "")));
    if (!text || FURNITURE.test(text) || blocks.at(-1)?.text === text) continue;
    blocks.push({ type: TAGS[m[1]!.toLowerCase()]!, text });
    if (blocks.length >= MAX_BLOCKS) break;
  }
  // Text with no paragraph tags at all: paragraphs by blank lines.
  if (!blocks.length) for (const para of plainTextKeepingBreaks(html)) blocks.push({ type: "p", text: para });
  const words = blocks.reduce((n, b) => n + b.text.split(/\s+/).length, 0);
  return words >= FULL_TEXT_WORDS ? blocks : null;
}

const tidy = (s: string) => s.replace(/\s+offsite link\b/gi, "").replace(/\s+([.,;:!?)\]’”])/g, "$1").replace(/([(\[“‘])\s+/g, "$1");

function plainTextKeepingBreaks(html: string): string[] {
  return html
    .replace(/<br\s*\/?>|<\/(div|p)>/gi, "\n\n")
    .split(/\n\s*\n/)
    .map((t) => tidy(plainText(t)))
    .filter((t) => t && !FURNITURE.test(t));
}

const SUMMARY_MAX = 220;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

/** Decodes the XML/HTML entities headlines use (&amp;, &#8217;, &#x2019;...). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[e.toLowerCase()] ?? whole;
  });
}

/** CDATA unwrapped, tags removed, entities decoded, whitespace collapsed. */
export function plainText(s: string): string {
  const unwrapped = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Entities first when the HTML was escaped (&lt;p&gt;), so its tags come out too.
  const html = /&lt;\/?[a-z]/i.test(unwrapped) ? decodeEntities(unwrapped) : unwrapped;
  // Some feeds escape twice (Google News: "&amp;#8211;"), so a second pass catches what the first uncovered.
  const once = decodeEntities(
    html
      // Photos and their captions aren't the story (NOAA's descriptions open with one).
      .replace(/<(script|style|figure|figcaption)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  );
  return (/&(#x?[0-9a-f]+|[a-z]+);/i.test(once) ? decodeEntities(once) : once).replace(/\s+/g, " ").trim();
}

/** A summary without the clutter feeds put in front of the story: image credits, "Download Image", a dateline. */
export function storyText(s: string): string {
  return plainText(s)
    .replace(/\((?:stock )?image[^)]*\)/gi, " ")
    .replace(/\(Image credit:[^)]*\)/gi, " ")
    .replace(/\bDownload (Image|Photo)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "November 24, 2026 As millions..." → "As millions...". */
const dateline = (s: string) => s.replace(/^(?:[A-Z][a-z]+\.? \d{1,2}, \d{4}|\d{1,2} [A-Z][a-z]+ \d{4})\s*[–—-]?\s*/, "");

/** The first `<tag>` inside `xml` (namespaced tags by their full name), its inner text, or null. */
function tag(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? m[1]! : null;
}

/** An attribute of one element's opening tag. */
function attrOf(el: string, attribute: string): string | null {
  const m = new RegExp(`\\s${attribute}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(el);
  return m ? decodeEntities(m[2] ?? m[3] ?? "") : null;
}

/** An Atom entry's link: rel="alternate" (or no rel), not "self", "edit" or "enclosure". */
function atomLink(entry: string): string | null {
  const links = [...entry.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const page = links.find((l) => (attrOf(l, "rel") ?? "alternate") === "alternate");
  return page ? attrOf(page, "href") : null;
}

/** An http(s) URL, or null (javascript:, data: and relative links are never shown). */
export function safeUrl(raw: string | null | undefined, base?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(plainText(raw), base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function isoTime(raw: string | null): string | null {
  if (!raw) return null;
  const ms = Date.parse(plainText(raw));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function clip(s: string, max = SUMMARY_MAX): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30)).replace(/[\s,;:.–—-]+$/, "")}…`;
}

/** The items of an RSS 2.0 or Atom feed, in the feed's order. */
export function parseNewsFeed(xml: string, base?: string): RawNewsItem[] {
  const atom = !/<rss\b|<rdf:RDF\b/i.test(xml) && /<feed\b/i.test(xml);
  const blocks = [...xml.matchAll(atom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi)].map((m) => m[0]);
  const items: RawNewsItem[] = [];
  for (const b of blocks) {
    const title = plainText(tag(b, "title") ?? "");
    const url = safeUrl(atom ? atomLink(b) : (tag(b, "link") ?? tag(b, "guid")), base);
    if (!title || !url) continue;
    const published = isoTime(atom ? (tag(b, "published") ?? tag(b, "updated")) : (tag(b, "pubDate") ?? tag(b, "dc:date")));
    const publisher = tag(b, "source") ? plainText(tag(b, "source")!) || null : null;
    const rawSummary = atom ? (tag(b, "summary") ?? tag(b, "content")) : (tag(b, "description") ?? tag(b, "content:encoded"));
    let summary = rawSummary ? storyText(rawSummary) : "";
    // Feeds often repeat the headline as the description (NOAA; Google News without its " - Publisher"): no summary then.
    const bare = publisher && title.endsWith(` - ${publisher}`) ? title.slice(0, -publisher.length - 3) : title;
    for (const t of [title, bare]) if (summary.startsWith(t)) summary = summary.slice(t.length).trim();
    if (publisher && summary.endsWith(publisher)) summary = summary.slice(0, -publisher.length).trim();
    summary = dateline(summary);
    const fullHtml = atom ? (tag(b, "content") ?? tag(b, "summary")) : (tag(b, "content:encoded") ?? tag(b, "description"));
    items.push({ title, url, published, publisher, summary: summary.length >= 40 ? clip(summary) : null, body: fullHtml ? articleBlocks(fullHtml) : null });
  }
  return items;
}
