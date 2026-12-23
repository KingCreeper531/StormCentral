import { governmentCredit, officialPictureUrl, type NewsPicture } from "./news-pictures";

/**
 * RSS 2.0 and Atom, read with regular expressions like the app's other XML
 * (no DOM on the server, and the feeds are small). Only what a headline list
 * needs: the title, the link, when, who published it and a short summary,
 * and the full text as plain blocks when the feed carries it, with the
 * pictures that are the government's own.
 */

/** One block of an article: a paragraph, a heading, a list item or a quote as plain text, or a picture. */
export type ArticleBlock = { type: "p" | "h" | "li" | "quote"; text: string } | { type: "picture"; picture: NewsPicture };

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
  /** What NOAA files the story under ("Weather flooding"): to sort it by, never shown. */
  tags?: string;
  /** The article's full text, when the feed carries at least FULL_TEXT_WORDS of it (else null). */
  body: ArticleBlock[] | null;
  /** The picture at the top, when it's the government's own (else null). */
  picture: NewsPicture | null;
}

/** Below this many words a feed's text is a teaser, not the article. */
export const FULL_TEXT_WORDS = 150;
const MAX_BLOCKS = 200;
const TAGS: Record<string, "p" | "h" | "li" | "quote"> = { p: "p", h1: "h", h2: "h", h3: "h", h4: "h", li: "li", blockquote: "quote" };
/** Lines that are page furniture, not the story ("Download Image", share prompts, a lone dateline). */
const FURNITURE = /^(download (image|photo)|share( this)?|related|media contact|\(?image credit[^)]*\)?|[A-Z][a-z]+\.? \d{1,2}, \d{4})$/i;

/** A picture's address in a feed's `srcset` that is closest to `width` without being larger than `most`. */
function fromSrcset(srcset: string, width: number, most: number): string | null {
  const sizes = [...srcset.matchAll(/(\S+)\s+(\d+)w/g)].map((m) => ({ url: m[1]!, w: Number(m[2]) })).filter((s) => s.w <= most);
  sizes.sort((a, b) => Math.abs(a.w - width) - Math.abs(b.w - width));
  return sizes.length ? officialPictureUrl(sizes[0]!.url) : null;
}

/**
 * A feed's `<figure>` as a picture, or null when it isn't the government's own. NOAA puts the credit in the image's
 * title and in the caption, "(Image credit: …)": every one of them has to name the government and nobody else.
 */
export function figurePicture(figure: string): NewsPicture | null {
  const img = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(figure)?.[0];
  if (!img) return null;
  const words = plainText(figure.replace(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, (el) => ` ${attrOf(el, "title") ?? ""} `).replace(/<\/?(figure|figcaption)\b[^>]*>/gi, " "));
  const credits = [...words.matchAll(/\((?:image|photo) credit:\s*([^)]*)\)/gi)].map((m) => m[1]!.trim());
  if (!credits.length || !credits.every(governmentCredit)) return null;
  const srcset = attrOf(img, "srcset") ?? "";
  const src = fromSrcset(srcset, 1275, 1600) ?? officialPictureUrl(attrOf(img, "src"));
  const [width, height] = [Number(attrOf(img, "width")), Number(attrOf(img, "height"))];
  // Without its size the text would jump when it comes in.
  if (!src || !(width >= 50) || !(height >= 50)) return null;
  const alt = storyText(attrOf(img, "alt") ?? "");
  const caption = storyText(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(figure)?.[1] ?? "");
  if (!alt && !caption) return null;
  return { src, medium: fromSrcset(srcset, 800, 1000), small: fromSrcset(srcset, 325, 500), width, height, alt: alt || caption, caption: caption && caption !== alt ? caption : null, credit: credits[0]!, creditUrl: null };
}

const FIGURE = /<figure\b[\s\S]*?<\/figure>/gi;

/** An item's HTML out of its CDATA, or out of the entities some feeds write it in. */
function htmlOf(raw: string): string {
  const html = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  return /&lt;\/?[a-z]/i.test(html) ? decodeEntities(html) : html;
}

/**
 * NOAA's descriptions carry the whole page in fields (Drupal): the title, the photo above the story, its text, then
 * tags and switches of the site. This is one of them, or null when the page hasn't got it.
 */
function pageField(html: string, name: string): string | null {
  const start = html.search(new RegExp(`c-field--name-field-${name}\\b`));
  if (start < 0) return null;
  const rest = html.slice(html.indexOf(">", start) + 1);
  const end = rest.search(/c-field--name-field-(updates|node-focus-area|tags|sidebar|body\b(?!-)|image|publication-date)/);
  return end > 0 ? rest.slice(0, rest.lastIndexOf("<", end)) : rest;
}

