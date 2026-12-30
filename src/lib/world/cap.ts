/**
 * One CAP 1.2 file as what it says: a message that may warn, replace, or take back. What is in effect follows only from
 * all of a source's messages together (./in-effect). No requests in here.
 *
 * http://docs.oasis-open.org/emergency/cap/v1.2/CAP-v1.2-os.html
 */
import { dangerOf } from "./dangers";
import { shapeOf, type Exact, type shapeFrom } from "./shape";
import type { PolygonalGeometry } from "../geo";
import type { WorldSource } from "./sources";
import type { Certainty, IssuerWords, ResponseType, Severity, Urgency, WorldWarning } from "./types";
import { kids, readXml, textOf, unescape, type Node } from "./xml";

/** The largest real one so far (Malawi's) had 3.7 MB. */
export const CAP_MOST = 5_000_000;
const STATUS = ["Actual", "Exercise", "System", "Test", "Draft"];
const TYPES = ["Alert", "Update", "Cancel", "Ack", "Error"];
const [INFOS_MOST, WORDS_MOST, NAME_MOST] = [400, 20_000, 200];

export interface Message {
  /** CAP's identifier. */
  id: string;
  status: string;
  type: string;
  /** Epoch ms. */
  sent: number;
  /** Identifiers of earlier messages it replaces or takes back. */
  about: string[];
  /** When those were sent, by its own word: only of the ones it gives a time for. */
  times?: ReadonlyMap<string, number>;
  /** What it is about and where, in the issuer's words: to tell what a message means whose reference fits none. */
  subject: string;
  /** The danger and the places of each of its warnings, or of what it takes back (`speaksOf`). */
  speaks: string[];
  /** All places it names, whatever it says of them. */
  places?: ReadonlySet<string>;
  /** When the last of it ends, by itself: a cancellation too has an end. Null without one. */
  until: number | null;
  warnings: { warning: WorldWarning; exact: Exact; words: IssuerWords[]; /** Epoch ms; the ends as they count, unclear ones null. */ ends: number | null; /** Its kind of weather by the issuer's own name and codes for it. Empty without a name. */ kind: string; /** Not in the shape, wholly or in part. */ undrawn: boolean }[];
}

const one = <T extends string>(value: string, of: readonly T[], or: T): T => of.find((v) => v === value) ?? or;
/** A time with its zone, by the source's correction. One without a zone could be anybody's: null. */
export function timeOf(text: string): number | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/i.test(text)) return null;
  const t = Date.parse(text);
  return Number.isFinite(t) ? t : null;
}
const iso = (t: number) => new Date(t).toISOString();
/** Ireland's texts are HTML, written as text: what its editor puts in them. */
const MARKS: Record<string, string> = {
  nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", deg: "°", middot: "·", bull: "•", frac12: "½",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú",
};
const fromHtml = (s: string) => (/<(?:p|br|li|div)\b[^<>]{0,200}>/i.test(s) ? unescape(s.replace(/<br\b[^<>]{0,200}>|<\/(?:p|li|div)>/gi, "\n").replace(/<\/?[a-z][^<>]{0,200}>/gi, " ").replace(/&(\w{1,8});/g, (as, name: string) => MARKS[name] ?? as)) : s);
/** Plain text: a tag that came as text goes, and what's left is never read as HTML by the page. */
const plain = (s: string, most: number) =>
  fromHtml(s)
    .replace(/<\/?[a-z][^<>]{0,200}>/gi, " ")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, most);
const named = (n: Node, tag: string) => kids(n, tag).map((k) => [textOf(k, "valueName"), textOf(k, "value")] as const);

/** The official outlines of areas that a message only names by number (`regionCode` in ./sources). `missing`: we don't have all of them. */
export type Regions = (codes: readonly string[]) => ReturnType<typeof shapeFrom> & { missing: boolean };

