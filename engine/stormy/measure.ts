/**
 * Times every Stormy program on real scans: plain JavaScript, WebAssembly, machine code on one core and on all, and checks
 * that WebAssembly and machine code leave the same bytes behind each single call. Started by measure.mjs, once per engine.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { useEngine as runOn, type Program } from "@/lib/stormy/runtime";
import { bzip2 } from "@/lib/stormy/kernels/bzip2";
import { dealias } from "@/lib/stormy/kernels/dealias";
import { debris } from "@/lib/stormy/kernels/debris";
import { frames } from "@/lib/stormy/kernels/frames";
import { levels } from "@/lib/stormy/kernels/levels";
import { nowcast } from "@/lib/stormy/kernels/nowcast";
import { points } from "@/lib/stormy/kernels/points";
import { rotation } from "@/lib/stormy/kernels/rotation";
import { surfaces } from "@/lib/stormy/kernels/surfaces";
import { trail } from "@/lib/stormy/kernels/trail";
import { wind } from "@/lib/stormy/kernels/wind";
import { machineCode, onCall, sameMath, takeOver, teachKernels, type Called } from "./native";
import { bytesOf, jobs } from "./work";

const [engine, out, seconds, ...files] = process.argv.slice(2) as [string, string, string, ...string[]];
const programs = { bzip2, dealias, debris, frames, levels, nowcast, points, rotation, surfaces, trail, wind } as unknown as Record<string, Program<Record<string, unknown>>>;

/** The time inside a program's calls, the copying of their arrays included. */
let inside = 0;
/** Counts the jobs given to programs: each is independent of the others, unless `one` says that they build on each other. */
let given = 0;
for (const p of Object.values(programs)) {
  const run = p.run.bind(p);
  p.run = (job, engine) => {
    given++;
    return run((stormy) => {
      const timed: Record<string, unknown> = {};
      for (const [name, f] of Object.entries(stormy))
        timed[name] = (...a: unknown[]) => {
          const t = performance.now();
          const x = (f as (...a: unknown[]) => unknown)(...a);
          inside += performance.now() - t;
          return x;
        };
      return job(timed as typeof stormy);
    }, engine);
  };
}

/** Programs whose single calls are independent too: the blocks of the map, each matched by itself. */
const SINGLE = new Set(["nowcast"]);
/** Of those there are hundreds, with megabytes each: every tenth is compared and run again. */
const EVERY = 10;
/** Programs whose jobs build on each other: a picture starts where the one before ended. */
const ROW = new Set(["frames"]);

sameMath();
if (engine === "native") {
  teachKernels();
  takeOver();
}
const sum = (parts: Iterable<Uint8Array>) => {
  const h = createHash("sha256");
  for (const b of parts) h.update(b);
  return h.digest("hex").slice(0, 16);
};
const rows = [];
let k = 0;
const only = process.env.ONLY?.split(",");
const list = jobs(files.map((f) => new Uint8Array(readFileSync(f))), { lat: 35.4, lon: -97.6 }, (k) => !only || only.includes(k));
if (engine === "js") runOn("js");
for (const job of list) {
  const file = path.join(out, `${k++}.calls`);
  let calls: { count: number; different: string[] } | undefined;
  if (engine === "native") {
    const seen: (Called & { chain: number })[] = [];
    given = 0;
    let all = 0;
    onCall((sum) => {
      if (SINGLE.has(job.kernel) && all++ % EVERY) return;
      const c = sum();
      seen.push({ ...c, chain: ROW.has(job.kernel) ? 0 : SINGLE.has(job.kernel) ? seen.length : given });
    });
    job.run();
    onCall(null);
    calls = { count: seen.length, different: seen.filter((c) => c.different).map((c) => `${c.program}.${c.fn}: ${c.different}`) };
    writeFileSync(file, Buffer.concat([Buffer.from("STCALLS1"), ...seen.filter((c) => c.program === job.kernel).flatMap((c) => c.bytes(c.chain))]));
  }
  const times: number[] = [];
  let answer = "";
  for (const from = performance.now(); times.length < 2 || (performance.now() - from < Number(seconds) * 1000 && times.length < 40); ) {
    inside = 0;
    const got = job.run();
    times.push(inside);
    answer ||= sum(bytesOf(got));
  }
  rows.push({ kernel: job.kernel, what: job.what, ms: Math.min(...times), middle: times.sort((a, b) => a - b)[times.length >> 1], times: times.length, answer, calls, ...(engine === "native" && { file, code: machineCode(job.kernel) }) });
}
writeFileSync(path.join(out, `${engine}.json`), JSON.stringify(rows));
