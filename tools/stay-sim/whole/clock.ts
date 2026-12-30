/* A clock of our own, before anything else is loaded. Whose timer it is goes by the asynchronous context: the helper's die with it, the app's never. */
import { AsyncLocalStorage } from "node:async_hooks"; const als = new AsyncLocalStorage<unknown>();
export interface T { at: number; run: () => void; owner: unknown; off?: boolean; n: number; unref(): T; ref(): T }
let timers: T[] = []; let n = 0; const RealDate = Date; const realImmediate = setImmediate;
export const W = { now: Date.parse("2026-12-20T00:00:00Z"), step: 0, as: <R,>(who: unknown, run: () => R): R => als.run(who, run), who: () => als.getStore() ?? null, starts: 0, took: 0, reader: null as unknown, helper: null as any,
  after(owner: unknown, ms: number, run: () => void): T { const t: T = { at: W.now + Math.max(0, Number(ms) || 0), run, owner, n: n++, unref: () => t, ref: () => t }; timers.push(t); return t; },
  clear(t?: T) { if (t) { t.off = true; timers = timers.filter((x) => x !== t); } }, drop(o: unknown) { for (const t of timers) if (t.owner === o) t.off = true; timers = timers.filter((t) => t.owner !== o); } };
(globalThis as any).__W = W; (globalThis as any).__disk = new Map();
class D extends RealDate { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(W.now + W.step); } static now() { return W.now + W.step; } }
globalThis.Date = D as never;
globalThis.setTimeout = ((run: () => void, ms: number) => W.after(W.who(), ms, run)) as never; globalThis.clearTimeout = ((t: T) => W.clear(t)) as never;
globalThis.setImmediate = ((run: () => void) => realImmediate(run)) as never;
AbortSignal.timeout = () => new AbortController().signal;
export const settle = async () => { for (let i = 0; i < 6; i++) await new Promise<void>((r) => realImmediate(() => r())); };
/** Until `end`, timer by timer. */
export async function run(end: number, each: () => void) { for (;;) { let t: T | undefined; for (const x of timers) if (!t || x.at < t.at || (x.at === t.at && x.n < t.n)) t = x; if (!t || t.at > end) break; W.clear(t); t.off = true; W.now = Math.max(W.now, t.at); const x = t; als.run(x.owner, () => x.run()); await settle(); each(); } W.now = end; }
