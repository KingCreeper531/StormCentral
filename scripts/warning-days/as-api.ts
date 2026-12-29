/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports -- a tool that reads old bulletins, not part of the app */
/**
 * A day's bulletins as the messages the weather service's own server (api.weather.gov) would send. Written apart from
 * reader.py, which the app is held against: a mistake in one of them shows as a difference.
 *
 * One message for each part and event line, as there. `sent` in the place's own time, `references` with every earlier
 * message of the event, tags from the lines at the foot where the bulletin has them.
 */
import { readdirSync, readFileSync } from "node:fs";

export interface Sent {
  at: number;
  event: string;
  action: string;
  end: number;
  raw: any;
}

const NAMES: Record<string, string> = { TO: "Tornado Warning", SV: "Severe Thunderstorm Warning", FF: "Flash Flood Warning", EW: "Extreme Wind Warning", MA: "Special Marine Warning", SQ: "Snow Squall Warning", DS: "Dust Storm Warning" };
/** Warnings (W), watches (A) and advisories (Y) that go by zones. */
export const ZONE_NAMES: Record<string, string> = Object.fromEntries(Object.entries({ WS: "Winter Storm", WW: "Winter Weather", BZ: "Blizzard", LE: "Lake Effect Snow", IS: "Ice Storm", WC: "Wind Chill", HW: "High Wind", WI: "Wind", HZ: "Hard Freeze", FZ: "Freeze" }).flatMap(([k, v]) => [[`${k}.W`, `${v} Warning`], [`${k}.A`, `${v} Watch`], [`${k}.Y`, `${v} Advisory`]]));
const OFFSET: Record<string, string> = { EST: "-05:00", EDT: "-04:00", CST: "-06:00", CDT: "-05:00", MST: "-07:00", MDT: "-06:00", PST: "-08:00", PDT: "-07:00", AST: "-04:00", AKST: "-09:00", AKDT: "-08:00", HST: "-10:00" };
const local = (ms: number, off: string) => `${new Date(ms + (off[0] === "-" ? -1 : 1) * (Number(off.slice(1, 3)) * 60 + Number(off.slice(4))) * 60_000).toISOString().slice(0, 19)}${off}`;
const vtecTime = (s: string) => (s.startsWith("000000") ? NaN : Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(7, 9), +s.slice(9, 11)));

