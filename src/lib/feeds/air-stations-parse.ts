import { POLLUTANTS, type AirStation, type Pollutant } from "../science/measured-air";

/** A station as the file has it, before anybody asks from somewhere. */
export type Station = Omit<AirStation, "km">;

const COLUMNS: Record<Pollutant, string> = { pm25: "PM25_AQI", o3: "OZONE_AQI", pm10: "PM10_AQI", no2: "NO2_AQI" };

/** The fields of a line in which every one stands in quotes, and may have commas in it. */
function fields(line: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < line.length; i++) {
    let end = line.indexOf(",", i);
    let text = "";
    if (line[i] === '"') {
      let to = i + 1;
      while (to < line.length && (line[to] !== '"' || line[to + 1] === '"')) to += line[to] === '"' ? 2 : 1;
      text = line.slice(i + 1, to).replaceAll('""', '"');
      end = line.indexOf(",", to);
    } else text = line.slice(i, end < 0 ? line.length : end);
    out.push(text.trim());
    if (end < 0) break;
    i = end;
    if (i === line.length - 1) out.push("");
  }
  return out;
}

/** "12/24/2026", "08:00": the beginning of the hour, in UTC. Epoch seconds. */
function hourOf(date: string, time: string): number {
  const [, m, d, y] = /^(\d\d?)\/(\d\d?)\/(\d{2}|\d{4})$/.exec(date) ?? [];
  const [, h] = /^(\d\d?):00$/.exec(time) ?? [];
  return y && h ? Date.UTC(y.length === 2 ? 2000 + Number(y) : Number(y), Number(m) - 1, Number(d), Number(h)) / 1000 : NaN;
}

/** AirNow's hourly file: every station that has an index for that hour. What isn't an index of the EPA's scale is left out. */
export function parseAirStations(text: string): Station[] {
  const lines = text.split(/\r?\n/);
  const names = fields(lines[0] ?? "");
  const col = (name: string) => names.indexOf(name);
  const at = { id: col("AQSID"), name: col("SiteName"), lat: col("Latitude"), lon: col("Longitude"), date: col("ValidDate"), time: col("ValidTime"), agency: col("DataSource") };
  const indexes = POLLUTANTS.map((p) => [p, col(COLUMNS[p])] as const);
  if (Object.values(at).some((i) => i < 0) || indexes.some(([, i]) => i < 0)) throw new Error("AirNow's file has other columns than before");
  const out: Station[] = [];
  for (let k = 1; k < lines.length; k++) {
    if (!lines[k]) continue;
    const f = fields(lines[k]!);
    const [lat, lon, from] = [Number(f[at.lat] || NaN), Number(f[at.lon] || NaN), hourOf(f[at.date] ?? "", f[at.time] ?? "")];
    if (!f[at.id] || !Number.isFinite(from) || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (lat === 0 && lon === 0)) continue;
    const values: Station["values"] = {};
    for (const [p, i] of indexes) {
      const aqi = f[i] ? Number(f[i]) : NaN;
      if (aqi >= 0 && aqi <= 999) values[p] = { aqi: Math.round(aqi), from };
    }
    if (Object.keys(values).length) out.push({ id: f[at.id]!, name: f[at.name]!, agency: f[at.agency]!, lat, lon, values });
  }
  // A copy: pieces cut from the text would keep all of it in memory.
  return JSON.parse(JSON.stringify(out)) as Station[];
}

/** The hours together, given from the oldest to the newest: of each pollutant a station's newest index. */
export function newestOf(hours: readonly (readonly Station[])[]): Station[] {
  const all = new Map<string, Station>();
  for (const hour of hours)
    for (const s of hour) {
      const before = all.get(s.id);
      all.set(s.id, before ? { ...s, values: { ...before.values, ...s.values } } : s);
    }
  return [...all.values()];
}
