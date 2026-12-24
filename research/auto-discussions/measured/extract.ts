/**
 * What balloons and stations measured against the model, a file a run: <out>/<YYYYMMDDHH>.json. See RULES.md for which count.
 * Usage: node measured.mjs <days file> <out folder> <part> <parts>
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import BALLOONS from "../../../src/lib/auto-outlook/balloons.json";
import { squareOf } from "../../../src/lib/auto-outlook/grid";
import { balloons, CHECKED, get, hrrr } from "../../../outlook/load";

const [, , daysFile, out, part, parts] = process.argv as [string, string, string, string, string, string];
const HOUR = 3_600_000;
const MIN = 60_000;
const GROUND = [["TMP:2 m", "t2"], ["DPT:2 m", "td2"], ["UGRD:10 m", "u"], ["VGRD:10 m", "v"]].map(([idx, name]) => ({ idx: idx!, name: name!, how: "mean" as const }));
const r1 = (v: number) => Math.round(v * 10) / 10;

type Row = number[];
/** The newest report of each station from 40 to 65 minutes after the run's time: square, and measured less model for temperature, dew point (°C) and wind (m/s, null when variable). */
async function stations(run: Date): Promise<(number | null)[][]> {
  const at = (m: number) => `${new Date(run.getTime() + m * MIN).toISOString().slice(0, 16)}Z`;
  const [csv, model] = await Promise.all([
    get(`https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?data=tmpf&data=dwpf&data=drct&data=sknt&tz=Etc/UTC&format=onlycomma&latlon=yes&missing=M&trace=T&direct=no&report_type=3&report_type=4&sts=${at(40)}&ets=${at(66)}`),
    hrrr(run, 1, GROUND),
  ]);
  if (!csv || !model) throw new Error("no stations or no model");
  const newest = new Map<string, { time: number; row: (number | null)[] }>();
  const lines = new TextDecoder().decode(csv).trim().split("\n");
  if (lines[0]!.trim() !== "station,valid,lon,lat,tmpf,dwpf,drct,sknt") throw new Error(`another form: ${lines[0]}`);
  for (const line of lines.slice(1)) {
    const [id, valid, lon, lat, tmpf, dwpf, drct, sknt] = line.trim().split(",") as string[];
    const time = Date.parse(`${valid!.replace(" ", "T")}Z`);
    const [t, d] = [(Number(tmpf) - 32) / 1.8, (Number(dwpf) - 32) / 1.8];
    const s = squareOf(Number(lat), Number(lon));
    if (s < 0 || time > run.getTime() + 65 * MIN || !Number.isFinite(t) || !Number.isFinite(d) || (newest.get(id!)?.time ?? 0) > time) continue;
    const [mt, md, mu, mv] = ["t2", "td2", "u", "v"].map((k) => model.get(k)![s]!) as [number, number, number, number];
    if (!Number.isFinite(mt + md + mu + mv)) continue;
    const [k, a] = [Number(sknt) * 0.514444, (Number(drct) * Math.PI) / 180];
    const wind = k === 0 ? [0, 0] : Number.isFinite(k + a) ? [-k * Math.sin(a), -k * Math.cos(a)] : null;
    newest.set(id!, { time, row: [s, r1(t - (mt - 273.15)), r1(d - (md - 273.15)), wind && r1(wind[0]! - mu), wind && r1(wind[1]! - mv)] });
  }
  return [...newest.values()].map((n) => n.row);
}

const flown = new Map<number, Promise<Row[]>>();
/** Square, and CAPE measured and in the model (J/kg), dew point and shear measured less model. */
function sondes(now: Date): Promise<Row[]> {
  const time = Math.floor((now.getTime() - 1.25 * HOUR) / (12 * HOUR)) * 12 * HOUR;
  if (now.getTime() - time > 8 * HOUR) return Promise.resolve([]);
  if (!flown.has(time)) {
    flown.set(time, (async () => {
      const list = await balloons(now);
      if (!list.length) return [];
      const model = await hrrr(new Date(time - HOUR), 1, CHECKED);
      if (!model) throw new Error("no model for the balloons");
      return list.flatMap((b): Row[] => {
        const town = (BALLOONS as Record<string, { lat: number; lon: number }>)[b.station];
        const s = town ? squareOf(town.lat, town.lon) : -1;
        const v = (k: string) => model.get(k)![s]!;
        if (s < 0 || !Number.isFinite(v("mlcape"))) return [];
        return [[s, Math.round(b.cape), Math.round(v("mlcape")), r1(b.dew - (v("td2") - 273.15)), r1(b.shear - Math.hypot(v("su"), v("sv")))]];
      });
    })());
  }
  return flown.get(time)!;
}

const jobs = readFileSync(daysFile, "utf8").trim().split("\n").filter((_, i) => i % +parts === +part);
let failed = 0;
for (const [n, d] of jobs.entries()) {
  flown.clear();
  for (const h of [12, 15, 18, 21, 24, 27, 30, 33]) {
    const run = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), h));
    const file = `${out}/${run.toISOString().slice(0, 13).replace(/\D/g, "")}.json`;
    if (existsSync(file)) continue;
    try {
      const [s, b] = await Promise.all([stations(run), sondes(new Date(run.getTime() + 70 * MIN))]);
      writeFileSync(`${file}.tmp`, JSON.stringify({ stations: s, balloons: b }));
      renameSync(`${file}.tmp`, file);
    } catch (e) {
      failed++;
      console.log(`FAILED ${file} ${e instanceof Error ? e.message : e}`);
    }
  }
  console.log(`${new Date().toISOString()} ${n + 1}/${jobs.length}`);
}
console.log(`DONE failed ${failed}`);