/** Throws for one that can't be read: it's counted, and the country isn't called complete. */
export function readCap(xml: string, source: WorldSource, regions?: Regions): Message {
  if (xml.length > CAP_MOST) throw new Error("too large");
  const alert = readXml(xml);
  if (alert.tag !== "alert") throw new Error(`<${alert.tag}>, not <alert>`);
  const [id, sent] = [textOf(alert, "identifier").slice(0, 300), timeOf(textOf(alert, "sent"))];
  if (!id || sent == null) throw new Error("no identifier or time");
  const status = textOf(alert, "status");
  const type = textOf(alert, "msgType");
  // One we don't know might be a real warning: counted as unread, never passed over in silence.
  if (!STATUS.includes(status) || !TYPES.includes(type)) throw new Error(`status "${status}", type "${type}"`);
  const first = kids(alert, "info")[0];
  const message: Message = {
    id,
    status,
    type,
    sent,
    // "sender,identifier,time" each. By the identifier alone: China's name a wrong time.
    about: textOf(alert, "references").split(/\s+/).flatMap((r) => r.split(",")[1]?.trim().toLowerCase() || (r.includes(",") ? [] : r.toLowerCase())).slice(0, 500),
    times: new Map(textOf(alert, "references").split(/\s+/).flatMap((r) => {
      const [, name, time] = r.split(",");
      const at = timeOf(time ?? "");
      return name && at != null ? [[name.trim().toLowerCase(), at] as const] : [];
    })),
    subject: first ? JSON.stringify([textOf(first, "event").toLowerCase(), kids(first, "area").map((a) => textOf(a, "areaDesc").toLowerCase()).sort()]) : "",
    speaks: [],
    places: new Set(kids(alert, "info").slice(0, INFOS_MOST).flatMap((info) => whereOf(info, source))),
    until: Math.max(...kids(alert, "info").map((info) => timeOf(textOf(info, "expires")) ?? 0), 0) || null,
    warnings: [],
  };
  if (status === "Actual" && type === "Cancel") message.speaks = kids(alert, "info").slice(0, INFOS_MOST).map((info) => speaksOf({ danger: dangerOf(codesOf(info), plain(textOf(info, "event"), NAME_MOST)), where: whereOf(info, source) }));
  if (status !== "Actual" || (type !== "Alert" && type !== "Update") || (textOf(alert, "scope") || "Public") !== "Public") return message;
  const infos = kids(alert, "info");
  if (!infos.length || infos.length > INFOS_MOST) throw new Error(`${infos.length} <info>`);

  // The same in several languages is one warning: alike in all that isn't words.
  const groups = new Map<string, Node[]>();
  const seen = new Map<string, number>();
  for (const info of infos) {
    const areas = kids(info, "area").map((a) => [...kids(a, "polygon"), ...kids(a, "circle")].map((p) => p.text.trim()).join(";"));
    const key = JSON.stringify([...["onset", "expires", "severity", "urgency", "certainty"].map((tag) => textOf(info, tag)), kids(info, "responseType").map((r) => r.text), named(info, "eventCode"), areas]);
    const lang = langOf(info, source);
    // The second one in a language is another warning.
    const same = `${lang} ${key}`;
    const n = seen.get(same) ?? 0;
    seen.set(same, n + 1);
    const at = `${n} ${key}`;
    const group = groups.get(at);
    if (group) group.push(info);
    else groups.set(at, [info]);
  }
  const several = groups.size > 1;
  let n = 0;
  for (const group of groups.values()) {
    const got = warningOf(group, message, source, several ? `#${++n}` : "", regions);
    if (got) message.warnings.push(got);
  }
  message.speaks = message.warnings.map((w) => speaksOf(w.warning));
  return message;
}

/** Of what, and where: alike for two that speak of the same. */
export const speaksOf = ({ danger, where }: Pick<WorldWarning, "danger" | "where">): string => [danger, ...where].join("\n");
const codesOf = (info: Node) => [...kids(info, "eventCode"), ...kids(info, "parameter")].map((k) => [textOf(k, "valueName"), textOf(k, "value")] as const);
const whereOf = (info: Node, source: WorldSource) => [...new Set(kids(info, "area").map((a) => plain(textOf(a, "areaDesc"), NAME_MOST)))].filter((w) => w && !source.emptyNames?.test(w)).slice(0, 200);

/** CAP's own default is en-US; a source that says one and writes another has it corrected in its entry. */
const langOf = (info: Node, source: WorldSource) => {
  const said = textOf(info, "language") || "en-US";
  return source.lang ?? (/^[a-z]{2,3}(-[\w-]{1,20})?$/i.test(said) ? said : "und");
};

const polygonsOf = (g: PolygonalGeometry | null) => (!g ? [] : g.type === "Polygon" ? [g.coordinates] : g.coordinates);
const together = (a: PolygonalGeometry | null, b: PolygonalGeometry | null): PolygonalGeometry | null => (a && b ? { type: "MultiPolygon", coordinates: [...polygonsOf(a), ...polygonsOf(b)] } : (a ?? b));

