/**
 * What airport stations say fell at a minute. The sensors note when rain or snow began and ended in the remarks of their
 * reports ("RAB16E40"), so an hourly report and the one after tell every minute between them. The archive is Iowa
 * State University's, which the app uses for other things too.
 */
const ARCHIVE = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py";
const MIN = 60_000;
/** Reports this far from the minute still speak for it. */
const NEAR_MS = 75 * MIN;
const PRECIPITATION = new Set(["RA", "SN", "DZ", "UP", "PL", "GR", "GS", "SG", "IC", "PE"]);
const PART = "(?:VC|MI|PR|BC|DR|BL|SH|TS|FZ|RA|SN|DZ|UP|PL|GR|GS|SG|IC|PE)";
const WEATHER = new RegExp(`^[+-]?(${PART}+)$`);
const EVENTS = new RegExp(`(${PART}+)((?:[BE]\\d{2}(?:\\d{2})?)+)`, "g");
const REMARK = new RegExp(`^${PART}+[BE]\\d\\d`);

export interface Report {
  time: number;
  text: string;
}

export interface Station {
  lat: number;
  lon: number;
  fell: "nothing" | "snow" | "other";
}

/** What falls, in one group of letters: "TSRAGR" is rain and hail. Blowing or drifting snow isn't falling. */
function kinds(group: string): string[] {
  const parts: string[] = group.match(/../g) ?? [];
  return parts.includes("BL") || parts.includes("DR") || parts.includes("VC") ? [] : parts.filter((p) => PRECIPITATION.has(p));
}

/** What a report says is falling as it's written. */
function falling(text: string): Set<string> {
  const body = text.split(" RMK")[0]!.split(" TEMPO")[0]!.split(" BECMG")[0]!;
  return new Set(
    body
      .split(/\s+/)
      .slice(1)
      .flatMap((w) => kinds(w.match(WEATHER)?.[1] ?? "")),
  );
}

/** When what began or ended, from a report's remarks. */
function events({ time, text }: Report): { time: number; kind: string; began: boolean }[] {
  const out: { time: number; kind: string; began: boolean }[] = [];
  for (const word of (text.split(" RMK")[1] ?? "").split(/\s+/)) {
    if (!REMARK.test(word)) continue;
    for (const [, group, when] of word.matchAll(EVENTS)) {
      for (const [, what, digits] of when!.matchAll(/([BE])(\d{2,4})/g)) {
        const d = new Date(time);
        if (digits!.length === 4) d.setUTCHours(+digits!.slice(0, 2), +digits!.slice(2));
        else d.setUTCMinutes(+digits!);
        let at = d.getTime();
        // The last such minute before the report.
        while (at > time) at -= digits!.length === 4 ? 24 * 60 * MIN : 60 * MIN;
        for (const kind of kinds(group!)) out.push({ time: at, kind, began: what === "B" });
      }
    }
  }
  return out;
}

/** What fell at a station at a minute, or null when its reports can't say: it has no rain sensor, or it's broken. */
export function fellAt(reports: readonly Report[], time: number): Station["fell"] | null {
  const sorted = [...reports].sort((a, b) => a.time - b.time);
  if (!sorted.some((r) => / AO2/.test(r.text)) || sorted.some((r) => /PWINO/.test(r.text) && Math.abs(r.time - time) <= NEAR_MS)) return null;
  const before = sorted.findLast((r) => r.time <= time);
  if (!before || time - before.time > NEAR_MS || !sorted.some((r) => r.time >= time && r.time - time <= NEAR_MS)) return null;
  const now = falling(before.text);
  for (const e of sorted.flatMap(events).sort((a, b) => a.time - b.time)) {
    if (e.time <= before.time || e.time > time) continue;
    if (e.began) now.add(e.kind);
    else now.delete(e.kind);
  }
  return !now.size ? "nothing" : now.has("SN") || now.has("SG") ? "snow" : "other";
}

/** All stations on the mainland that can say what fell at a minute. */
export async function stationsAt(time: number, load: typeof fetch = fetch): Promise<Station[]> {
  const q = new URLSearchParams([["data", "metar"], ["report_type", "3"], ["report_type", "4"], ["tz", "Etc/UTC"], ["format", "onlycomma"], ["latlon", "yes"]]);
  for (const [n, t] of [["1", time - NEAR_MS], ["2", time + NEAR_MS]] as const) {
    const d = new Date(t);
    q.append(`year${n}`, String(d.getUTCFullYear()));
    q.append(`month${n}`, String(d.getUTCMonth() + 1));
    q.append(`day${n}`, String(d.getUTCDate()));
    q.append(`hour${n}`, String(d.getUTCHours()));
    q.append(`minute${n}`, String(d.getUTCMinutes()));
  }
  const res = await load(`${ARCHIVE}?${q}`, { signal: AbortSignal.timeout(90_000), cache: "no-store" });
  if (!res.ok) throw new Error(`The stations answered ${res.status}`);
  const found = new Map<string, { lat: number; lon: number; reports: Report[] }>();
  for (const line of (await res.text()).split("\n").slice(1)) {
    // station,valid,lon,lat,metar
    const [id, valid, lon, lat, ...text] = line.split(",");
    const place = { lat: Number(lat), lon: Number(lon) };
    if (id?.length !== 3 || !(place.lat > 24 && place.lat < 49.6 && place.lon > -125.5 && place.lon < -66)) continue;
    const s = found.get(id) ?? { ...place, reports: [] };
    s.reports.push({ time: Date.parse(`${valid!.replace(" ", "T")}Z`), text: text.join(",") });
    found.set(id, s);
  }
  return [...found.values()].flatMap(({ lat, lon, reports }) => {
    const fell = fellAt(reports, time);
    return fell ? [{ lat, lon, fell }] : [];
  });
}
