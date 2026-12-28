import "server-only";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { trueNow } from "../../feeds/true-time";
import { SOURCES, type WorldSource } from "../../world/sources";
import type { IssuerWords } from "../../world/types";
import type { Answered, Asked } from "./worker";

/**
 * Other countries' warnings, ready for everybody. One thread asks one source after the other, each as often as its entry
 * says, and only while somebody has looked at any of them lately. The app never waits for it: whoever asks gets what's
 * there, with its age. Nothing of the US's or Canada's goes this way.
 */
const FILE = path.join(process.cwd(), "src/lib/server/data/world-worker.mjs");
/** After this long without anybody the asking ends. The next one hears how old it is, and gets the new ones in a moment. */
const WANTED_MS = 30 * 60_000;
/** One source, with all its files. */
const PATIENCE_MS = 90_000;
/** After one that failed. Each time twice as long, up to its usual interval four times over. */
const AGAIN_MS = 60_000;
/** The thread's own memory. What's over it ends the thread, not the app. */
const LIMITS = { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 };

type Read = Exclude<Answered, { failed: string }>;
export interface Known extends Omit<Read, "pack" | "source" | "words"> {
  pack: string | null;
  words: Map<string, IssuerWords[]>;
}
interface State {
  known: Map<string, Known>;
  packs: Map<string, { bytes: Uint8Array<ArrayBuffer>; until: number }>;
  due: Map<string, { at: number; failures: number }>;
  wantedAt: number;
  worker: Worker | null;
  busy: boolean;
  timer?: ReturnType<typeof setTimeout>;
  told: Set<string>;
}
/** One for the process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralWorld?: State };
const s: State = (g.__stormcentralWorld ??= { known: new Map(), packs: new Map(), due: new Map(), wantedAt: 0, worker: null, busy: false, told: new Set() });

/** Those that are shown: compared with the issuer's own page. */
export const shown = (): readonly WorldSource[] => SOURCES.filter((x) => x.compared);
/** On our server only: elsewhere (Vercel, a computer at home) every copy would ask the sources for itself. */
export const kept = () => !process.env.VERCEL && !process.env.ON_DEMAND && process.env.BUILD_TARGET !== "desktop" && existsSync(FILE);

/** Said once each, or a source that is down for a week would fill the log. */
function tell(what: string) {
  if (s.told.has(what) || s.told.size > 200) return;
  s.told.add(what);
  console.error(`[world] ${what}`);
}

/** Somebody looks. */
export function want(): void {
  s.wantedAt = Date.now();
  if (!s.timer && !s.busy && kept()) next();
}

function next(): void {
  clearTimeout(s.timer);
  s.timer = undefined;
  if (s.busy) return;
  const now = Date.now();
  if (now - s.wantedAt > WANTED_MS) {
    // Nobody looks: the thread and its memory go too.
    void s.worker?.terminate();
    s.worker = null;
    return;
  }
  const first = shown().map((x) => ({ x, at: s.due.get(x.id)?.at ?? 0 })).sort((a, b) => a.at - b.at)[0];
  if (!first) return;
  // Never two within a second, so that the first look at all of them isn't one burst either.
  const wait = first.at > now ? first.at - now : 0;
  if (wait) {
    s.timer = setTimeout(next, Math.min(wait, WANTED_MS));
    s.timer.unref?.();
    return;
  }
  void one(first.x);
}

async function one(source: WorldSource): Promise<void> {
  s.busy = true;
  const got = await askWorker({ source: source.id, now: trueNow() }).catch((err: unknown): Answered => ({ source: source.id, failed: err instanceof Error ? err.message : "?" }));
  s.busy = false;
  if ("failed" in got) {
    const failures = (s.due.get(source.id)?.failures ?? 0) + 1;
    s.due.set(source.id, { at: Date.now() + Math.min(AGAIN_MS * 2 ** (failures - 1), source.everyMs * 4), failures });
    if (failures === 3) tell(`${source.id} can't be had: ${got.failed}`);
  } else {
    s.due.set(source.id, { at: Date.now() + source.everyMs, failures: 0 });
    put(source.id, got);
  }
  s.timer = setTimeout(next, 1_000);
  s.timer.unref?.();
}

export function put(id: string, { pack, words, read, warnings, box }: Read): void {
  const drawn = box !== null;
  const name = drawn ? createHash("sha1").update(pack).digest("base64url").slice(0, 16) : null;
  const now = Date.now();
  const before = s.known.get(id)?.pack;
  // A page may still have the list from before.
  if (before && before !== name) s.packs.get(before)!.until = now + 10 * 60_000;
  if (name) s.packs.set(name, { bytes: s.packs.get(name)?.bytes ?? new Uint8Array(pack), until: Infinity });
  for (const [k, p] of s.packs) if (p.until < now) s.packs.delete(k);
  s.known.set(id, { read, warnings, box, pack: name, words: new Map(Object.entries(words)) });
}

function thread(): Worker {
  if (s.worker) return s.worker;
  // Without the app's settings: its keys are none of this thread's business.
  const pass = Object.fromEntries(["HTTPS_PROXY", "NO_PROXY", "NODE_USE_ENV_PROXY", "NODE_EXTRA_CA_CERTS"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
  const worker = new Worker(FILE, { resourceLimits: LIMITS, env: pass });
  // These stay for as long as it lives: an error of a thread that nobody hears ends the whole app.
  const over = () => {
    if (s.worker === worker) s.worker = null;
  };
  worker.on("error", over);
  worker.on("exit", over);
  worker.unref();
  return (s.worker = worker);
}

function askWorker(asked: Asked): Promise<Answered> {
  const worker = thread();
  return new Promise<Answered>((resolve, reject) => {
    const answered = (a: Answered) => done(() => resolve(a));
    const failed = (err: Error) => done(() => reject(err));
    const ended = (code: number) => failed(new Error(`ended (${code})`));
    const timer = setTimeout(() => {
      if (s.worker === worker) s.worker = null;
      failed(new Error("took too long"));
      void worker.terminate();
    }, PATIENCE_MS);
    function done(run: () => void) {
      clearTimeout(timer);
      worker.off("message", answered).off("error", failed).off("exit", ended);
      run();
    }
    worker.on("message", answered).on("error", failed).on("exit", ended);
    worker.postMessage(asked);
  });
}

/** Waits a moment for sources nobody has asked for yet: the first look at a place after a quiet night. */
export async function soon(ids: readonly string[], ms: number): Promise<void> {
  for (const until = Date.now() + ms; kept() && Date.now() < until && ids.some((id) => !s.known.has(id) && !s.due.get(id)?.failures); ) await new Promise((r) => setTimeout(r, 100));
}

export const knownOf = (id: string) => s.known.get(id);
export const packOf = (id: string) => s.packs.get(id)?.bytes;
