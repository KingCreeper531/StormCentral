export interface Msg { id: string; file: string; type: string; sent: number; sentText?: string; ends: number; about?: string[]; region?: number; status?: string; clear?: boolean; from: number; until: number; ready?: number; undone?: number }
export interface Cond { kind: "ok" | "empty" | "hang" | "status" | "page"; status?: number; after?: string; ms?: number }
export interface World { msgs: Record<string, Msg[]>; names(id: string, t: number): Msg[]; answer(id: string, what: "list" | "file", name: string, t: number): Cond; events?: { at: number; what: string; ms?: number }[]; end: number; watch: string[]; away?(t: number): boolean; broken?(id: string, m: Msg, t: number): boolean; jp?: { key: string; at: number }[]; truth(id: string, t: number): Msg[] }
export const MIN = 60_000, H = 60 * MIN;
export const rng = (a: number) => () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const mix = (x: string) => { let h = 2166136261; for (const c of x) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x9e3779b1) >>> 0; h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const sec = (t: number) => Math.floor(t / 1000) * 1000;
export const OK: Cond = { kind: "ok" };
const IN = new Set(["is", "no", "fi", "de"]);
/** In effect, by whoever knows all: worked out without a line of the app's. */
export const truthOf = (msgs: Record<string, Msg[]>) => (id: string, t: number): Msg[] => {
  const all = (msgs[id] ?? []).filter((m) => m.from <= t);
  const speaks = all.filter((m) => (m.status ?? "Actual") === "Actual" && (m.type === "Cancel" || m.type === "Update") && !((m.undone ?? Infinity) <= t));
  return all.filter((m) => (m.status ?? "Actual") === "Actual" && (m.type === "Alert" || m.type === "Update") && !m.clear && m.ends > t && !(IN.has(id) && m.until <= t) && !((m.undone ?? Infinity) <= t) && !speaks.some((x) => x !== m && x.sent >= m.sent && x.about?.includes(m.id)) && !all.some((x) => x !== m && x.id === m.id && x.sent > m.sent));
};
export const namesOf = (msgs: Record<string, Msg[]>) => (id: string, t: number): Msg[] => { const all = (msgs[id] ?? []).filter((m) => m.from <= t && !((m.undone ?? Infinity) <= t)); return (IN.has(id) ? all.filter((m) => m.until > t && (m.type === "Cancel" || m.ends > t)) : all.filter((m) => t - m.sent < 60 * H && m.until > t)).sort((a, b) => b.sent - a.sent); };
export const plain = (msgs: Record<string, Msg[]>, over: Partial<World> = {}): World => ({ msgs, names: namesOf(msgs), truth: truthOf(msgs), answer: () => OK, end: 0, watch: Object.keys(msgs), ...over });
export const w = (n: string, sent: number, ends: number, more: Partial<Msg> = {}): Msg => ({ id: n, file: n, type: "Alert", sent, ends, from: sent, until: Infinity, region: Math.floor(mix(n) * 10), ...more });

