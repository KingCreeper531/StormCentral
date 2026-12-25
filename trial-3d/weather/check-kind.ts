/** Does NOAA's radar kind (rain, snow) agree with what airports report at the same time? node check-kind.mjs reports.csv 2026-12-17T14:00Z … (reports: station,valid,lon,lat,wxcodes,tmpf) */
import { readFileSync } from "node:fs";
import { gunzipSync, inflateSync } from "node:zlib";
import { MRMS_BUCKET } from "../../mosaic/noaa";
import { kindOf, RAIN, SNOW, UNSURE } from "./radar-cut";
const [, , csv, ...times] = process.argv;
const rows = readFileSync(csv!, "utf8").trim().split("\n").slice(1).map((l) => l.split(","));
const map = async (name: string, at: number) => {
  const d = new Date(at).toISOString(); const day = d.slice(0, 10).replaceAll("-", "");
  const text = await (await fetch(`${MRMS_BUCKET}/?list-type=2&prefix=CONUS/${name}/${day}/MRMS_${name}_${day}-${d.slice(11, 13)}${d.slice(14, 15)}`)).text();
  const key = [...text.matchAll(/<Key>([^<]+)/g)].map((m) => m[1]!)[0]!; const b = gunzipSync(Buffer.from(await (await fetch(`${MRMS_BUCKET}/${key}`)).arrayBuffer()));
  const part: Record<number, number> = {}; for (let p = 16; p < b.length - 5; p += b.readUInt32BE(p)) { part[b[p + 4]!] = p; if (b[p + 4] === 7) break; }
  const rep = part[5]!, png = b.subarray(part[7]! + 5), deep = png[24]! / 8, w = 7000, h = 3500; const sg = (v: number) => (v & 0x8000 ? -(v & 0x7fff) : v);
  const [low, bin, dec] = [b.readFloatBE(rep + 11), 2 ** sg(b.readUInt16BE(rep + 15)), 10 ** -sg(b.readUInt16BE(rep + 17))]; const parts: Buffer[] = [];
  for (let p = 8; p + 8 <= png.length; p += 12 + png.readUInt32BE(p)) if (png.toString("latin1", p + 4, p + 8) === "IDAT") parts.push(png.subarray(p + 8, p + 8 + png.readUInt32BE(p)));
  const raw = inflateSync(Buffer.concat(parts)), row = w * deep;
  for (let y = 0; y < h; y++) { const o = y * (row + 1), f = raw[o]!; if (f) for (let i = 0; i < row; i++) { const a = i >= deep ? raw[o + 1 + i - deep]! : 0, u = y ? raw[o - row + i]! : 0, c = y && i >= deep ? raw[o - row + i - deep]! : 0, q = a + u - c, pa = Math.abs(q - a), pu = Math.abs(q - u), pc = Math.abs(q - c); raw[o + 1 + i]! += f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : pa <= pu && pa <= pc ? a : pu <= pc ? u : c; } }
  return (lat: number, lon: number) => { const x = Math.round((lon + 129.995) * 100), y = Math.round((54.995 - lat) * 100); if (x < 0 || y < 0 || x >= w || y >= h) return -3; const o = y * (row + 1) + 1 + x * deep; return (low + (deep === 2 ? raw.readUInt16BE(o) : raw[o]!) * bin) * dec; };
};
/**
 * Three ways, on the same reports:
 *  file:    NOAA's file of what falls, how much from NOAA's file of rates
 *  mixed:   NOAA's file of what falls, how much from the radar picture that's on the screen anyway (20 dBZ and more, as "Rain now" counts)
 *  picture: the radar picture, and rain or snow from the temperature alone
 *  mixed 5, picture 5, 10: from 5 or 10 dBZ on where it's 0.5 °C or colder, or NOAA says snow: snow echoes are faint
 *  mixed 5/10, picture 5/10: snow from 5 dBZ on, rain from 10
 * "dry": airports that report nothing falling. Some have no instrument for it, so a few of these may be wrong.
 */
