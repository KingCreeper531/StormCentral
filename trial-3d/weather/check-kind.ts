/** Does NOAA's radar kind (rain, snow) agree with what airports report at the same time? node check-kind.mjs reports.csv 2026-12-17T14:00Z … (reports: station,valid,lon,lat,wxcodes) */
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
const n = { snow: { snow: 0, rain: 0, unsure: 0, none: 0 }, rain: { snow: 0, rain: 0, unsure: 0, none: 0 } };
for (const t of times) { const at = Date.parse(t); const [flag, rate] = await Promise.all([map("PrecipFlag_00.00", at), map("PrecipRate_00.00", at)]); const done = new Set<string>();
  for (const [id, valid, lon, lat, wx] of rows) { if (Math.abs(Date.parse(valid!.replace(" ", "T") + "Z") - at) > 8 * 60_000 || done.has(id!)) continue;
    const said = /SN/.test(wx!) && !/RA|PL|FZ|BLSN|VC/.test(wx!) ? "snow" : /RA/.test(wx!) && !/SN|PL|FZ|VC/.test(wx!) ? "rain" : null; if (!said) continue; done.add(id!);
    const k = kindOf(Math.round(flag(+lat!, +lon!))), r = rate(+lat!, +lon!); n[said][r < 0.2 ? "none" : k === SNOW ? "snow" : k === RAIN ? "rain" : k === UNSURE ? "unsure" : "none"]++; } }
for (const [said, m] of Object.entries(n)) { const all = m.snow + m.rain + m.unsure + m.none, seen = all - m.none; console.log(`airports with ${said}: ${all}; radar shows something at ${seen}: snow ${m.snow}, rain ${m.rain}, one or the other ${m.unsure}`); }
