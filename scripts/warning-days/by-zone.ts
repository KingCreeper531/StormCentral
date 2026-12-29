/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/** What goes by zones, and floods and special weather statements, as the messages the weather service's own server would send. */
import { readdirSync, readFileSync } from "node:fs";

const NAMES: Record<string, string> = { "TO.A": "Tornado Watch", "SV.A": "Severe Thunderstorm Watch", "HU.W": "Hurricane Warning", "HU.A": "Hurricane Watch", "TR.W": "Tropical Storm Warning", "TR.A": "Tropical Storm Watch", "SS.W": "Storm Surge Warning", "SS.A": "Storm Surge Watch", "FL.W": "Flood Warning", "FA.W": "Flood Warning", "FL.Y": "Flood Advisory", "FA.Y": "Flood Advisory", ...Object.fromEntries(Object.entries({ WS: "Winter Storm", WW: "Winter Weather", BZ: "Blizzard", LE: "Lake Effect Snow", IS: "Ice Storm", WC: "Wind Chill", HW: "High Wind", WI: "Wind", HZ: "Hard Freeze", FZ: "Freeze" }).flatMap(([k, v]) => [[`${k}.W`, `${v} Warning`], [`${k}.A`, `${v} Watch`], [`${k}.Y`, `${v} Advisory`]])) };
const OFFSET: Record<string, number> = { AST: -4, EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7, AKDT: -8, AKST: -9, HST: -10, ChST: 10, SST: -11 };
const iso = (ms: number, h: number) => (Number.isFinite(ms) ? `${new Date(ms + h * 3_600_000).toISOString().slice(0, 19)}${h < 0 ? "-" : "+"}${String(Math.abs(h)).padStart(2, "0")}:00` : null);
const stamp = (s: string) => (s.startsWith("000000") ? NaN : Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(7, 9), +s.slice(9, 11)));
const onDay = (near: number, d: number, h: number, m: number) => { for (let k = -2; k < 9; k++) { const x = new Date(near + k * 86_400_000); if (x.getUTCDate() === d) return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), d, h, m); } return NaN; };

