/**
 * Trial: cuts a small square out of NOAA's two maps of what falls (how much, and whether it's rain or snow) for the page.
 *   node cut-radar.mjs OUT.json LAT LON [2026-12-14T16:52Z]
 * Rate in tenths of a millimeter an hour; 255 where no radar looks. Kind: 0 nothing, 1 rain, 2 snow, 3 hail, 4 rain or snow.
 */
import { gunzipSync, inflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { MRMS_BUCKET } from "../../mosaic/noaa";
import { kindOf, NO_RADAR, type RadarCut } from "./radar-cut";

const HALF = 32;
const [, , out, la, lo, when] = process.argv;
const at = when ? Date.parse(when) : Date.now();
const pad = (n: number) => String(n).padStart(2, "0");

async function load(name: string) {
  const keys: string[] = [];
  for (const t of [at - 3_600_000, at]) {
    const d = new Date(t);
    const day = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
    const text = await (await fetch(`${MRMS_BUCKET}/?list-type=2&prefix=CONUS/${name}/${day}/MRMS_${name}_${day}-${pad(d.getUTCHours())}`)).text();
    keys.push(...[...text.matchAll(/<Key>([^<]+)/g)].map((m) => m[1]!));
  }
  const timeOf = (k: string) => Date.parse(k.replace(/.*_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d).*/, "$1-$2-$3T$4:$5:$6Z"));
  const key = keys.filter((k) => timeOf(k) <= at).sort().at(-1);
  if (!key) throw new Error(`No ${name} then`);
  const b = gunzipSync(Buffer.from(await (await fetch(`${MRMS_BUCKET}/${key}`)).arrayBuffer()));
  const part: Record<number, number> = {};
  for (let p = 16; p < b.length - 5; p += b.readUInt32BE(p)) {
    part[b[p + 4]!] = p;
    if (b[p + 4] === 7) break;
  }
  const [grid, rep, data] = [part[3]!, part[5]!, part[7]!];
  const [w, h] = [b.readUInt32BE(grid + 30), b.readUInt32BE(grid + 34)];
  const signed = (v: number) => (v & 0x8000 ? -(v & 0x7fff) : v);
  const [low, bin, dec] = [b.readFloatBE(rep + 11), 2 ** signed(b.readUInt16BE(rep + 15)), 10 ** -signed(b.readUInt16BE(rep + 17))];
  const png = b.subarray(data + 5);
  const deep = png[24]! / 8;
  const packed: Buffer[] = [];
  for (let p = 8; p + 8 <= png.length; p += 12 + png.readUInt32BE(p)) if (png.toString("latin1", p + 4, p + 8) === "IDAT") packed.push(png.subarray(p + 8, p + 8 + png.readUInt32BE(p)));
  const raw = inflateSync(Buffer.concat(packed));
  const row = w * deep;
  for (let y = 0; y < h; y++) {
    const o = y * (row + 1);
    const f = raw[o]!;
    for (let i = 0; i < row; i++) {
      const a = i >= deep ? raw[o + 1 + i - deep]! : 0;
      const u = y ? raw[o - row + i]! : 0;
      const c = y && i >= deep ? raw[o - row + i - deep]! : 0;
      const q = a + u - c;
      const [pa, pu, pc] = [Math.abs(q - a), Math.abs(q - u), Math.abs(q - c)];
      raw[o + 1 + i]! += f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pu && pa <= pc ? a : pu <= pc ? u : c) : 0;
    }
  }
  const read = (x: number, y: number) => {
    const o = y * (row + 1) + 1 + x * deep;
    return (low + (deep === 2 ? raw.readUInt16BE(o) : raw[o]!) * bin) * dec;
  };
  return { read, time: timeOf(key) };
}

const [rate, flag] = await Promise.all([load("PrecipRate_00.00"), load("PrecipFlag_00.00")]);
const x0 = Math.round((Number(lo) + 129.995) / 0.01) - HALF;
const y0 = Math.round((54.995 - Number(la)) / 0.01) - HALF;
const n = HALF * 2;
const cut: RadarCut = { time: Math.min(rate.time, flag.time), west: -130 + x0 * 0.01, north: 55 - y0 * 0.01, cell: 0.01, size: n, rate: [], kind: [] };
const flags: Record<string, number> = {};
for (let y = 0; y < n; y++)
  for (let x = 0; x < n; x++) {
    const [r, f] = [rate.read(x0 + x, y0 + y), Math.round(flag.read(x0 + x, y0 + y))];
    flags[f] = (flags[f] ?? 0) + 1;
    cut.rate.push(r < 0 || f < 0 ? NO_RADAR : Math.min(254, Math.round(r * 10)));
    cut.kind.push(kindOf(f));
  }
writeFileSync(out!, JSON.stringify(cut));
console.log(new Date(cut.time).toISOString(), "flags", JSON.stringify(flags), "wet cells", cut.rate.filter((r) => r > 0 && r < 255).length, "most", Math.max(...cut.rate.filter((r) => r < 255)) / 10, "mm/h; middle", cut.rate[HALF * n + HALF]! / 10, cut.kind[HALF * n + HALF]);
