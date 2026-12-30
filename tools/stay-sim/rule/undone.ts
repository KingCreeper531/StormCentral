/* Ids that come a second time, cancellations that are taken back, outages before empty lists. */
import { reader } from "@branch/server/world/reader";
import { sourceOf } from "@branch/world/sources";
import { tellsOf } from "@branch/world/tells";
const MIN = 60_000, HOUR = 60 * MIN;
const rng = (a: number) => () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let now = 0; Date.now = () => now;
interface T { at: number; run: () => void; o: object } let timers: T[] = []; let owner: object = {};
globalThis.setTimeout = ((run: () => void, ms: number) => { const t = { at: now + ms, run, o: owner }; timers.push(t); return t; }) as never; globalThis.clearTimeout = ((t: T) => { timers = timers.filter((x) => x !== t); }) as never;
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
const iso = (t: number) => new Date(t).toISOString().replace(".000Z", "-00:00");
interface M { id: string; url: string; type: "Alert" | "Cancel"; sent: number; ends: number; about: string | null; region: number; gone: number; undone: number }
const sum: Record<string, number> = {}; const ex: Record<string, string> = {}; const add = (k: string, e = "") => { sum[k] = (sum[k] ?? 0) + 1; ex[k] ??= e; };
const [kind, from, count] = [process.argv[2]!, Number(process.argv[3]), Number(process.argv[4])];
const src = sourceOf(kind)!; const LIST = (src.feed as { urls: string[] }).urls[0]!; const base = new URL(LIST).origin; const [W, B] = src.within;
const xml = (m: M) => `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>${m.id}</identifier><sender>x</sender><sent>${iso(m.sent)}</sent><status>Actual</status><msgType>${m.type}</msgType><scope>Public</scope>${m.about ? `<references>x,${m.about},${iso(m.sent)}</references>` : ""}<info><language>en-US</language><category>Met</category><event>Wind</event><urgency>Future</urgency><severity>Severe</severity><certainty>Likely</certainty><expires>${iso(m.ends)}</expires><area><areaDesc>R${m.region}</areaDesc><polygon>${[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]].map(([a, b]) => `${B! + 3 + a!},${W! + 3 + m.region + b!}`).join(" ")}</polygon></area></info></alert>`;
for (let seed = from; seed < from + count; seed++) {
  const r = rng(seed * 7919 + 3); const T0 = Date.parse("2026-12-20T00:00:00Z"), END = T0 + 14 * HOUR; const ms: M[] = []; let n = 0;
  for (let g = 0; g < 5; g++) for (let t = T0 - 3 * HOUR + r() * 5 * HOUR; t < END; t += (1 + 5 * r()) * HOUR) {
    const S1 = (x: number) => Math.floor(x / 1000) * 1000; const id = `${seed}-${++n}`; const a: M = { id, url: `${base}/${id}.xml`, type: "Alert", sent: S1(t), ends: S1(t + (3 + 12 * r()) * HOUR), about: null, region: g, gone: Infinity, undone: Infinity }; ms.push(a);
    if (r() < 0.6) { const c: M = { id: `${id}-c`, url: `${base}/${id}-c.xml`, type: "Cancel", sent: S1(t + (5 + 90 * r()) * MIN), ends: 0, about: id, region: g, gone: Infinity, undone: Infinity }; c.ends = c.sent + HOUR * (r() < 0.5 ? 1 : 8); a.gone = c.sent; ms.push(c);
      const k = r(); if (k < 0.35) { const s2 = S1(c.sent + (1 + 60 * r()) * MIN); if (s2 < a.ends) ms.push({ ...a, url: `${base}/${id}-2.xml`, sent: s2, gone: Infinity }); }
      else if (k < 0.6) { c.undone = c.sent + (5 + 50 * r()) * MIN; } } }
  if (process.env.ID) for (const m of ms) if (m.id.startsWith(process.env.ID)) console.log(m.id, m.type, "sent", (m.sent - T0) / MIN, "ends", (m.ends - T0) / MIN, "undone", (m.undone - T0) / MIN);
  const badNight = r() < 0.7; const outs = badNight ? Array.from({ length: 4 }, () => { const a = T0 + r() * 14 * HOUR; return { a, b: a + (0.1 + 4 * r() * r()) * HOUR, p: r() < 0.4 ? 1 : 0.6, empty: r() < 0.4 ? r() * 2 * HOUR : 0 }; }) : [];
  const cancelStands = (c: M, t: number) => c.sent <= t && t < c.undone;
  const holds = (m: M, t: number) => m.type === "Alert" && m.sent <= t && t < m.ends && !ms.some((c) => c.type === "Cancel" && c.about === m.id && c.sent >= m.sent && cancelStands(c, t));
  const emptyAt = (t: number) => outs.some((o) => o.empty && t >= o.b && t < o.b + o.empty);
  const names = (t: number) => (emptyAt(t) ? [] : ms.filter((m) => m.sent <= t && (m.type === "Cancel" ? t < m.undone && (src.lists === "sent" || t < m.ends) : src.lists === "sent" ? true : holds(m, t) || (r2 % 3 === 0 && t < m.gone + 3 * MIN && t < m.ends))));
  const r2 = seed; const fr = rng(seed + 99);
  const how = async (url: string) => { const o = outs.find((x) => now >= x.a && now < x.b); if (o && (o.p === 1 || fr() < o.p)) throw new Error("timeout"); if (url === LIST) { lastNames = names(now); return { body: Buffer.from(`<rss><channel>${lastNames.map((m) => `<item><link>${m.url}</link><pubDate>${new Date(m.sent).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`), tag: null }; } const m = ms.find((x) => x.url === url)!; readBy.add(m); return { body: Buffer.from(xml(m)), tag: null }; };
  let lastNames: M[] = []; let readBy = new Set<M>(); const everRead = new Set<M>(); (globalThis as never as { __disk: unknown }).__disk = new Map();
  let ask = reader(how as never, MIN); const had = new Map<M, number>(); let lastGood = 0;
  for (now = T0; now < END; now += 5 * MIN) {
    if (r() < 0.02) { timers = []; await settle(); ask = reader(how as never, MIN); readBy = new Set(); add("~restarts"); }
    for (const t of timers.filter((x) => x.at <= now)) { timers = timers.filter((x) => x !== t); t.run(); } await settle();
    const got = await ask({ source: kind, now, dir: "/d" }); await settle(); if ("failed" in got) { add("~failed"); continue; }
    for (const m of readBy) everRead.add(m);
    const tells = tellsOf(got.read, src, now).is; const empty = emptyAt(now); if (!empty) lastGood = now; add("~rounds"); const e = `seed ${seed} t+${(now - T0) / MIN}`;
    if (process.env.ID) { const [a, b] = process.env.AT!.split("-").map(Number); const x = (now - T0) / MIN; if (x >= a! && x <= b!) { const nm = (m: M) => `${m.id}@${(m.sent - T0) / MIN | 0}`; console.log(x, tells, "names", lastNames.filter((m) => m.id.startsWith(process.env.ID!)).map(nm).join(","), "of", lastNames.length, "unread", got.read.unread, "read", [...readBy].filter((m) => m.id.startsWith(process.env.ID!)).map(nm).join(","), "shown", got.warnings.filter((w) => w.id.includes(process.env.ID!)).map((w) => w.id + "@" + ((Date.parse(w.sent) - T0) / MIN | 0) + (w.maybeWithdrawn ? "?" : "")).join(",")); } }
    const shown = got.warnings.map((w) => ({ m: ms.find((m) => m.type === "Alert" && `${kind}:${m.id}` === w.id && m.sent === Date.parse(w.sent))!, d: !!w.maybeWithdrawn }));
    for (const m of ms) if (holds(m, now) && ms.filter((x) => x.id === m.id && x.type === "Alert" && x.sent <= now).at(-1) === m) {
      const s = shown.find((x) => x.m === m); add("~in effect"); if (s) { had.set(m, now); if (s.d) add(empty ? "in effect, in doubt: empty list" : "in effect, in doubt: other", e); continue; }
      if (empty) { if (had.has(m)) add("EMPTY: had it, gone", `${e} first empty after ${(now - outs.find((o) => o.empty && now >= o.b && now < o.b + o.empty)!.b) / MIN} min`); continue; }
      if (readBy.has(m)) add("LOST: in effect, its file read, not shown", `${e} ${m.id} ${tells}`); else if (had.has(m)) add("LOST: in effect, had it, not shown", `${e} ${m.id} ${tells}`); else add("in effect, never came");
      if (tells === "whole") add("FALSE WHOLE", `${e} ${m.id}`);
    }
    for (const { m, d } of shown) if (!holds(m, now)) { const c = ms.find((x) => x.type === "Cancel" && x.about === m.id && x.sent >= m.sent && cancelStands(x, now)); if (now >= m.ends) add("over, shown", e); else if (c && readBy.has(c)) add("CANCELLED by one read now, shown", `${e} ${m.id}`); else if (c && everRead.has(c)) add(`cancelled by one read before, shown${d ? " in doubt" : " AS SURE"}`, `${e} ${m.id} cancel ends t+${(c.ends - T0) / MIN}`); else add(`cancelled, never read${d ? ", in doubt" : ""}`); }
  }
}
console.log(kind, sum); for (const k of Object.keys(sum).filter((k) => !k.startsWith("~"))) console.log("  ", k, "|", ex[k]);