export interface Msg { at: number; key: string; over: boolean; until: number; codes: string[]; ring: number[][]; raw: any; /** Of a river: 1 minor, 2 moderate, 3 major by the gauge's line for machines. */ bad: number; river: string }
/** `stays`: a message that has run out before its warning stays listed. */
export function byZone(folder: string, day: string, stays: string, today = false): Msg[] {
  const all: Msg[] = [], had = new Set<string>();
  for (const f of readdirSync(folder).filter((x) => x.startsWith(day)))
    for (const text of readFileSync(`${folder}/${f}`, "latin1").split("\u0003")) {
      const head = /^[A-Z]{4}\d\d ([A-Z]{4}) (\d\d)(\d\d)(\d\d).*\n+(\w+)/m.exec(text.replace(/\r/g, ""));
      if (!head || head[1] === "KNHC" || had.has(text)) continue;
      had.add(text);
      let at = Date.parse(`${day}T00:00Z`) - 86_400_000;
      at = onDay(at + 2 * 86_400_000, +head[2]!, +head[3]!, +head[4]!);
      text.replace(/\r/g, "").split(/^\$\$/m).forEach((part, s) => {
        const lines = part.split("\n").map((l) => l.trimEnd()), first = lines.findIndex((l) => /^[A-Z]{2}[CZ]\d{3}[->]/.test(l));
        if (first < 0) return;
        let last = first;
        while (!/\d{6}-$/.test(lines[last] ?? "-") && last - first < 40) last++;
        const pieces = lines.slice(first, last + 1).join("").split("-").filter(Boolean), stop = /^(\d\d)(\d\d)(\d\d)$/.exec(pieces.pop() ?? "");
        if (!stop) return;
        const codes: string[] = [];
        let state = "";
        for (const p of pieces) { const m = /^([A-Z]{2}[CZ])?(\d{3})(?:>(\d{3}))?$/.exec(p); if (m) { state = m[1] ?? state; for (let k = +m[2]!; k <= +(m[3] ?? m[2]!); k++) codes.push(state + String(k).padStart(3, "0")); } }
        const purge = onDay(at, +stop[1]!, +stop[2]!, +stop[3]!), off = OFFSET[/\b\d{3,4} [AP]M (\w{3,4}) /.exec(part)?.[1] ?? ""] ?? 0;
        const vtec = lines.filter((l) => /^\/O\./.test(l)), spot = part.search(/^LAT\.\.\.LON/m), n = spot < 0 ? [] : (/^LAT\.\.\.LON([\s\d]+)/.exec(part.slice(spot))?.[1] ?? "").trim().split(/\s+/).map(Number), ring: number[][] = [];
        for (let k = 0; k + 1 < n.length; k += 2) ring.push([-(n[k + 1]! < 3000 ? 100 + n[k + 1]! / 100 : n[k + 1]! / 100), n[k]! / 100]);
        if (ring.length) ring.push(ring[0]!);
        const body = lines.slice(last + 1).filter((l) => !l.startsWith("/")).join("\n").split(/^&&|^LAT\.\.\.LON|^PRECAUTIONARY\/PREPAREDNESS/m)[0]!.trim(), headline = /^\.\.\.([\s\S]+?)\.\.\.\s*$/m.exec(body)?.[1]?.replace(/\s+/g, " ");
        // How bad a river gets, by the worst of its gauges here, and the river's name; `today`: said in the lines that today's bulletins have.
      const bad = Math.max(0, ...[...part.matchAll(/^\/\w{5}\.([0-3NU])\.\w\w\./gm)].map((m) => Number(m[1]) || 0)), river = (/Flood Warning for\s+(?:the )?([^.*]+?)\s*\.?\s*\n/i.exec(part)?.[1] ?? "").replace(/\s+/g, " ").replace(/\bNEAR\w?\b/, "near");
      const lead = today && bad && !/^\* WHAT\.\.\./m.test(part) ? `* WHAT...${["", "Minor", "Moderate", "Major"][bad]} flooding is forecast.\n* WHERE...${river}.\n\n` : today && /\.FA\.W\./.test(part) && !/^\* WHAT\.\.\./m.test(part) ? `* WHAT...Flooding caused by ${/\b(?:dam|levee) (?:failure|break|breach)|\b(?:failure|break|breach) of (?:the|a) (?:\w+ ){0,3}(?:dam|levee)/i.test(part) ? "a dam failure" : "excessive rainfall"} is expected.\n\n` : "";
      const add = (key: string, event: string, action: string, begins: number, ends: number, line?: string) => {
          const over = /CAN|EXP|UPG/.test(action), id = `${head[5]}-${head[2]}${head[3]}${head[4]}-${all.length}.${s}`, earlier = key.startsWith("SPS") ? [] : all.filter((m) => m.key === key && m.codes.some((c) => codes.includes(c))).slice(-5);
          all.push({ at, key, over, until: stays ? (Number.isNaN(ends) ? purge : ends) : Math.min(purge, Number.isNaN(ends) ? Infinity : ends), codes, ring, bad, river, raw: { type: "Feature", geometry: ring.length > 3 ? { type: "Polygon", coordinates: [ring] } : null, properties: {
            id, status: "Actual", messageType: over ? "Cancel" : earlier.length ? "Update" : "Alert", event, sent: iso(at, off), effective: iso(at, off), onset: iso(Number.isNaN(begins) ? at : begins, off), expires: iso(purge, off), ends: iso(ends, off), severity: event === "Tornado Watch" ? "Extreme" : /Warning$|Thunderstorm Watch$/.test(event) ? "Severe" : "Moderate", urgency: "Expected", certainty: "Likely",
            senderName: `NWS ${head[1]!.slice(1)}`, areaDesc: codes.join("; "), geocode: { UGC: codes }, affectedZones: codes.map((c) => `https://api.weather.gov/zones/${c[2] === "C" ? "county" : "forecast"}/${c}`), headline: `${event} issued by NWS ${head[1]!.slice(1)}`, description: lead + body, instruction: null, references: earlier.map((m) => ({ identifier: m.raw.properties.id, sent: m.raw.properties.sent })), parameters: { ...(line && { VTEC: [line] }), ...(headline && { NWSheadline: [headline] }) },
          } } });
        };
        if (head[5]!.startsWith("SPS")) return add(`SPS ${head[1]} ${all.length}`, "Special Weather Statement", "NEW", NaN, NaN);
        for (const l of vtec) { const m = /^\/O\.([A-Z]{3})\.([A-Z]{4})\.([A-Z]{2}\.[A-Z])\.(\d{4})\.(\S{12})-(\S{12})\//.exec(l); if (m && NAMES[m[3]!] && m[4] !== "0000") add(`${m[2]}.${m[3]}.${m[4]}`, NAMES[m[3]!]!, m[1]!, stamp(m[5]!), stamp(m[6]!), l); }
      });
    }
  return all.sort((a, b) => a.at - b.at);
}