/** What an item says about its story, for the summary: of a NOAA page only its text, or the line under its headline. */
function summaryHtml(raw: string): string {
  const html = htmlOf(raw);
  if (!/\bc-field--name-/.test(html)) return raw;
  return pageField(html, "body") ?? pageField(html, "subtitle") ?? "";
}

/** What a NOAA page is filed under, as words. */
function pageTags(raw: string): string {
  const html = htmlOf(raw);
  return plainText(["node-focus-area", "tags"].map((name) => pageField(html, name) ?? "").join(" "));
}

/** The picture at the top of a feed item: its first figure, when none of the text comes before it. */
function leadPicture(rawHtml: string): NewsPicture | null {
  const html = htmlOf(rawHtml);
  const first = html.search(/<figure\b/i);
  const text = html.slice(0, Math.max(0, first));
  if (first < 0 || /<p\b|c-field--name-field-body\b/i.test(text)) return null;
  return figurePicture(html.slice(first).match(FIGURE)?.[0] ?? "");
}

/**
 * The article's text as blocks, from a feed item's HTML (of a NOAA page only the body field, not the photo above it,
 * tags or the sidebar). Figures in the text stay in their place when they're the government's own; the others go,
 * with their captions.
 */
export function articleBlocks(rawHtml: string): ArticleBlock[] | null {
  let html = htmlOf(rawHtml);
  html = pageField(html, "body") ?? html;
  const pictures: NewsPicture[] = [];
  html = html.replace(FIGURE, (figure) => {
    const picture = figurePicture(figure);
    return picture ? `<picture>${pictures.push(picture) - 1}</picture>` : " ";
  });
  html = html.replace(/<(script|style|figcaption)\b[\s\S]*?<\/\1>/gi, " ");
  const blocks: ArticleBlock[] = [];
  let last = "";
  for (const m of html.matchAll(/<(p|h[1-4]|li|blockquote|picture)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    if (m[1]!.toLowerCase() === "picture") {
      // Only the ones put in above: a feed's own <picture> holds tags, not a number.
      const picture = /^\d+$/.test(m[2]!) ? pictures[Number(m[2])] : undefined;
      if (picture) blocks.push({ type: "picture", picture });
      continue;
    }
    // A <p> inside a <blockquote> or <li> is taken with its parent. Links become their text: no space before
    // the punctuation that followed them, and no screen-reader labels ("offsite link").
    const text = tidy(plainText(m[2]!.replace(/<span[^>]*(visually-hidden|sr-only|element-invisible)[^>]*>[\s\S]*?<\/span>/gi, "")));
    if (!text || FURNITURE.test(text) || last === text) continue;
    blocks.push({ type: TAGS[m[1]!.toLowerCase()]!, text });
    last = text;
    if (blocks.length >= MAX_BLOCKS) break;
  }
  // Text with no paragraph tags at all: paragraphs by blank lines.
  if (!last) for (const para of plainTextKeepingBreaks(html)) blocks.push({ type: "p", text: para });
  return wordsIn(blocks) >= FULL_TEXT_WORDS ? blocks : null;
}

/** How many words an article has. */
export const wordsIn = (blocks: readonly ArticleBlock[]) => blocks.reduce((n, b) => n + (b.type === "picture" ? 0 : b.text.split(/\s+/).length), 0);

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

/** Whether this is a feed at all. An address that moved often answers with a web page, which would read as "no news". */
export const isFeed = (xml: string) => /<(rss|rdf:RDF|feed)\b/i.test(xml.slice(0, 5000));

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
    let summary = rawSummary ? storyText(summaryHtml(rawSummary)) : "";
    // Feeds often repeat the headline as the description (NOAA; Google News without its " - Publisher"): no summary then.
    const bare = publisher && title.endsWith(` - ${publisher}`) ? title.slice(0, -publisher.length - 3) : title;
    for (const t of [title, bare]) if (summary.startsWith(t)) summary = summary.slice(t.length).trim();
    if (publisher && summary.endsWith(publisher)) summary = summary.slice(0, -publisher.length).trim();
    summary = dateline(summary);
    const fullHtml = atom ? (tag(b, "content") ?? tag(b, "summary")) : (tag(b, "content:encoded") ?? tag(b, "description"));
    const tags = fullHtml ? pageTags(fullHtml) : "";
    items.push({ title, url, published, publisher, summary: summary.length >= 40 ? clip(summary) : null, ...(tags && { tags }), body: fullHtml ? articleBlocks(fullHtml) : null, picture: fullHtml ? leadPicture(fullHtml) : null });
  }
  return items;
}