function warningOf(group: Node[], { id, sent }: Message, source: WorldSource, place: string, regions?: Regions): Message["warnings"][number] | null {
  const info = group[0]!;
  const asks = kids(info, "responseType").map((r) => r.text.trim()) as ResponseType[];
  const urgency = one<Urgency>(textOf(info, "urgency"), ["Immediate", "Expected", "Future", "Past"], "Unknown");
  // Both say that it's over.
  if ((asks.includes("AllClear") && !source.clearsFalsely) || urgency === "Past") return null;
  const [begins, end] = [timeOf(textOf(info, "onset")) ?? timeOf(textOf(info, "effective")), timeOf(textOf(info, "expires"))];
  const endUnclear = textOf(info, "expires") !== "" && (end == null || end <= sent || (begins != null && end <= begins));
  const ends = endUnclear ? null : end;

  const areas = kids(info, "area");
  const drawn = areas.filter((a) => kids(a, "polygon").length || kids(a, "circle").length);
  const all = (tag: string) => areas.flatMap((a) => kids(a, tag).map((p) => p.text));
  const holes = areas.flatMap((a) => named(a, "geocode").flatMap(([name, value]) => (name === "EXCLUDE_POLYGON" ? [value] : [])));
  const own = shapeOf(all("polygon"), all("circle"), holes, source.within);
  // Areas without a shape of their own, as Germany's coasts: all of a message that draws nothing, and beside drawn ones those that never lie in them.
  const { regionCode } = source;
  // One area may have many (Ireland's "All coasts of Ireland"); one without any stands as a number nobody knows.
  const byNumber = !regions || !regionCode ? [] : areas.flatMap((a) => {
    if (drawn.includes(a)) return [];
    const numbers = named(a, "geocode").flatMap(([name, value]) => (name === regionCode.name ? [value.trim()] : []));
    return !drawn.length || (numbers.length && numbers.every((n) => regionCode.apart.test(n))) ? [numbers.length ? numbers : [""]] : [];
  });
  const byCode = byNumber.length ? regions!(byNumber.flat()) : null;
  const [geometry, exact, bad] = byCode ? [together(own.geometry, byCode.geometry), [...own.exact, ...byCode.exact], own.bad + byCode.bad] : [own.geometry, own.exact, own.bad];
  // Places it only names lie in the shape where the source is known to do so; anywhere else it holds in more than is drawn.
  const lacking = bad > 0 || !!byCode?.missing || (!source.namesWithin && drawn.length + byNumber.length < areas.length);
  // CAP's heights are in feet, but Norway writes 1000 for its mountains: only where it's known to be so. Of several the lowest.
  const heights = areas.map((a) => Number(textOf(a, "altitude")) || 0);
  const above = source.heights && heights.length ? Math.round((Math.min(...heights) * 0.3048) / 10) * 10 : 0;

  const words = group.map((g): IssuerWords => ({
    lang: langOf(g, source),
    event: plain(textOf(g, "event"), NAME_MOST),
    headline: plain(textOf(g, "headline"), 500) || null,
    description: plain(textOf(g, "description"), WORDS_MOST),
    instruction: plain(textOf(g, "instruction"), WORDS_MOST) || null,
  }));
  // Each from its own language's part: without one there, the event's name in that language stays.
  const exactNames = group.map((g) => (source.exactName ? plain(named(g, "parameter").find(([name]) => name === source.exactName)?.[1] ?? "", NAME_MOST) : ""));
  const codes = codesOf(info);
  const event = words[0]!.event.toLowerCase();
  const severity = one<Severity>(textOf(info, "severity"), ["Extreme", "Severe", "Moderate", "Minor"], "Unknown");
  const level = source.level(codes, { severity, urgency, event: words[0]!.event });
  const web = textOf(info, "web");
  const warning: WorldWarning = {
    id: `${source.id}:${id}${place}`,
    source: source.id,
    danger: dangerOf(codes, words[0]!.event),
    level,
    ...(source.leadsFrom && level && level.step >= source.leadsFrom && { leads: true as const }),
    severity,
    urgency,
    certainty: one<Certainty>(textOf(info, "certainty"), ["Observed", "Likely", "Possible", "Unlikely"], "Unknown"),
    asks: asks.filter((a) => ["Shelter", "Evacuate", "Prepare", "Execute", "Avoid", "Monitor", "Assess"].includes(a)),
    sent: iso(sent),
    begins: begins != null && begins > sent ? iso(begins) : null,
    ends: ends == null ? null : iso(ends),
    ...(endUnclear && { endUnclear }),
    ...(above >= 50 && { above }),
    where: whereOf(info, source),
    area: geometry && { by: drawn.length ? "drawn" : "regions", geometry, ...(lacking && { lacking }) },
    names: Object.fromEntries(words.map((w, i) => [w.lang, (source.ownTitle && w.headline) || exactNames[i] || w.event])),
    // Only a plain address of the web: never "javascript:".
    url: /^https?:\/\/[^\s"'<>]{1,500}$/i.test(web) ? web : null,
  };
  return { warning, exact, words, ends, kind: event && JSON.stringify([event, named(info, "eventCode").map((c) => c.join("=")).sort()]), undrawn: !geometry || lacking };
}
