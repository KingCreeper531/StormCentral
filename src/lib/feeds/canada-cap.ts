/**
 * One of Environment Canada's warning files (CAP), as what it says of each region, in the words of its list
 * (canada-list.ts). The files are out within a minute of being written; the list has had some of them up to twelve minutes
 * later. A file names the same event as the list: its number is the first part of the list's id. Its outlines are left
 * alone: they're so rough that Gatineau's has downtown Ottawa in it, and Lake Ontario's has Toronto. No requests in here.
 */
import type { EcccProps } from "./canada-list";

/** The largest of 349 real ones had 351 KB. */
export const CAP_MOST = 2_000_000;
/** And no more than a few of the first and some two hundred of the second. */
const [INFOS_MOST, AREAS_MOST] = [200, 3_000];

export interface CapRegion {
  /** The event's number, the first part of the list's id. */
  event: string;
  /** The region's, as Canada's own table has it (server/canada-regions.ts). */
  clc: string;
  /** In effect there; false when the file says that it's over or became another. */
  active: boolean;
  properties: EcccProps;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{1,8}));/gi, (as, hex: string, dec: string, name: string) => {
  const n = hex ? parseInt(hex, 16) : dec ? Number(dec) : null;
  return n == null ? (ENTITIES[name] ?? as) : n <= 0x10ffff ? String.fromCodePoint(n) : as;
}).trim();
/** What stands in each `<tag>`. One pass over the text, whatever is in it: one that isn't closed ends the search. */
function all(xml: string, tag: string): string[] {
  const [open, close] = [`<${tag}>`, `</${tag}>`];
  const out: string[] = [];
  for (let at = xml.indexOf(open); at >= 0; ) {
    const end = xml.indexOf(close, at);
    if (end < 0) break;
    out.push(xml.slice(at + open.length, end));
    at = xml.indexOf(open, end);
  }
  return out;
}
function one(xml: string, tag: string): string {
  const at = xml.indexOf(`<${tag}>`);
  const end = at < 0 ? -1 : xml.indexOf(`</${tag}>`, at);
  return end < 0 ? "" : plain(xml.slice(at + tag.length + 2, end));
}
/** `<parameter>` and `<geocode>`: names by their last part, "layer:EC-MSC-SMC:1.0:Alert_Name" → "Alert_Name". */
const named = (xml: string, tag: string) => new Map(all(xml, tag).map((x) => [one(x, "valueName").split(":").at(-1)!, one(x, "value")]));
const iso = (s: string | undefined) => (s && Number.isFinite(Date.parse(s)) ? new Date(Date.parse(s)).toISOString() : undefined);
const count = (xml: string, tag: string) => xml.split(`<${tag}>`, AREAS_MOST + 2).length - 1;

/** "orange warning - rainfall" → "rainfall warning", as the list has it; without a color it's the same in both. */
const nameOf = (s: string) => s.replace(/^(?:yellow|orange|red) (\w+) - (.+)$/i, "$2 $1");
/** "avertissement orange - pluie" → "avertissement de pluie". */
const frenchNameOf = (s: string) => s.replace(/^(\p{L}+) (?:jaune|orange|rouge) - (?=(.))/iu, (_, kind: string, next: string) => `${kind} ${/[aeiouyàâéèêëîïôûh]/i.test(next) ? "d'" : "de "}`);
/** A storm's own warning, of which the list has another outline than the region's (server/canada-feed.ts): never by a file, whatever folder it's in. */
const STORM = /\b(?:tornado|thunderstorm) warning$/i;
/** The files put a line of "###" between the forecaster's words and the standing ones; the list doesn't. */
const words = (s: string) => s.split("\n").filter((line) => line.trim() !== "###").join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** What it says of each region; nothing for a test, or one that can't be read: then the list goes on alone. */
export function readCap(xml: string): CapRegion[] {
  if (xml.length > CAP_MOST || count(xml, "info") > INFOS_MOST || count(xml, "area") > AREAS_MOST) return [];
  const head = xml.slice(0, Math.max(0, xml.indexOf("<info>")));
  const [type, sent] = [one(head, "msgType"), iso(one(head, "sent"))];
  if (one(head, "status") !== "Actual" || !sent || !/^(Alert|Update|Cancel)$/.test(type)) return [];
  const infos = all(xml, "info").map((x) => {
    const own = x.slice(0, x.includes("<area>") ? x.indexOf("<area>") : undefined);
    return { x, own, lang: one(own, "language").slice(0, 2), p: named(own, "parameter") };
  });
  return infos.filter(({ lang }) => lang === "en").flatMap(({ x, own, p }): CapRegion[] => {
    const uri = p.get("Parent_URI") ?? "";
    const [, code, event] = /\/([A-Z]{2,4})\/(\d{12,40})_[^/]*\//.exec(uri) ?? [];
    const name = nameOf(p.get("Alert_Name") ?? "");
    if (!event || !name || STORM.test(name)) return [];
    // The French of the same: the blocks come in pairs, in either order.
    const fr = infos.find((o) => o.lang === "fr" && o.p.get("Parent_URI") === uri && o.p.get("Alert_Location_Status") === p.get("Alert_Location_Status"));
    const text = (y: string) => words([one(y, "description"), one(y, "instruction")].filter(Boolean).join("\n\n"));
    const french = new Map(fr ? all(fr.x, "area").map((a) => [named(a, "geocode").get("CLC"), one(a, "areaDesc")]) : []);
    const properties: EcccProps = {
      alert_code: code,
      alert_type: p.get("Alert_Type") || undefined,
      alert_name_en: name,
      alert_name_fr: frenchNameOf(fr?.p.get("Alert_Name") ?? "") || undefined,
      alert_text_en: text(own),
      alert_text_fr: fr && text(fr.own),
      publication_datetime: sent,
      published: sent,
      expiration_datetime: iso(one(own, "expires")),
      validity_datetime: iso(one(own, "onset")),
      event_end_datetime: iso(p.get("Event_End_Time")),
      risk_colour_en: p.get("Colour")?.toLowerCase() || null,
      risk_colour_fr: fr?.p.get("Colour") || null,
      status_en: type === "Alert" ? "issued" : "continued",
      impact_en: p.get("MSC_Impact") || null,
      confidence_en: p.get("MSC_Confidence") || null,
    };
    const active = type !== "Cancel" && p.get("Alert_Location_Status") === "active";
    return all(x, "area").flatMap((a): CapRegion[] => {
      const clc = named(a, "geocode").get("CLC");
      return clc ? [{ event, clc, active, properties: { ...properties, feature_name_en: one(a, "areaDesc"), feature_name_fr: french.get(clc) } }] : [];
    });
  });
}
