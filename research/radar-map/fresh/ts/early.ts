// What if a scan is shown before its own classes are there, cleaned with the classes of the scan before? node early.mjs <raw dir with list.json>
import { parseLevel3 } from "@/lib/pro/nexrad/level3"; import { clean } from "./cleanb"; import { readFileSync } from "node:fs";
const dir = process.argv[2]!, all = JSON.parse(readFileSync(dir + "/list.json", "utf8")) as Record<string, { N0B: string; age: number; N0H?: string; EET?: string; old?: string; oldH?: string; dt?: number }>;
const load = (k?: string) => { try { return k ? parseLevel3(new Uint8Array(readFileSync(dir + "/" + k))) : null; } catch { return null; } };
const t = { radars: 0, raw: 0, right: 0, early: 0, shownWrong: 0, missing: 0, wrong20: 0, missing20: 0, right20: 0, noneWrong: 0 }; const per: [string, number, number, number][] = [];
for (const [s, f] of Object.entries(all)) {
  const b = load(f.N0B), h = load(f.N0H), o = load(f.oldH), e = load(f.EET); if (!b || !h || !o) continue;
  const k = clean(b, h, e), q = clean(b, o, e); t.radars++; let w = 0, m = 0, r = 0;
  for (let i = 0; i < k.length; i++) { const v = b.data[i]!; if (v < 76) continue; t.raw++; if (k[i]) { t.right++; r++; if (v >= 106) t.right20++; } if (q[i]) t.early++; if (q[i] && !k[i]) { t.shownWrong++; w++; if (v >= 106) t.wrong20++; } if (!q[i] && k[i]) { t.missing++; m++; if (v >= 106) t.missing20++; } if (!k[i]) t.noneWrong++; }
  per.push([s, r, w, m]);
}
console.log(JSON.stringify(t)); per.sort((a, b) => b[2] - a[2]); console.log("most shown by mistake", JSON.stringify(per.slice(0, 5)));
