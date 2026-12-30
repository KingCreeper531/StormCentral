/**
 * Each country's last good list in a file, so that it outlives a restart: every new version of the app is one, and a
 * service that doesn't answer just then (Iceland's of Dec 29, 2026) would else take a warning off our map that we had.
 * In the helper process only: whatever is wrong with the file, the app never touches it. What comes from here is told as
 * an old list, with its time, until the source itself has answered (`kept` in ./keep).
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Exact } from "../../world/shape";
import type { Answered } from "./answered";

type List = Exclude<Answered, { failed: string }>;

/** Goes up when a list's or a warning's fields change (kept-lists.test.ts says so): what another version wrote isn't read. */
export const FORMAT = 1;
export const NAME = "world-lists.json";
/** Older ones don't count among those we have either (`counts` in lib/world/tells). */
const MAX_AGE_MS = 24 * 3_600_000;
/** All of them in the morning of Dec 29, 2026: 1.5 MB, with 187 warnings. */
const FILE_MOST = 20_000_000;
const UNPACKED_MOST = 40_000_000;
const WRITE_EVERY_MS = 60_000;

/** `at`: how old it is, by the older of its two times. `list`: packed, base64. Each by itself: a damaged one takes no other along. */
interface Saved {
  format: number;
  lists: Record<string, Packed>;
}
/** `empty`: since when its source's list has had nothing in it (./stay), epoch ms. Where there's no list to keep beside that, `list` is "": every version reads it as none. */
interface Packed {
  at: number;
  list: string;
  empty?: number;
}

const asOf = ({ readAt, madeAt }: List["read"]) => Math.min(readAt, madeAt ?? Infinity);
/** One from the future: a clock was wrong, then or now, and nobody knows how old it is. */
const inTime = (at: unknown, now: number) => typeof at === "number" && now - at <= MAX_AGE_MS && at <= now + 60_000;

