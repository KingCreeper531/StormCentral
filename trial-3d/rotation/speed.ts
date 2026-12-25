/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-expressions -- a trial, not part of the app */
/**
 * How long the work for one lowest scan takes on a device: unpack, read, unfold, find, follow, debris. In a browser.
 * Built by speed.sh, which also puts the scan's own pieces of the file beside it.
 */
import { isPacked, parseLevel2Scans, recordSize, unpackRecord, VOLUME_HEADER } from "../../src/lib/pro/nexrad/level2";
import { unfoldSweep } from "../../src/lib/pro/nexrad/dealias";
import { debrisArea } from "../../src/lib/pro/rotation/debris";
import { findRotations } from "../../src/lib/pro/rotation/find";
import { motionFromEcho } from "../../src/lib/pro/wind/motion";
import { placeFrom } from "./measure/place";

const raw = new Uint8Array(await (await fetch("/speed.bin")).arrayBuffer());
function once() {
  const t = [performance.now()], dv = new DataView(raw.buffer), parts: Uint8Array[] = [raw.slice(0, VOLUME_HEADER)];
  if (isPacked(raw)) for (let p = VOLUME_HEADER; p + 4 <= raw.length; ) { const n = recordSize(dv, p); p += 4; const r = unpackRecord(raw.subarray(p, p + n)); if (r) parts.push(r); p += n; }
  const file = new Uint8Array(parts.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of parts) file.set(x, o), (o += x.length);
  t.push(performance.now());
  const ref = parseLevel2Scans(file, "REF")[0]!, vel = parseLevel2Scans(file, "VEL")[0]!, rho = parseLevel2Scans(file, "RHO")[0]!;
  t.push(performance.now());
  const flat = unfoldSweep(vel); t.push(performance.now());
  const found = findRotations(flat, ref, 7.5); t.push(performance.now());
  const strong = found.filter((r) => r.speed >= 10);
  const before = { ...ref, time: ref.time - 480_000 };
  for (const r of strong) { motionFromEcho(ref, before, placeFrom(ref, r.x, r.y)); debrisArea(rho, ref, r, { correlation: 0.8, echo: 40 }); }
  t.push(performance.now());
  return { ms: t.slice(1).map((x, i) => Math.round(x - t[i]!)), rotations: strong.length };
}
once();
const runs = [once(), once(), once()].sort((a, b) => a.ms.reduce((x, y) => x + y) - b.ms.reduce((x, y) => x + y));
(window as any).speed = { kb: Math.round(raw.length / 1000), "unpack, read, unfold, find, motion and debris (ms)": runs[1]!.ms, rotations: runs[1]!.rotations };
document.title = "done";
