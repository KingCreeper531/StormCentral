/**
 * The forecast the weather service's own office writes for American Samoa, in words, two to four times a day. There the
 * service has no forecast in numbers (`forecastGridData` is null), which stands in for Open-Meteo everywhere else in the
 * U.S. Its text is people's: what isn't understood here is shown as it stands, never guessed at.
 */
import { getJson } from "./api/http";
import type { LatLon } from "./geo";

export interface OfficePeriod {
  /** "Christmas Day", "Sunday through Tuesday": days it put together stay together. */
  name: string;
  /** Its sentences. */
  text: string;
  /** °F, only where it gives a number: "Highs around 88", not "in the upper 80s". */
  high: number | null;
  low: number | null;
}
export interface OfficeForecast {
  issued: string;
  /** Until when it's meant (ISO), as the office says in its first line: some 5 to 14 hours. */
  until: string;
  /** What stands above the first day: "A High Surf Advisory remains in effect". */
  above: string[];
  /** Empty when the text isn't written the way it always is: then `text` has all of it. */
  periods: OfficePeriod[];
  text: string;
}

/** Not Apia, which is another country's Samoa, with a weather service of its own. */
export const inSamoa = ({ lat, lon }: LatLon): boolean => lat > -15 && lat < -10.8 && lon > -171.2 && lon < -168;

/** Tutuila and Aunuu, the Manua Islands, Swains Island and Rose Atoll, as it numbers them. */
const zoneAt = ({ lat, lon }: LatLon): number => (lat > -12 ? 3 : lon > -168.6 ? 4 : lon > -170.2 ? 2 : 1);

/** The numbers in "ASZ001>004-251515-" or "ASZ001-003-251515-". */
function zones(codes: string): number[] {
  return codes.replace(/^ASZ/, "").split("-").flatMap((part) => {
    const [from, to] = part.split(">").map(Number);
    return to ? Array.from({ length: to - from! + 1 }, (_, i) => from! + i) : [from!];
  });
}

const SMALL = /^(and|through|of|the|until|to|night|afternoon|evening|morning|tonight|rest)$/i;
/** "SATURDAY AND SATURDAY NIGHT" → "Saturday and Saturday night". */
const named = (caps: string) =>
  caps
    .trim()
    .split(/\s+/)
    .map((w, i) => (i && SMALL.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");

/** Only where the sentence ends behind it: "around 88 interior and around 80 coast" is two. */
const number = (text: string, what: "Highs" | "Lows") => {
  const m = new RegExp(`\\b${what}\\s+(?:around|near|about)\\s+(\\d{2,3})\\s*(?:\\.(?!\\d)|$)`, "i").exec(text);
  return m ? Number(m[1]) : null;
};

const HOUR = 3_600_000;
/** "251515" is the 25th at 15:15 UTC. One that makes no sense: half a day, about what it always is. */
function goodUntil(ddhhmm: string, issued: string): string {
  const [day, hour, minute] = ddhhmm.match(/\d\d/g)!.map(Number);
  const from = Date.parse(issued);
  const d = new Date(from);
  const at = [0, 1].map((later) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + later, day, hour, minute)).find((t) => t > from && t - from <= 48 * HOUR);
  return new Date(at ?? from + 12 * HOUR).toISOString();
}

/** How long past its time the next one is usually there: up to 2 hours 57 minutes in the 22 of December 18 to 25, 2026. */
const LATE_MS = 3.5 * HOUR;
export const officeLate = (f: OfficeForecast, now: number): boolean => now - Date.parse(f.until) > LATE_MS;

/** Past its time "Tonight" is another night: then with the day it was written, "Tonight (Thursday)". */
export function dayName(f: OfficeForecast, name: string, now: number): string {
  if (now <= Date.parse(f.until) || !/\b(today|tonight|this (morning|afternoon|evening))\b/i.test(name)) return name;
  return `${name} (${new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Pacific/Pago_Pago" }).format(Date.parse(f.issued))})`;
}

/**
 * Where the English part ends. In 8 of those 22 the office left out the "$$" there, and the tides and the whole forecast
 * again in Samoan came right behind.
 */
const END = /^(?:\$\$|&&|Tides at\b|Tala o le Tau\b)/im;

/** Null when it has nothing for the place. */
export function parseOffice(product: string, issued: string, at: LatLon): OfficeForecast | null {
  const zone = zoneAt(at);
  for (const part of product.replace(/\r/g, "").split(new RegExp(END, "gim"))) {
    const head = /^(ASZ\d{3}(?:[->]\d{3})*)-(\d{6})-$/m.exec(part);
    if (!head || !zones(head[1]!).includes(zone)) continue;
    // After the zones their names, and when it was written, up to an empty line.
    const text = part.slice(head.index).replace(/^[\s\S]*?\n\s*\n/, "").trim();
    if (!text) return null;
    const periods = [...text.matchAll(/^\.([A-Z][A-Z' ]*)\.\.\.([\s\S]*?)(?=^\.[A-Z]|$(?![\s\S]))/gm)].map(([, name, said]): OfficePeriod => {
      const words = said!.replace(/\s+/g, " ").trim();
      return { name: named(name!), text: words, high: number(words, "Highs"), low: number(words, "Lows") };
    });
    // A line that begins like a day's and wasn't read as one: then all of it as it stands.
    const whole = periods.length > 0 && periods.length === (text.match(/^\.[^.\s]/gm)?.length ?? 0) && periods.every((p) => p.text);
    const above = text.slice(0, Math.max(0, text.search(/^\.[A-Z]/m))).split(/\n\s*\n/).flatMap((line) => line.replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "") || []);
    return { issued, until: goodUntil(head[2]!, issued), above: whole ? above : [], periods: whole ? periods : [], text };
  }
  return null;
}

export async function fetchOffice(at: LatLon, signal?: AbortSignal): Promise<OfficeForecast | null> {
  const p = await getJson<{ productText?: string; issuanceTime?: string }>("https://api.weather.gov/products/types/ZFP/locations/PPG/latest", { signal, timeoutMs: 12_000 });
  return p.productText && p.issuanceTime ? parseOffice(p.productText, p.issuanceTime, at) : null;
}