function history(id: string, r: () => number, T0: number, end: number): Msg[] {
  const out: Msg[] = []; let n = 0; const inE = IN.has(id); const off = ["+00:00", "+02:00", "-06:00", "+13:00"][Math.floor(r() * 4)]!;
  const text = (t: number) => { const o = (Number(off.slice(1, 3)) * 60 + Number(off.slice(4))) * (off[0] === "-" ? -1 : 1); return new Date(t + o * MIN).toISOString().replace(/\.\d+Z/, off); };
  const add = (m: Msg) => { m.sentText = text(m.sent); if (r() < 0.25) m.ready = m.from + r() * 12 * MIN; out.push(m); return m; };
  for (let g = 0; g < 5; g++) for (let t = T0 - 5 * H + r() * 6 * H; t < end; t += (0.7 + 6 * r()) * H) {
    let cur = add(w(`${id}-${g}-${++n}`, sec(t), sec(t + (2 + 14 * r()) * H), { region: g }));
    while (r() < 0.75) {
      const at = sec(cur.sent + (r() < 0.15 ? 0 : 1 + 120 * r() * r()) * MIN); if (at >= cur.ends) break; const k = r();
      if (k < 0.45) { const old = cur; cur = add(w(`${id}-${g}-${++n}`, at, sec(at + (2 + 10 * r()) * H), { type: "Update", about: r() < 0.5 && old.about ? [old.id, ...old.about] : [old.id], region: g })); if (inE) old.until = cur.from + (r() < 0.2 ? 5 * MIN : 0); }
      else if (k < 0.85) { const c = add(w(`${id}-${g}-${++n}c`, at, r() < 0.5 ? cur.ends : at + H, { type: "Cancel", about: [cur.id], region: g })); if (inE) { cur.until = at + (r() < 0.2 ? 4 * MIN : 0); if (id === "is" || id === "de") c.until = at + 1; else c.until = at + r() * 30 * MIN; }
        const z = r(); if (z < 0.25) { const s2 = sec(at + (1 + 60 * r()) * MIN); if (s2 < cur.ends) { cur = add({ ...cur, file: `${cur.file}b`, sent: s2, from: s2, until: Infinity, type: "Alert", about: undefined, ready: undefined }); continue; } } break; }
      else if (inE) { cur.until = at; break; } else break;
    }
  }
  for (const m of out) if (m.type !== "Cancel" && m.until === Infinity && inE) m.until = m.ends;
  return out;
}
function fuzz(seed: number, T0: number, opt: { faults: boolean; kinds?: string[] } = { faults: true }): World {
  const r = rng(seed * 7919 + 11); const end = T0 + 14 * H; const ids = ["is", "no", "ec", "mx", "de", "fi"]; const msgs: Record<string, Msg[]> = {}; for (const id of ids) msgs[id] = history(id, r, T0, end);
  const names = namesOf(msgs);
  type F = { a: number; b: number; list: string; file: string; p: number; after?: string; tail: number };
  const RA = [undefined, "0", "-5", "30", "300", "Wed, 01 Jan 2020 00:00:00 GMT", "abc"];
  const faults: Record<string, F[]> = {}; for (const id of ids) { faults[id] = []; if (!opt.faults || r() < 0.15) continue; for (let t = T0 + r() * 3 * H; t < end; t += (0.3 + 3 * r()) * H) { const b = t + (0.05 + 3 * r() * r()) * H; const pick = (a: string[]) => a[Math.floor(r() * a.length)]!; faults[id].push({ a: t, b, list: pick(["ok", "ok", "503", "empty", "page", "429", "hang"]), file: pick(["ok", "503", "503", "429", "404", "page", "hang"]), p: r() < 0.3 ? 1 : 0.3 + 0.6 * r(), after: pick(RA as string[]), tail: r() < 0.25 ? r() * H : 0 }); t = b; } }
  const answer = (id: string, what: "list" | "file", name: string, t: number): Cond => { const f = faults[id]?.find((x) => t >= x.a && t < x.b + x.tail); if (f) { if (t >= f.b) return what === "list" ? { kind: "empty" } : OK; const k = what === "list" ? f.list : f.file; if (k !== "ok" && mix(`${seed} ${id} ${name} ${Math.floor(t / (3 * MIN))}`) < f.p) return k === "hang" ? { kind: "hang" } : k === "page" ? { kind: "page" } : k === "empty" ? { kind: "empty" } : { kind: "status", status: Number(k), after: k === "429" ? f.after : undefined }; }
    if (what === "file") { const m = msgs[id]?.find((x) => x.file === name); if (m?.ready && t < m.ready) return mix(name) < 0.5 ? { kind: "page" } : { kind: "status", status: 404 }; } return { kind: "ok", ms: 100 + 400 * mix(name + t) }; };
  const events: World["events"] = []; const nights = opt.faults ? Math.floor(r() * 7) : 0; for (let i = 0; i < nights; i++) events.push({ at: Math.floor(T0 + (0.2 + 13 * r()) * H), what: ["kill9", "restart", "restart9"][Math.floor(r() * 3)]! });
  const gone = r() < 0.25 ? T0 + (3 + 6 * r()) * H : Infinity; const back = gone + (0.6 + 3 * r()) * H;
  return { msgs, names, truth: truthOf(msgs), answer, events, end, watch: ids, away: (t) => t >= gone && t < back, broken: (id, m, t) => opt.faults && id === "de" && mix(`${seed} ${m.id} ${Math.floor(t / (40 * MIN))}`) < 0.04 };
}
import { MORE } from "./more";
export const SCENES: Record<string, (seed: number, T0: number, sourceOf: any) => World> = { fuzz: (s, T0) => fuzz(s, T0), calm: (s, T0) => fuzz(s, T0, { faults: false }), ...MORE };