export function messagesOf(folder: string, day: string, names: Record<string, string> = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [`${k}.W`, v]))): Sent[] {
  const bulletins: { office: string; at: number; lines: string[]; n: number }[] = [], had = new Set<string>();
  const first = Date.parse(`${day}T00:00Z`) - 2 * 86_400_000;
  for (const f of readdirSync(folder).filter((x) => x.startsWith(day)).sort()) {
    for (const text of readFileSync(`${folder}/${f}`, "latin1").split("\u0003")) {
      const lines = text.replace(/[\r\u0001]/g, "").split("\n").map((l) => l.trimEnd());
      const h = lines.findIndex((l) => /^[A-Z]{4}\d\d [A-Z]{4} \d{6}/.test(l));
      if (h < 0) continue;
      const [, office, stamp] = lines[h]!.split(" ") as [string, string, string];
      let at = first;
      while (new Date(at).getUTCDate() !== +stamp.slice(0, 2)) at += 86_400_000;
      at += (+stamp.slice(2, 4) * 60 + +stamp.slice(4)) * 60_000;
      const same = `${office} ${stamp} ${lines.slice(h + 1).join(" ").replace(/\s+/g, " ")}`;
      if (had.has(same)) continue;
      had.add(same);
      bulletins.push({ office, at, lines: lines.slice(h + 1), n: bulletins.length });
    }
  }
  bulletins.sort((a, b) => a.at - b.at || a.n - b.n);
  const out: Sent[] = [], before = new Map<string, { identifier: string; sent: string }[]>();
  for (const b of bulletins) {
    const seg: string[][] = [[]];
    for (const l of b.lines) if (l.startsWith("$$")) seg.push([]); else seg.at(-1)!.push(l);
    seg.forEach((lines, s) => {
      const codes = lines.flatMap((l) => (/^\/O\.[A-Z]{3}\.[A-Z]{4}\.[A-Z]{2}\.[A-Z]\.\d{4}\./.test(l) ? [l.trim()] : []));
      if (!codes.length) return;
      const top = lines.findIndex((l) => l.startsWith("/")), ugc: string[] = [];
      let head = top - 1;
      while (head >= 0 && /^[A-Z0-9>-]+-$/.test(lines[head]!)) head--;
      let state = "";
      for (const p of lines.slice(head + 1, top).join("").split("-")) {
        const m = /^([A-Z]{2}[CZ])?(\d{3})(?:>(\d{3}))?$/.exec(p);
        if (!m) continue;
        state = m[1] ?? state;
        for (let k = +m[2]!; k <= +(m[3] ?? m[2]!); k++) ugc.push(state + String(k).padStart(3, "0"));
      }
      const words = lines.slice(lines.findLastIndex((l) => /^\/\S+\/$/.test(l)) + 1), all = words.join("\n");
      const zone = OFFSET[/\b\d{3,4} [AP]M ([A-Z]{3,4})\b/.exec(all)?.[1] ?? ""] ?? OFFSET[/\b\d{3,4} [AP]M ([A-Z]{3,4})\b/.exec(b.lines.join("\n"))?.[1] ?? ""] ?? "+00:00";
      const foot = words.findIndex((l) => l === "&&" || l.startsWith("LAT...LON")), told = (foot < 0 ? words : words.slice(0, foot)).join("\n").trim();
      const [text, todo] = told.split(/^PRECAUTIONARY\/PREPAREDNESS ACTIONS\.\.\.$/m) as [string, string?];
      const numbers = /^LAT\.\.\.LON([\s\d]+)/m.exec(all)?.[1]?.trim().split(/\s+/).map(Number) ?? [];
      const ring: number[][] = [];
      for (let k = 0; k + 1 < numbers.length; k += 2) ring.push([-(numbers[k + 1]! < 3000 ? 100 + numbers[k + 1]! / 100 : numbers[k + 1]! / 100), numbers[k]! / 100]);
      if (ring.length) ring.push(ring[0]!);
      const mot = /^TIME\.\.\.MOT\.\.\.LOC (\d\d)(\d\d)Z (\d+DEG) (\d+KT)([\s\d]+)/m.exec(all), tag = (re: RegExp) => re.exec(all)?.[1]?.trim();
      const where: string[] = [];
      const spots = mot?.[5]!.trim().split(/\s+/).map(Number) ?? [];
      for (let k = 0; k + 1 < spots.length; k += 2) where.push(`${(spots[k]! / 100).toFixed(2)},-${(spots[k + 1]! / 100).toFixed(2)}`);
      const headline = /^\.\.\.([\s\S]+?)\.\.\.\s*$/m.exec(text)?.[1]?.replace(/\s+/g, " ");
      codes.forEach((code, c) => {
        const [, action, office, kind, grade, number, begins, ends] = /^\/O\.([A-Z]{3})\.([A-Z]{4})\.([A-Z]{2})\.([A-Z])\.(\d{4})\.(\S{12})-(\S{12})\//.exec(code) ?? [];
        const name = names[`${kind}.${grade}`];
        if (!kind || !name || number === "0000") return;
        const event = `${office}.${kind}.${grade}.${number}`, id = `urn:oid:2.49.0.1.840.0.${b.n.toString(16).padStart(8, "0")}.${String(s + 1).padStart(3, "0")}.${c + 1}`, sent = local(b.at, zone), over = /CAN|EXP|UPG/.test(action!);
        const refs = before.get(event) ?? [], had = out.findLast((x) => x.event === event && !Number.isNaN(x.end));
        const end = Number.isNaN(vtecTime(ends!)) ? (had?.end ?? NaN) : vtecTime(ends!);
        const params: Record<string, string[]> = { VTEC: [code], ...((names === ZONE_NAMES ? all.split(/\.\.\./).map((x) => x.replace(/\s+/g, " ").trim()).find((x) => x.toUpperCase().includes(name.toUpperCase())) : headline) && { NWSheadline: [names === ZONE_NAMES ? all.split(/\.\.\./).map((x) => x.replace(/\s+/g, " ").trim()).find((x) => x.toUpperCase().includes(name.toUpperCase()))! : headline!] }) };
        if (mot) { const day = new Date(b.at + 6 * 3_600_000).toISOString().slice(0, 10); let t = Date.parse(`${day}T${mot[1]}:${mot[2]}Z`); while (t > b.at + 6 * 3_600_000) t -= 86_400_000; params.eventMotionDescription = [`${new Date(t).toISOString().slice(0, 19)}-00:00...storm...${mot[3]}...${mot[4]}...${where.join(" ")}`]; }
        const old = /^(?:WIND\.\.\.HAIL|HAIL\.\.\.WIND) (.+)$/m.exec(all)?.[1];
        const hail = tag(/^(?:MAX )?HAIL(?: SIZE)?\.\.\.(.+)$/m) ?? /([<>]?\s*[\d.]+)\s*IN/.exec(old ?? "")?.[1], wind = tag(/^(?:MAX )?WIND(?: GUST)?\.\.\.(?!HAIL)(.+)$/m) ?? /([<>]?\s*\d+)\s*MPH/.exec(old ?? "")?.[1];
        const detection = tag(/^TORNADO\.\.\.(.+)$/m), threat = tag(/^TORNADO DAMAGE THREAT\.\.\.(.+)$/m), storm = tag(/^THUNDERSTORM DAMAGE THREAT\.\.\.(.+)$/m), flood = tag(/^FLASH FLOOD DAMAGE THREAT\.\.\.(.+)$/m);
        Object.assign(params, hail && { maxHailSize: [hail.replace(/IN$/, "")] }, wind && { maxWindGust: [/MPH|KT/i.test(wind) ? wind : `${wind} MPH`] }, detection && { tornadoDetection: [detection] }, threat && { tornadoDamageThreat: [threat] }, storm && { thunderstormDamageThreat: [storm] }, flood && { flashFloodDamageThreat: [flood] });
        out.push({ at: b.at, event, action: action!, end, raw: {
          id: `https://api.weather.gov/alerts/${id}`, type: "Feature", geometry: ring.length > 3 ? { type: "Polygon", coordinates: [ring] } : null,
          properties: {
            id, status: "Actual", messageType: over ? "Cancel" : action === "NEW" ? "Alert" : "Update", event: name, sent, effective: sent, onset: Number.isNaN(vtecTime(begins!)) ? sent : local(vtecTime(begins!), zone), expires: local(end, zone), ends: local(end, zone),
            severity: names === ZONE_NAMES ? (grade === "W" ? "Severe" : "Moderate") : kind === "TO" || kind === "EW" ? "Extreme" : "Severe", urgency: over ? "Past" : "Immediate", certainty: "Observed", senderName: `NWS ${office!.slice(1)}`, areaDesc: "", geocode: { UGC: ugc }, affectedZones: ugc.map((u) => `https://api.weather.gov/zones/${u[2] === "C" ? "county" : "forecast"}/${u}`),
            headline: `${name} issued by NWS ${office!.slice(1)}`, description: text.trim(), instruction: todo?.trim() ?? null, references: refs.length ? refs.map((r) => ({ ...r })) : [], parameters: params,
          },
        } });
        before.set(event, [...refs, { identifier: id, sent }]);
      });
    });
  }
  return out;
}

/** What its list of everything in effect holds at a moment: no cancellations, nothing that ended, nothing a later message took over. */
export function inEffectOn(all: readonly Sent[], t: number): any[] {
  const now = all.filter((m) => m.at <= t), newest = new Map<string, number>();
  for (const m of now) newest.set(m.event, m.at);
  return now.filter((m) => m.at === newest.get(m.event) && m.raw.properties.messageType !== "Cancel" && m.end > t).map((m) => m.raw);
}
