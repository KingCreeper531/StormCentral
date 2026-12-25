/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-expressions -- a trial, not part of the app */
/**
 * Reads the scans of the cases of one part and writes what was found in them. No outcome is read but the place to look around.
 *   node read.mjs <choose|count> <folder> <n of> <of>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Sweep } from "../../../src/lib/pro/nexrad/sweep";
import { fromRadar, open, readVolume, volumes, type File, type Scan } from "./scans";

const [, , part, folder, i = "0", n = "1"] = process.argv as string[];
const cases = (JSON.parse(readFileSync("trial-3d/rotation/measure/cases.json", "utf8")) as any[]).filter((c) => c.part === part).filter((_, k) => k % +n! === +i!);
mkdirSync(folder!, { recursive: true });
const t0 = Date.now();
for (const c of cases) {
  const out = `${folder}/${c.case}.json`;
  if (existsSync(out)) continue;
  const lats = c.tornado ? [Math.min(...c.tornado.lat), Math.max(...c.tornado.lat)] : [c.seen.lat, c.seen.lat], lons = c.tornado ? [Math.min(...c.tornado.lon), Math.max(...c.tornado.lon)] : [c.seen.lon, c.seen.lon];
  const mid = { lat: (lats[0] + lats[1]) / 2, lon: (lons[0] + lons[1]) / 2 };
  const echoes: Sweep[] = [], scans: Scan[] = [], bad: string[] = [];
  let radar: any = null;
  try {
    const files = await volumes("K" + c.radar, c.a * 1000, c.b * 1000);
    // The next files are fetched while one is read.
    const ahead = new Map<File, Promise<Uint8Array | null>>();
    const load = (f?: File) => f && !ahead.has(f) && ahead.set(f, open(f).catch((e) => (bad.push(`${f.key}: ${String(e).slice(0, 100)}`), null)));
    for (let k = 0; k < files.length; k++) {
      load(files[k]), load(files[k + 1]), load(files[k + 2]);
      const f = files[k]!, bytes = await ahead.get(f)!;
      ahead.delete(f);
      if (!bytes) continue;
      try {
        const r = readVolume(bytes, (s) => ({ ...fromRadar(s, mid.lat, mid.lon), km: 60 }), echoes);
        scans.push(...r.scans);
        radar ??= r.radar;
      } catch (e) {
        bad.push(`${f.key}: ${String(e).slice(0, 100)}`);
      }
    }
    writeFileSync(out, JSON.stringify({ case: c.case, radar, files: files.length, bad, scans }, (_, v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v)));
    console.log(c.case, c.kind, c.day, c.radar, files.length, "volumes", scans.filter((s) => s.low).length, "low", bad.length, "bad", ((Date.now() - t0) / 1000).toFixed(0), "s");
  } catch (e) {
    console.log(c.case, "failed", String(e).slice(0, 200));
  }
}