const b64 = (a: Uint8Array | Float32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const bytes = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
const pack = (l: List) =>
  gzipSync(JSON.stringify({ ...l, pack: b64(l.pack), exact: Object.fromEntries(Object.entries(l.exact).map(([id, shape]) => [id, shape.map((rings) => rings.map(b64))])) }), { level: 4 }).toString("base64");

function unpack(list: string, id: string, now: number): List | null {
  try {
    // Its checksum holds for every byte of it: what comes out is what one of us wrote.
    const l = JSON.parse(gunzipSync(Buffer.from(list, "base64"), { maxOutputLength: UNPACKED_MOST }).toString()) as Omit<List, "pack" | "exact"> & { pack: string; exact: Record<string, string[][]> };
    if (l.source !== id || !inTime(asOf(l.read), now) || !l.warnings.every((w) => w.source === id && typeof w.id === "string" && Array.isArray(l.words[w.id]))) return null;
    const exact: Record<string, Exact> = Object.fromEntries(Object.entries(l.exact).map(([w, shape]) => [w, shape.map((rings) => rings.map((r) => new Float32Array(bytes(r).buffer)))]));
    if (!Object.keys(exact).every((w) => l.boxes[w]?.length === 4)) return null;
    return { ...l, pack: bytes(l.pack), exact };
  } catch {
    return null;
  }
}

export function keptLists(dir: string, writeEveryMs = WRITE_EVERY_MS) {
  const file = path.join(dir, NAME);
  const lists = new Map<string, Packed>();
  /** Not in the file yet. */
  const fresh = new Map<string, List>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let trouble: string | undefined;

  try {
    // What one that was stopped while writing left behind.
    for (const f of readdirSync(dir)) if (f.startsWith(`${NAME}.`) && f.endsWith(".new") && Date.now() - statSync(path.join(dir, f)).mtimeMs > 600_000) rmSync(path.join(dir, f), { force: true });
    const is = statSync(file);
    const saved = is.isFile() && is.size <= FILE_MOST ? (JSON.parse(readFileSync(file, "utf8")) as Saved) : null;
    if (saved?.format === FORMAT) for (const [id, l] of Object.entries(saved.lists)) if (typeof l?.at === "number" && typeof l.list === "string") lists.set(id, { at: l.at, list: l.list, ...(typeof l.empty === "number" && { empty: l.empty }) });
  } catch {
    /* none yet, half a file, or something else entirely */
  }

  /** All that's kept, as it goes into the file. */
  function saved(now: number): string {
    for (const [id, l] of fresh) lists.set(id, { at: asOf(l.read), list: pack(l) });
    fresh.clear();
    for (const [id, l] of lists) if (!inTime(l.at, now)) lists.delete(id);
    // Should they ever be too many bytes, the largest stay out, and all the others are kept.
    const all: Saved = { format: FORMAT, lists: {} };
    let size = 100;
    for (const [id, l] of [...lists].sort(([, a], [, b]) => a.list.length - b.list.length)) if ((size += l.list.length + 100) <= FILE_MOST) all.lists[id] = l;
    return JSON.stringify(all);
  }
  // Written beside it and put in its place whole. Two servers at once (one stopping, one starting) each write their own: the later one stays.
  const beside = () => `${file}.${randomUUID()}.new`;

  async function write(now: number) {
    const mine = beside();
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      // A newer list may have come while this one waited for its turn: it isn't one from the future.
      await writeFile(mine, saved(Math.max(now, lately)), { mode: 0o600 });
      // Ended meanwhile, with a newer one in its place (`end`).
      if (ended) return void (await rm(mine, { force: true }));
      await rename(mine, file);
      trouble = undefined;
      changed = false;
    } catch (err) {
      await rm(mine, { force: true }).catch(() => {});
      // "EACCES", without the file: its name is another one each time, and the app says each trouble once.
      trouble = (err as NodeJS.ErrnoException)?.code ?? "?";
    }
  }
  let ended = false;
  let lately = 0;
  let changed = false;
  /** One after the other: an older one that takes longer would else take the newer one's place. */
  let writing: Promise<void> | undefined;
  function start(now: number) {
    clearTimeout(timer);
    timer = undefined;
    if (writing) return void (more = now);
    writing = write(now).finally(() => {
      writing = undefined;
      const next = more;
      more = undefined;
      if (next != null) start(next);
    });
  }
  /** Something has to be written as soon as this writing is over. */
  let more: number | undefined;
  /** What each list last said, whatever its time: every word and shape of its warnings, and what was taken back. */
  const said = new Map<string, string>();

  return {
    /** The last good list of a source, if there's one that can be used. */
    of: (id: string, now: number): List | null => {
      const l = lists.get(id);
      const list = l && inTime(l.at, now) ? unpack(l.list, id, now) : null;
      return list && { ...list, ...(l!.empty != null && { emptySince: l!.empty }) };
    },
    /** Since when its source's list has had nothing in it, by what was kept. */
    emptySince: (id: string, now: number): number | undefined => {
      const l = lists.get(id);
      return l && inTime(l.at, now) ? l.empty : undefined;
    },
    /** A new one. It's written at once when it says something else than the last one; mere new times of a minute are written together. */
    got(l: List, now: number) {
      fresh.set(l.source, l);
      lately = now;
      const taken = Object.entries(l.trail?.taken ?? {}).map(([id, t]) => [id, t.sent, t.doubt]);
      const sum = createHash("sha1").update(l.pack).update(JSON.stringify(taken));
      // One after the other: Germany's of a bad day in one text are tens of megabytes.
      for (const w of l.warnings) sum.update(JSON.stringify([w, l.words[w.id]]));
      const says = sum.digest("base64");
      if (said.get(l.source) !== says) {
        said.set(l.source, says);
        start(now);
        return;
      }
      timer ??= setTimeout(() => start(now + writeEveryMs), writeEveryMs);
    },
    /** Its list has nothing in it any more, all of a sudden: the last one that had stays, with the time of the first empty one; or that time alone, where there's none that could still be used. */
    empty(id: string, since: number, now: number) {
      if (fresh.has(id)) lists.set(id, { at: asOf(fresh.get(id)!.read), list: pack(fresh.get(id)!) });
      fresh.delete(id);
      let l = lists.get(id);
      if (!l || !inTime(l.at, now)) lists.set(id, (l = { at: since, list: "" }));
      if (l.empty === since) return;
      l.empty = since;
      said.delete(id);
      lately = now;
      changed = true;
      start(now);
    },
    /** The process ends: whatever isn't in the file yet, now, for there's no later. */
    end() {
      if (!fresh.size && !writing && !changed) return;
      const mine = beside();
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        writeFileSync(mine, saved(lately), { mode: 0o600 });
        renameSync(mine, file);
        ended = true;
      } catch {
        rmSync(mine, { force: true });
      }
    },
    /** Why the last writing failed, if it did. */
    trouble: () => trouble,
  };
}
