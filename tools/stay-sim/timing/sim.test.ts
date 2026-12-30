import { crc32, deflateRawSync } from "node:zlib";
import { mkdtempSync, readFileSync, existsSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const LIVE = !existsSync(path.join(import.meta.dirname, "stay.ts"));
type Asked = { source: string; now: number; dir: string | null; kept?: true; again?: true };
interface Log { id: string; again: boolean; t0: number; t1: number; failed?: string; missing?: boolean; unread?: number; readAt?: number; ids?: string[] }
const log: Log[] = [];
let busy = 0, mostBusy = 0;
let makeAnswer: (gen: { dead: boolean }) => (q: Asked) => Promise<any>;
const PATIENCE = 90_000;
let kills = 0;
vi.mock("./helper", () => ({
  keptHelper: () => {
    let gen: { dead: boolean } | null = null;
    let answer: (q: Asked) => Promise<any>;
    return {
      ask(q: Asked) {
        if (!gen) { gen = { dead: false }; answer = makeAnswer(gen); }
        const mine = gen;
        busy++; mostBusy = Math.max(mostBusy, busy);
        const t0 = Date.now();
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => { mine.dead = true; if (gen === mine) gen = null; kills++; busy--; if (!q.kept) log.push({ id: q.source, again: !!q.again, t0, t1: Date.now(), failed: "took too long" }); reject(new Error("took too long")); }, PATIENCE);
          void answer(q).then((a) => {
            if (mine.dead) return;
            clearTimeout(timer); busy--;
            if (!q.kept) log.push({ id: q.source, again: !!q.again, t0, t1: Date.now(), ...("failed" in a ? { failed: a.failed } : { missing: !!a.missing, unread: a.read.unread, readAt: a.read.readAt, ids: a.warnings.map((w: any) => w.id) }) });
            resolve(a);
          });
        });
      },
      stop() { if (gen) gen.dead = true; gen = null; },
    };
  },
}));
import { SOURCES, sourceOf } from "../../world/sources";
import { answered } from "./answered";
import * as G from "./gather";
import { keptLists } from "./kept-lists";
const READER: any = LIVE ? null : await import(/* @vite-ignore */ "./" + "reader");

const fixtures = path.join(import.meta.dirname, "../../world/fixtures");
const JPFILE = readFileSync(path.join(fixtures, "jp-thunder-snow.xml"));
function zip(files: Buffer[]): Buffer {
  const parts: Buffer[] = [], table: Buffer[] = []; let at = 0;
  for (const f of files) {
    const body = deflateRawSync(f); const head = Buffer.alloc(31);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt16LE(1, 26);
    const row = Buffer.alloc(47); row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(8, 10); row.writeUInt32LE(crc32(f), 16); row.writeUInt32LE(body.length, 20); row.writeUInt32LE(f.length, 24); row.writeUInt16LE(1, 28); row.writeUInt32LE(at, 42);
    parts.push(head, body); table.push(row); at += head.length + body.length;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...table, end]);
}
const START = Date.parse("2026-12-29T00:00:00Z");
const H = 3_600_000, M = 60_000;
let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
interface W { n: string; at: number; ends: number; key?: string; }
const iso = (t: number) => new Date(t).toISOString().replace(/\.\d+Z/, "+00:00");
const cap = (id: string, w: W) => { const [a, b, c, d] = sourceOf(id)!.within; const [x, y] = [(a + c) / 2, (b + d) / 2]; return Buffer.from(`<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>${w.n}</identifier><sender>x</sender><sent>${iso(w.at)}</sent><status>Actual</status><msgType>Alert</msgType><scope>Public</scope><info><language>en</language><category>Met</category><event>Wind ${w.n}</event><urgency>Expected</urgency><severity>Severe</severity><certainty>Likely</certainty><onset>${iso(w.at)}</onset><expires>${iso(w.ends)}</expires><area><areaDesc>A</areaDesc><polygon>${y},${x} ${y + 0.5},${x} ${y + 0.5},${x + 0.5} ${y},${x}</polygon></area></info></alert>`); };
const stamp = (t: number) => new Date(t).toISOString().replace(/\D/g, "").slice(0, 14);

