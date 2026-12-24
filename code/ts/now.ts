// Ours at an airport hour, through the server's and the app's own code. node now.mjs <now/n> <tables> <model> -> ours.f32: moments x (still, moved) x 120 x 120, and arrows
import { readFileSync, writeFileSync } from "node:fs";
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { NEXRAD_SITES } from "@/lib/radar/sites";
import { loadedScan, readAt, type LoadedScan } from "@/lib/radar/joined-view";
import { judge, type Model } from "../../mosaic-link/rain";
import { readTable } from "../../mosaic-link/tables";
import { evenOut } from "../../mosaic-link/smooth";
import { withoutFarms } from "../../mosaic-link/farms";
import { clean } from "../../mosaic-link/clean";
import { agreed, motion, type Motion } from "../../mosaic-link/motion";
import { cut, cutJudged, gatesWithin } from "../../mosaic-link/pack";
import { ownArea } from "../../mosaic-link/area";
const [, , dir, tab, modelFile] = process.argv as string[]; const I = JSON.parse(readFileSync(dir + "/in.json", "utf8")), model = JSON.parse(readFileSync(modelFile!, "utf8")) as Model;
const S = NEXRAD_SITES.filter(([i]) => i.startsWith("K") && i !== "KLIX").map(([id, , , lat, lon, h]) => ({ id: id.slice(1), lat, lon, heightM: h }));
const time = (k: string) => { const [y, mo, d, h, mi, s] = k.split("_").slice(-6).map(Number); return Date.UTC(y!, mo! - 1, d, h, mi, s); };
const done = new Map<string, { scan: LoadedScan; own: Motion | null }>(); const O = new Float32Array(I.moments.length * 2 * 120 * 120).fill(NaN), arrows: unknown[] = [];
I.moments.forEach((m: any, n: number) => {
  const got: { scan: LoadedScan; own: Motion | null }[] = [];
  for (const [id, f] of Object.entries(m.radars) as [string, Record<string, string>][]) {
    let r = done.get(f.N0B!);
    if (!r) {
      const s = S.find((q) => "K" + q.id === id)!; const load = (p: string): Level3Product | null => { try { return f[p] ? parseLevel3(new Uint8Array(readFileSync(`${dir}/${f[p]}`))) : null; } catch { return null; } };
      const scan = load("N0B")!, area = ownArea(s, S), at = { site: s.id, time: time(f.N0B!), area: 1 }, up = load("N1B"), t = readTable(readFileSync(`${tab}/${s.id}.bin`));
      const piece = cutJudged(at, scan, evenOut(withoutFarms(judge({ scan, classes: load("N0H"), alike: load("N0C"), tops: load("EET"), above: up, aboveClasses: load("N1H") }, [null, up, null, null, null], t, null, model))), area);
      const old = load("N0B-"); let own = null; if (old) { const e = gatesWithin(old, area); own = motion(cut({ ...at, time: time(f["N0B-"]!) }, old, clean(old, load("N0H-"), load("EET")), e, null, true), piece); }
      r = { own, scan: loadedScan({ site: { id: s.id, lat: s.lat, lon: s.lon, heightKm: s.heightM / 1000, maxAge: 720000 }, time: at.time, area: 1, key: f.N0B! }, piece) }; done.set(f.N0B!, r);
    }
    got.push(r);
  }
  const scans = got.map((g, i) => { const mo = agreed(g.own, got.filter((_, j) => j !== i).map((x) => x.own).filter((x): x is Motion => !!x)); return { ...g.scan, piece: { ...g.scan.piece, motion: mo } }; });
  arrows.push(scans.map((s) => ({ id: s.site.id, lat: s.site.lat, lon: s.site.lon, h: s.site.heightKm, age: (m.t - s.time) / 1000, motion: s.piece.motion })));
  for (const [w, move] of [[0, false], [1, true]] as const) for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) {
    let sum = 0, c = 0; for (const [u, v] of [[-0.25, -0.25], [0.25, 0.25], [-0.25, 0.25], [0.25, -0.25]] as const) { const la = I.lat + (y - 59.5 + v) / 111.2, lo = I.lon + (x - 59.5 + u) / 111.2 / Math.cos((la * Math.PI) / 180); const r = readAt(scans, m.t, { lat: la, lon: lo }, move); if (r) { sum += Math.max(0, r.dbz ?? 0); c++; } }
    if (c >= 2) O[((n * 2 + w) * 120 + y) * 120 + x] = sum / c;
  }
});
writeFileSync(dir + "/ours.f32", Buffer.from(O.buffer)); writeFileSync(dir + "/arrows.json", JSON.stringify(arrows)); console.log(dir, I.ev.airport, I.moments.length, "moments", done.size, "scans");
