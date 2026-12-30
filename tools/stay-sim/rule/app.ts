/** Both versions behind one face: the reader's process, the disk, and what the app shows (keep.ts, in short). */
import { reader as newReader } from "@branch/server/world/reader";
import { answered as oldAnswered, type Answered } from "@live/server/world/answered";
import { gather as oldGather, newMemory as oldMemory } from "@live/server/world/gather";
import { keptLists as oldKept } from "@live/server/world/kept-lists";
import { sourceOf as oldSource } from "@live/world/sources";
import { sourceOf as newSource } from "@branch/world/sources";
import { tellsOf } from "@branch/world/tells";

export type How = (url: string, most: number, since: string | null) => Promise<{ body: Buffer; tag: string | null } | "same">;
type Got = Exclude<Answered, { failed: string }> & { missing?: true; stayed?: Record<string, number> };
type Ask = (q: { source: string; now: number; dir: string | null; kept?: true; again?: true }) => Promise<Answered>;

/** af17bb118's worker.ts, word for word, but for where its files come from. */
function oldReader(how: How, writeEveryMs?: number): Ask {
  const memories = new Map<string, ReturnType<typeof oldMemory>>();
  let lists: ReturnType<typeof oldKept> | undefined;
  return async ({ source: id, now, dir, kept }) => {
    if (dir) lists ??= oldKept(dir, writeEveryMs);
    if (kept) return lists?.of(id, now) ?? { source: id, failed: "none kept" };
    const source = oldSource(id)!;
    let memory = memories.get(id);
    if (!memory) memories.set(id, (memory = oldMemory()));
    try {
      const got = oldAnswered(id, await oldGather(source, memory, now, how));
      lists?.got(got, now);
      const unkept = lists?.trouble();
      return unkept ? { ...got, unkept } : got;
    } catch (err) {
      return { source: id, failed: err instanceof Error ? err.message.slice(0, 200) : "?" };
    }
  };
}
export const makeReader = (v: "branch" | "live", how: How, w?: number): Ask => (v === "live" ? oldReader(how, w) : (newReader(how as never, w) as Ask));
export const sourceIn = (v: "branch" | "live", id: string) => (v === "live" ? oldSource : newSource)(id)!;

/* A clock and timers of our own. */
interface Timer { at: number; run: () => void; owner: object }
export const clock = { now: 0, timers: [] as Timer[], owner: {} as object };
Date.now = () => clock.now;
const real = globalThis.setTimeout;
export const realTimeout = real;
globalThis.setTimeout = ((run: () => void, ms: number) => { const t = { at: clock.now + ms, run, owner: clock.owner }; clock.timers.push(t); return t; }) as never;
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

const MISSING_MS = [20_000, 60_000, 120_000], AGAIN_MS = 15_000;
export class App {
  disk = new Map<string, { data: string; mtimeMs: number }>();
  known: Got | null = null;
  kept = false;
  ask: Ask | null = null;
  owner = {};
  due: { at: number; failures: number; again?: { round: number }; times?: number } = { at: 0, failures: 0 };
  helperStarts = 0;
  hadList = false;
  constructor(public v: "branch" | "live", public id: string, public how: How, public everyMs: number) {}
  private use() { (globalThis as never as { __disk: unknown }).__disk = this.disk; clock.owner = this.owner; }
  private helper() { if (!this.ask) { this.owner = {}; this.use(); this.ask = makeReader(this.v, this.how, 60_000); this.helperStarts++; } return this.ask; }
  /** What was going to be written when the process ends is lost, as with SIGKILL. `half`: it ends while it writes. */
  async killHelper(crash?: "half" | "norename") {
    if (crash) { this.use(); (globalThis as never as { __crash?: string }).__crash = crash; const mine = clock.timers.filter((t) => t.owner === this.owner); for (const t of mine) t.run(); await settle(); (globalThis as never as { __crash?: string }).__crash = undefined; }
    clock.timers = clock.timers.filter((t) => t.owner !== this.owner);
    this.ask = null;
  }
  async flush() { this.use(); const mine = clock.timers.filter((t) => t.owner === this.owner && t.at <= clock.now); clock.timers = clock.timers.filter((t) => !mine.includes(t)); for (const t of mine) t.run(); await settle(); }
  async restart(now: number, crash?: "half" | "norename") {
    await this.killHelper(crash);
    this.known = null; this.due = { at: 0, failures: 0 };
    this.helper(); this.use();
    const got = await this.ask!({ source: this.id, now, dir: "/disk", kept: true });
    if (!("failed" in got)) { this.known = got as Got; this.kept = true; }
  }
  /** Returns what was asked: a round, a look, or nothing. */
  async turn(now: number): Promise<{ again: boolean; got: Answered } | null> {
    if (this.due.at > now) return null;
    const again = this.v === "branch" && !!this.due.again && this.due.at <= now && this.due.again.round > now;
    const ask = this.helper(); this.use();
    const got = (await ask({ source: this.id, now, dir: "/disk", ...(again && { again: true as const }) })) as Answered & { missing?: true };
    if ("failed" in got) {
      const failures = this.due.failures + 1;
      const most = this.v === "branch" && this.known?.read.unread ? this.everyMs : this.everyMs * 4;
      this.due = { at: now + Math.min(AGAIN_MS * 2 ** (failures - 1), most), failures, times: this.due.times };
    } else {
      const round = (again && this.due.again?.round) || now + this.everyMs;
      if (this.v === "live" || !got.missing) this.due = { at: round, failures: 0 };
      else {
        const times = (this.due.times ?? 0) + (again ? 1 : 0);
        const soon = now + (MISSING_MS[times] ?? Infinity);
        this.due = soon < round ? { at: soon, failures: 0, again: { round }, times } : { at: round, failures: 0, times };
      }
      this.known = got as Got; this.kept = false;
    }
    return { again, got };
  }
  shown(now: number) { return (this.known?.warnings ?? []).filter((w) => w.ends === null || Date.parse(w.ends) > now); }
  tells(now: number) { return tellsOf(this.known?.read ?? { readAt: 0, madeAt: null, unread: 0, undrawn: 0, newestAt: null }, sourceIn(this.v, this.id), now, false, this.kept).is; }
}