type Said = "snow" | "rain" | "dry";
const WAYS = ["file", "mixed", "mixed 5", "mixed 5/10", "picture", "picture 10", "picture 5", "picture 5/10"] as const;
const LIMITS = [0.5, 2.5];
const byAir = (c: number | null) => (c === null ? "unsure" : c <= LIMITS[0]! ? "snow" : c >= LIMITS[1]! ? "rain" : "unsure");
const n: Record<string, number> = {};
const count = (...k: string[]) => (n[k.join(" ")] = (n[k.join(" ")] ?? 0) + 1);
const tens: [string, number][] = [];
const all: Record<Said, number> = { snow: 0, rain: 0, dry: 0 };
for (const t of times) {
  const at = Date.parse(t);
  const [flag, rate, dbz] = await Promise.all([map("PrecipFlag_00.00", at), map("PrecipRate_00.00", at), map("MergedBaseReflectivityQC_00.50", at)]);
  const done = new Set<string>();
  for (const [id, valid, lon, lat, wx, f] of rows) {
    if (Math.abs(Date.parse(valid!.replace(" ", "T") + "Z") - at) > 10 * 60_000 || done.has(id!)) continue;
    const said: Said | null = /SN/.test(wx!) && !/RA|PL|FZ|BLSN|VC/.test(wx!) ? "snow" : /RA/.test(wx!) && !/SN|PL|FZ|VC/.test(wx!) ? "rain" : wx === "M" ? "dry" : null;
    if (!said || !f || f === "M") continue;
    done.add(id!);
    all[said]++;
    const celsius = (Number(f) - 32) / 1.8;
    const fl = Math.round(flag(+lat!, +lon!));
    const kind = kindOf(fl);
    const typed = kind === UNSURE ? byAir(celsius) : kind === SNOW ? "snow" : kind === RAIN ? "rain" : "nothing";
    const [r, z] = [rate(+lat!, +lon!), dbz(+lat!, +lon!)];
    if (kind === UNSURE && r >= 0.2 && said !== "dry") tens.push([said, celsius]);
    if (r >= 0.2) count("flag", String(fl), said);
    count("file", said, r >= 0.2 ? typed : "nothing");
    count("mixed", said, z >= 20 ? typed : "nothing");
    count("mixed 5", said, z >= (typed === "snow" ? 5 : 20) ? typed : "nothing");
    count("mixed 5/10", said, z >= (typed === "snow" ? 5 : 10) ? typed : "nothing");
    count("picture 5/10", said, z >= (byAir(celsius) === "snow" ? 5 : 10) ? byAir(celsius) : "nothing");
    count("picture", said, z >= 20 ? byAir(celsius) : "nothing");
    for (const least of [10, 5]) count(`picture ${least}`, said, z >= (byAir(celsius) === "snow" ? least : 20) ? byAir(celsius) : "nothing");
  }
}
console.log("airports with snow", all.snow, "with rain", all.rain, "with nothing", all.dry, "at", times.length, "moments");
for (const w of WAYS) for (const said of ["snow", "rain", "dry"] as const) console.log(w.padEnd(13), said, ["snow", "rain", "unsure", "nothing"].map((k) => `${k} ${n[`${w} ${said} ${k}`] ?? 0}`).join(", "));
console.log("NOAA's numbers:", Object.entries(n).filter(([k]) => k.startsWith("flag")).map(([k, v]) => `${k.slice(5)} ${v}`).join(", "));
for (const [name, on] of [["up to 0.5 °C", (c: number) => c <= 0.5], ["between", (c: number) => c > 0.5 && c < 2.5], ["from 2.5 °C", (c: number) => c >= 2.5]] as const) console.log("10,", name, "snow", tens.filter(([s, c]) => s === "snow" && on(c)).length, "rain", tens.filter(([s, c]) => s === "rain" && on(c)).length);