export type Cond = { kind: "ok" | "hang" | "503" | "page"; ms: number };
export interface Scene { hours: number; perHour: number; lasts: number; /** state of a request at a time */ cond(id: string, what: "list" | "file", n: string, t: number): Cond; startFiles?: number }
const OK: Cond = { kind: "ok", ms: 300 };

let world: Record<string, W[]> = {};
let STORMS: ((all: W[]) => void) | null = null;
let reqs: { id: string; t: number; what: string }[] = [];
function build(scene: Scene) {
  world = {};
  for (const s of SOURCES.filter((x) => x.compared)) {
    const all: W[] = [];
    if (s.id === "jp") {
      for (let i = 0; i < 100; i++) all.push({ n: "", key: `VPWW6${i % 2}_${100000 + Math.floor(i / 2)}`, at: START - (2 + 60 * rnd()) * H + 1000 * i, ends: Infinity });
      for (let t = START; t < START + scene.hours * H; t += (4 + 8 * rnd()) * M) all.push({ n: "", key: `VPWW6${Math.floor(rnd() * 2)}_${100000 + Math.floor(rnd() * 50)}`, at: t, ends: Infinity });
      all.sort((a, b) => a.at - b.at);
      for (const w of all) w.n = `${stamp(w.at)}_0_${w.key}`;
    } else {
      for (let i = 0; i < (scene.startFiles ?? 6); i++) all.push({ n: `${s.id}-s${i}`, at: START - i * 10 * M, ends: START + (1 + rnd() * scene.lasts) * H });
      let i = 0;
      for (let t = START + rnd() * H; t < START + scene.hours * H; t += (-Math.log(1 - rnd()) / scene.perHour) * H) all.push({ n: `${s.id}-${i++}`, at: t, ends: t + (1 + rnd() * scene.lasts) * H });
    }
    if (s.id === "is" && STORMS) STORMS(all);
    world[s.id] = all;
  }
}
const named = (id: string, t: number) => world[id]!.filter((w) => w.at <= t && (id === "jp" ? true : w.ends > t));
function service(scene: Scene, gen: { dead: boolean }): G.Ask {
  return (url, _most, _since) => new Promise((resolve, reject) => {
    if (gen.dead) return;
    const s = SOURCES.find((x) => x.compared && (x.feed.kind === "list" ? x.feed.urls.some((u) => new URL(u).origin === new URL(url).origin && (u === url || url.startsWith(new URL(u).origin + "/sim/" + x.id + "/"))) : x.feed.kind === "zip" ? x.feed.url === url : x.feed.kind === "jma" ? url === x.feed.url || url === x.feed.week || url.startsWith(x.feed.files) : false))!;
    const f = s.feed as any;
    const isList = f.kind === "list" ? f.urls.includes(url) : f.kind === "zip" ? true : url === f.url || url === f.week;
    const n = isList ? "" : f.kind === "jma" ? url.slice(f.files.length, -4) : url.split("/").at(-1)!;
    const c = scene.cond(s.id, isList ? "list" : "file", n, Date.now());
    reqs.push({ id: s.id, t: Date.now(), what: isList ? "list" : "file" });
    const done = (run: () => void, ms: number) => setTimeout(() => { if (!gen.dead) run(); }, ms);
    if (c.kind === "hang" || c.ms > 20_000) return void done(() => reject(new Error("too slow")), 20_000);
    if (c.kind === "503") return void done(() => reject((G as any).Refused ? new (G as any).Refused(503, "x") : new Error("503")), c.ms);
    if (c.kind === "page") return void done(() => resolve({ body: Buffer.from("<html><body>busy</body></html>"), tag: null }), c.ms);
    done(() => {
      const t = Date.now();
      if (f.kind === "zip") return resolve({ body: zip(named("de", t).map((w) => cap("de", w))), tag: null });
      if (f.kind === "jma") {
        if (!isList) return resolve({ body: JPFILE, tag: null });
        const all = named("jp", t).filter((w) => w.at > t - (url === f.url ? 10 : 168) * H);
        return resolve({ body: Buffer.from(`<feed xmlns="x">${all.map((w) => `<entry><id>${f.files}${w.n}.xml</id></entry>`).join("")}</feed>`), tag: null });
      }
      if (isList) return resolve({ body: Buffer.from(`<rss><channel>${named(s.id, t).reverse().map((w) => `<item><link>${new URL(url).origin}/sim/${s.id}/${w.n}</link><pubDate>${iso(w.at)}</pubDate></item>`).join("")}</channel></rss>`), tag: null });
      resolve({ body: cap(s.id, world[s.id]!.find((w) => w.n === n)!), tag: null });
    }, c.ms);
  });
}
function answerer(scene: Scene) {
  return (gen: { dead: boolean }) => {
    const how = service(scene, gen);
    const memories = new Map<string, any>();
    let lists: any;
    let real: any;
    return async (q: Asked): Promise<any> => {
      if (!LIVE) { real ??= READER.reader(how); return real(q); }
      if (q.dir) lists ??= keptLists(q.dir);
      if (q.kept) return lists?.of(q.source, q.now) ?? { source: q.source, failed: "none kept" };
      let memory = memories.get(q.source);
      if (!memory) memories.set(q.source, (memory = G.newMemory()));
      try { const got = answered(q.source, await G.gather(sourceOf(q.source)!, memory, q.now, how)); lists?.got(got, q.now); return got; } catch (e: any) { return { source: q.source, failed: e.message }; }
    };
  };
}
let HOOK: ((s: any) => void) | null = null;
let AWAY: ((t: number) => boolean) | null = null;
const p = (a: number[], q: number) => (a.length ? a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(q * a.length))]! : NaN);
export async function run(name: string, scene: Scene, bad: string[] = [], recovered = 0) {
  vi.resetModules();
  delete (globalThis as any).__stormcentralWorld;
  log.length = 0; reqs = []; busy = 0; mostBusy = 0; kills = 0; seed = 7;
  vi.setSystemTime(START);
  build(scene);
  makeAnswer = answerer(scene);
  vi.useRealTimers();
  const { want } = await import("./keep");
  vi.useFakeTimers({ now: START, toFake: ["setTimeout", "clearTimeout", "Date"] });
  const state = () => (globalThis as any).__stormcentralWorld;
  if (process.env.EVEN) { const order = SOURCES.filter((x) => x.compared); let i = 0; for (const x of order) state().due.set(x.id, { at: START + (x.id === "de" ? 10_000 : x.id === "jp" ? 100_000 : 25_000 * i++), failures: 0 }); }
  let planned: Record<string, number> = {};
  let looks = 0, swallowed = 0; const put: number[] = [];
  const lateLook: number[] = [];
  let seen = 0;
  const endAt = START + scene.hours * H;
  let nextWant = 0;
  while (Date.now() < endAt) {
    if (Date.now() >= nextWant && !(AWAY && AWAY(Date.now()))) { want(); nextWant = Date.now() + 60_000; }
    await vi.advanceTimersByTimeAsync(1_000);
    for (; seen < log.length; seen++) {
      const l = log[seen]!;
      if (planned[l.id]) { if (l.again) { looks++; lateLook.push((l.t0 - planned[l.id]!) / 1000); } else swallowed++; delete planned[l.id]; }
    }
    if (HOOK) HOOK(state());
    for (const [id, d] of state().due) if (d.again && !planned[id]) planned[id] = d.at;
    for (const [id, d] of state().due) if (!(d.at < Date.now() + 21 * M) || !(d.at > 0)) throw new Error(`endless ${id} ${d.at - Date.now()}`);
  }
  const ids = SOURCES.filter((x) => x.compared).map((x) => x.id);
  const rows = ids.map((id) => {
    const mine = log.filter((l) => l.id === id);
    const lists = mine.filter((l) => !l.failed && !l.again);
    const gaps = lists.slice(1).map((l, i) => (l.t1 - lists[i]!.t1) / 1000);
    const tries = mine.filter((l) => !l.again).map((l) => l.t0); const tgaps = tries.slice(1).map((t, i) => (t - tries[i]!) / 1000);
    // shown: from when it could be had
    const late: number[] = []; let never = 0; const afterRec: number[] = [];
    let vanish = 0;
    for (const w of world[id]!) {
      if (w.at < START || w.at > endAt - 30 * M) continue;
      const wid = id === "jp" ? `jp:${w.key}_${stamp(w.at)}#1` : `${id}:${w.n}`;
      const next = id === "jp" ? world.jp!.find((v) => v.key === w.key && v.at > w.at)?.at ?? Infinity : w.ends;
      const shown = mine.find((l) => l.ids?.includes(wid) && l.t1 >= w.at);
      // when could it be had: first moment of cond ok continuous
      let from = w.at;
      if (bad.includes(id) && recovered && w.at < recovered) { if (next <= recovered + 20 * M) continue; if (shown && shown.t1 < recovered) { late.push((shown.t1 - w.at) / 1000); continue; } from = recovered; afterRec.push(((shown?.t1 ?? Infinity) - from) / 1000); continue; }
      if (!shown) { if (next > w.at + 30 * M) never++; continue; }
      late.push((shown.t1 - from) / 1000);
    }
    for (const w of world[id]!) {
      const wid = id === "jp" ? `jp:${w.key}_${stamp(w.at)}#1` : `${id}:${w.n}`;
      const next = id === "jp" ? world.jp!.find((v) => v.key === w.key && v.at > w.at)?.at ?? Infinity : w.ends;
      let was = false;
      for (const l of mine) { if (!l.ids) continue; const is = l.ids.includes(wid); if (was && !is && l.t1 < next) vanish++; was = is; }
    }
    const perMin = new Map<number, number>(); for (const r of reqs) if (r.id === id) perMin.set(Math.floor(r.t / M), (perMin.get(Math.floor(r.t / M)) ?? 0) + 1);
    return { id, bad: bad.includes(id) ? "BAD" : "", rounds: lists.length, maxGap_s: Math.round(Math.max(...gaps, 0)), maxTryGap_s: Math.round(Math.max(...tgaps, 0)), new_p50_s: Math.round(p([...late], 0.5)), new_p95_s: Math.round(p([...late], 0.95)), new_max_s: Math.round(Math.max(...late, 0)), n: late.length, never, afterRecovery_max_s: afterRec.length ? Math.round(Math.max(...afterRec)) : "", nRec: afterRec.length, vanished: vanish, reqs: reqs.filter((r) => r.id === id).length, maxPerMin: Math.max(...perMin.values(), 0) };
  });
  const out = { version: LIVE ? "live" : "branch", name, mostBusy, kills, looks, swallowed, lookDelay_p50: Math.round(p([...lateLook], 0.5)), lookDelay_max: Math.round(Math.max(...lateLook, 0)), rows };
  writeFileSync(path.join(process.env.SIM_OUT!, `${out.version}-${name}.json`), JSON.stringify(out));
  console.log(`== ${out.version} ${name}: mostBusy ${mostBusy} kills ${kills} looks ${looks} swallowed ${swallowed} delay p50/max ${out.lookDelay_p50}/${out.lookDelay_max}\n` + ["id bad rounds maxGap maxTry | p50 p95 max n never | afterRec nRec vanished | reqs perMin", ...rows.map((r) => [r.id, r.bad || "-", r.rounds, r.maxGap_s, r.maxTryGap_s, "|", r.new_p50_s, r.new_p95_s, r.new_max_s, r.n, r.never, "|", r.afterRecovery_max_s || "-", r.nRec, r.vanished, "|", r.reqs, r.maxPerMin].join("\t"))].join("\n"));
  return out;
}
beforeEach(() => { vi.stubEnv("KEEP_DIR", mkdtempSync(path.join(tmpdir(), "sim-"))); vi.useFakeTimers({ now: START, toFake: ["setTimeout", "clearTimeout", "Date"] }); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

const KINDS: Record<string, Cond> = { "1s": { kind: "ok", ms: 1000 }, "19s": { kind: "ok", ms: 19_000 }, "21s": { kind: "ok", ms: 21_000 }, never: { kind: "hang", ms: 0 }, "503": { kind: "503", ms: 200 }, page: { kind: "page", ms: 300 } };
const BADS = ["is", "no", "mx"];

/** Many files that all failed once, and a service that then answers again, each file after ms. */
for (const w of (process.env.MANY ?? "").split(",").filter(Boolean)) it("many " + w, { timeout: 600_000 }, async () => {
  const [n, ms, outage = 2] = w.split(":").map(Number);
  const rec = START + outage! * M; // files fail for the first two minutes after a start
  const o = await run("many_" + w.replaceAll(":", "_"), { hours: 2, perHour: 0.0001, lasts: 100, startFiles: n!, cond: (id, what, _n, t) => (id !== "mx" ? OK : what === "list" ? { kind: "ok", ms: Math.min(ms!, 1000) } : t < rec ? { kind: "503", ms: 200 } : { kind: "ok", ms: ms! }) }, ["mx"], rec);
  const mine = log.filter((l) => l.id === "mx" && !l.failed);
  const at = (share: number) => mine.find((l) => l.ids!.length >= n! * share);
  ((x: string) => appendFileSync(path.join(process.env.SIM_OUT!, "lines.txt"), x + "\n"))(`MANY ${LIVE ? "live" : "branch"} n=${n} ms=${ms} outage=${outage}min: half after ${((at(0.5)?.t1 ?? NaN) - rec) / 1000} s, all after ${((at(1)?.t1 ?? NaN) - rec) / 1000} s, asks: ${mine.slice(0, 14).map((l) => `${Math.round((l.t0 - START) / 1000)}${l.again ? "L" : "R"}:${l.ids!.length}`).join(" ")}`);
  void o;
});
/** Each new file of `bad` doesn't come for its first minutes; the others' lists take different times, so that the rounds spread out. */
for (const w of (process.env.SPREAD ?? "").split(",").filter(Boolean)) it("spread " + w, { timeout: 600_000 }, async () => {
  const [forMin, kind, dead] = w.split(":");
  const lat: Record<string, number> = { de: 2500, no: 900, ec: 1300, cr: 400, bw: 2100, mx: 6000, cl: 3100, dz: 1700, nz: 700, fi: 5200, is: 1500, jp: 3900 };
  const issued = (n: string) => world.is!.find((v) => v.n === n)!;
  await run((process.env.EVEN ? "even_" : "spread_") + w.replaceAll(":", "_"), { hours: Number(process.env.HOURS ?? 24), perHour: 1.5, lasts: 6, cond: (id, what, n, t) => (what === "list" ? { kind: "ok", ms: lat[id]! } : id === "is" && ((dead && n === "is-s0") || t < issued(n).at + Number(forMin) * M) ? { kind: kind as any, ms: 200 } : OK) }, [], 0);
  const mine = log.filter((l) => l.id === "is" && !l.failed);
  const waits: number[] = [];
  for (const v of world.is!) { if (v.at < START || v.at > START + (Number(process.env.HOURS ?? 24) - 1) * H) continue; const first = mine.find((l) => l.ids!.includes("is:" + v.n)); const round = mine.find((l) => !l.again && l.t0 >= v.at + Number(forMin) * M); waits.push(((first?.t1 ?? Infinity) - (v.at + Number(forMin) * M)) / 1000); void round; }
  waits.sort((a, b) => a - b);
  ((x: string) => appendFileSync(path.join(process.env.SIM_OUT!, "lines.txt"), x + "\n"))(`SPREAD${process.env.EVEN ? " EVEN" : ""} ${LIVE ? "live" : "branch"} ${w}: n ${waits.length} after it can be had: p50 ${p(waits, 0.5)} p90 ${p(waits, 0.9)} max ${waits.at(-1)} mean ${Math.round(waits.reduce((a, b) => a + b, 0) / waits.length)}`);
});

/** Everything goes wrong now and then, at every service: what may never happen. */
for (const sd of (process.env.FUZZ ?? "").split(",").filter(Boolean)) it("fuzz " + sd, { timeout: 900_000 }, async () => {
  const mix = (x: string) => { let h = 2166136261 ^ Number(sd); for (const c of x) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; return (h >>> 0) / 4294967296; };
  const pick = (r: number): Cond => (r < 0.5 ? { kind: "ok", ms: 100 + 3000 * r } : r < 0.6 ? { kind: "ok", ms: 5_000 + 14_900 * (r - 0.5) * 10 } : r < 0.75 ? { kind: "hang", ms: 0 } : r < 0.9 ? { kind: "503", ms: 200 } : { kind: "page", ms: 300 });
  const bad: string[] = []; const say = (x: string) => { if (bad.length < 40) bad.push(`${((Date.now() - START) / H).toFixed(3)} h: ${x}`); };
  let lastWant = START; const away = process.env.AWAY === "1";
  AWAY = away ? (t) => { const h = Math.floor((t - START) / (45 * M)); const a = mix("away" + h) < 0.3; if (!a) lastWant = t; return a; } : null;
  const had: Record<string, Set<string>> = {}; const lastKnown: Record<string, any> = {}; let quiet = 0; let vanished = 0, falseWhole = 0, longest = 0, vanDetail: string[] = [];
  const asked: Record<string, number> = {}; let seenLog = 0; let lastKills = 0, killAt = 0;
  HOOK = (s) => {
    const now = Date.now();
    if (kills !== lastKills) { lastKills = kills; killAt = now; }
    if (now - s.wantedAt < 29 * M && !s.busy && !s.timer) { if (++quiet > 2) say("wanted, but neither busy nor a timer"); } else quiet = 0;
    for (; seenLog < log.length; seenLog++) asked[log[seenLog]!.id] = log[seenLog]!.t1;
    for (const x of SOURCES.filter((y) => y.compared)) {
      if (!away && now - START > 30 * M) { const g = now - (asked[x.id] ?? START); longest = Math.max(longest, g); if (g > 24 * M) say(`${x.id} not asked for ${Math.round(g / M)} min`); }
      const k = s.known.get(x.id); if (!k || k === lastKnown[x.id]) continue; lastKnown[x.id] = k;
      const ids = new Set<string>(k.warnings.map((w: any) => w.id));
      const inForce = (w: W) => (x.id === "jp" ? !world.jp!.some((v) => v.key === w.key && v.at > w.at && v.at <= now) : w.ends > now + 1000);
      const byId = new Map(world[x.id]!.map((w) => [x.id === "jp" ? `jp:${w.key}_${stamp(w.at)}#1` : `${x.id}:${w.n}`, w]));
      for (const id of had[x.id] ?? []) { const w = byId.get(id); if (w && !ids.has(id) && inForce(w)) { vanished++; if (vanDetail.length < 12) vanDetail.push(`${((now - START) / H).toFixed(2)}h ${id} (kill ${Math.round((now - killAt) / 1000)} s ago)`); } }
      had[x.id] = ids;
      if (!k.kept && k.read.unread === 0) for (const [id, w] of byId) if (w.at <= k.read.readAt - 21_000 - (x.id === "jp" ? 90_000 : 0) && inForce(w) && !ids.has(id) && (x.id !== "jp" || w.at > now - 160 * H)) { falseWhole++; if (falseWhole < 6) say(`${x.id} counts as whole without ${id}`); }
    }
  };
  const hours = Number(process.env.HOURS ?? 24);
  const o = await run("fuzz_" + sd, { hours, perHour: 1.5, lasts: 6, cond: (id, what, n, t) => { const w = Math.floor((t - START + mix(id) * H) / (25 * M)); const calm = mix(`calm ${id} ${w}`) < Number(process.env.CALM ?? 0.5); if (calm) return OK; return what === "list" ? pick(mix(`list ${id} ${w}`) * 1.0) : pick(mix(`file ${id} ${w} ${n}`)); } }, [], 0);
  HOOK = null; AWAY = null;
  const all = log.filter((l) => !l.failed).length;
  appendFileSync(path.join(process.env.SIM_OUT!, "fuzz.txt"), `FUZZ ${LIVE ? "live" : "branch"} seed ${sd}${away ? " away" : ""}: ${hours} h, asks ${log.length}, answered ${all}, looks ${o.looks}, kills ${o.kills}, at once ${o.mostBusy}, longest without a question ${Math.round(longest / 1000)} s, vanished ${vanished}, false whole ${falseWhole}, median new ${Math.round(p(o.rows.map((r) => r.new_p50_s), 0.5))} s, worst p95 ${Math.max(...o.rows.map((r) => r.new_p95_s))} s, never ${o.rows.reduce((a, r) => a + r.never, 0)}\n${[...bad, ...vanDetail].map((b) => "   " + b + "\n").join("")}`);
});

/** h files that never come, and g good ones that failed in the first minutes only. */
for (const w of (process.env.MIXED ?? "").split(",").filter(Boolean)) it("mixed " + w, { timeout: 600_000 }, async () => {
  const [h, g] = w.split(":").map(Number); const rec = START + 2 * M; const n = h! + g!;
  const nr = (x: string) => Number(x.split("-s")[1] ?? 0);
  await run("mixed_" + w.replaceAll(":", "_"), { hours: 2, perHour: 0.0001, lasts: 100, startFiles: n, cond: (id, what, f, t) => (id !== "is" || what === "list" ? OK : nr(f) < h! || t < rec ? { kind: "hang", ms: 0 } : OK) }, ["is"], rec);
  const mine = log.filter((l) => l.id === "is" && !l.failed);
  const at = (k: number) => mine.find((l) => l.ids!.length >= k);
  appendFileSync(path.join(process.env.SIM_OUT!, "mixed.txt"), `MIXED ${LIVE ? "live" : "branch"} never ${h} good ${g}: first good after ${Math.round(((at(1)?.t1 ?? NaN) - rec) / 1000)} s, all good after ${Math.round(((at(g!)?.t1 ?? NaN) - rec) / 1000)} s, asks ${mine.slice(0, 12).map((l) => `${Math.round((l.t0 - START) / 1000)}${l.again ? "L" : "R"}:${l.ids!.length}`).join(" ")}\n`);
});

/** Storms: every three hours `n` new files at once, one of them ready every `step` s, a page (or a refusal) in the place of the others until then. */
for (const w of (process.env.STORM ?? "").split(",").filter(Boolean)) it("storm " + w, { timeout: 900_000 }, async () => {
  const [n, step, kind = "page"] = w.split(":"); const hours = Number(process.env.HOURS ?? 24);
  const ready = (v: W) => v.at + (Number(v.n.split("~")[1]) + 1) * Number(step) * 1000;
  STORMS = (all) => { for (let h = 1; h < hours - 1; h += 3) for (let i = 0; i < Number(n); i++) all.push({ n: `is-h${h}~${i}`, at: START + h * H + ((h * 37) % 290) * 1000, ends: START + (h + 8) * H }); };
  await run("storm_" + w.replaceAll(":", "_"), { hours, perHour: 0.5, lasts: 6, cond: (id, what, f, t) => { const v = f.includes("~") ? world.is!.find((x) => x.n === f) : null; return id !== "is" || what === "list" || !v || t >= ready(v) ? OK : { kind: kind as any, ms: 300 }; } }, [], 0);
  STORMS = null;
  const mine = log.filter((l) => l.id === "is" && !l.failed);
  const late = world.is!.filter((v) => v.n.includes("~")).map((v) => ((mine.find((l) => l.ids!.includes("is:" + v.n))?.t1 ?? Infinity) - ready(v)) / 1000).sort((a, b) => a - b);
  const per = new Map<number, number>(); for (const r of reqs) if (r.id === "is") per.set(Math.floor(r.t / M), (per.get(Math.floor(r.t / M)) ?? 0) + 1);
  appendFileSync(path.join(process.env.SIM_OUT!, "storm.txt"), `STORM ${LIVE ? "live" : "branch"} ${w}: ${late.length} files, late p50 ${Math.round(p(late, 0.5))} p95 ${Math.round(p(late, 0.95))} max ${Math.round(late.at(-1)!)} s, over 5 min ${late.filter((x) => x > 300).length}, over 15 min ${late.filter((x) => x > 900).length}, requests ${reqs.filter((r) => r.id === "is").length}, most a minute ${Math.max(...per.values())}\n`);
});

/** Japan so slow from the start that its first question takes more than 90 s, and Iceland's new files hang for a while after 40 s. */
for (const w of (process.env.JPSLOW ?? "").split(",").filter(Boolean)) it("jpslow " + w, { timeout: 600_000 }, async () => {
  const ms = Number(w); let van = 0; const det: string[] = []; const had: Record<string, Set<string>> = {}; const last: Record<string, any> = {};
  HOOK = (s) => { for (const x of ["is", "no", "mx", "fi"]) { const k = s.known.get(x); if (!k || k === last[x]) continue; last[x] = k; const ids = new Set<string>(k.warnings.map((v: any) => v.id)); for (const id of had[x] ?? []) { const v = world[x]!.find((q) => `${x}:${q.n}` === id); if (v && !ids.has(id) && v.ends > Date.now() + 1000) { van++; if (det.length < 10) det.push(`${((Date.now() - START) / M).toFixed(1)} min ${id}, sent ${((Date.now() - v.at) / M).toFixed(1)} min before`); } } had[x] = ids; } };
  const mix = (x: string) => { let h = 7; for (const c of x) h = (h * 31 + c.charCodeAt(0)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const o = await run("jpslow_" + w, { hours: 6, perHour: 6, lasts: 6, cond: (id, what, n, t) => (id === "jp" ? { kind: "ok", ms } : id === "is" && what === "file" && mix(`${n} ${Math.floor(t / (4 * M))}`) < 0.5 ? { kind: "503", ms: 200 } : OK) }, [], 0);
  HOOK = null;
  appendFileSync(path.join(process.env.SIM_OUT!, "jpslow.txt"), `JPSLOW ${LIVE ? "live" : "branch"} ${ms} ms: kills ${o.kills}, jp rounds answered ${o.rows.find((r) => r.id === "jp")!.rounds}, vanished ${van}, IS new p50/p95/max ${["new_p50_s", "new_p95_s", "new_max_s"].map((k) => (o.rows.find((r) => r.id === "is") as any)[k]).join("/")}\n${det.map((d) => "   " + d + "\n").join("")}`);
});
/** A list that answers 503 so many times of ten, each time anew: how much later new warnings are there. */
for (const w of (process.env.LIST503 ?? "").split(",").filter(Boolean)) it("list503 " + w, { timeout: 900_000 }, async () => {
  const mix = (x: string) => { let h = 7; for (const c of x) h = (h * 31 + c.charCodeAt(0)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const o = await run("list503_" + w, { hours: Number(process.env.HOURS ?? 24), perHour: 6, lasts: 6, cond: (id, what, _n, t) => (what === "list" && ["is", "no", "mx", "fi"].includes(id) && mix(id + Math.floor(t / 1000)) < Number(w) / 10 ? { kind: "503", ms: 200 } : OK) });
  appendFileSync(path.join(process.env.SIM_OUT!, "list503.txt"), `LIST503 ${LIVE ? "live" : "branch"} ${w} of 10: ${["is", "no", "mx", "fi"].map((id) => { const r = o.rows.find((x) => x.id === id)! as any; return `${id} p50 ${r.new_p50_s} p95 ${r.new_p95_s} max ${r.new_max_s}`; }).join(" | ")}\n`);
});
const which = (process.env.SIM ?? "").split(",").filter(Boolean);
const HOURS = Number(process.env.HOURS ?? 10);
for (const w of which) {
  // "2:never:half" = two services; files half of them; ":all" list too; ":files" all files
  const [nStr, kind, scope = "half"] = w.split(":");
  const bad = BADS.slice(0, Number(nStr));
  it(w, { timeout: 600_000 }, async () => {
    const [from, to] = [START + 2 * H, START + 5 * H];
    const hash = (n: string) => [...n].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    await run(w.replaceAll(":", "_"), { hours: HOURS, perHour: Number(process.env.PERHOUR ?? 2), lasts: 6, cond: (id, what, n, t) => (!bad.includes(id) || t < from || t >= to ? OK : what === "list" && scope !== "all" ? OK : what === "file" && scope === "half" && hash(n) % 2 ? OK : KINDS[kind!]!) }, bad, to);
  });
}
