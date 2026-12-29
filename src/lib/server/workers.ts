import "server-only";
import { trueNow } from "@/lib/feeds/true-time";
import { fetchStraight } from "./fetch-straight";
import { nextHourHealth } from "./next-hour";

/**
 * The programs that do heavy work for the app and are asked for their answers: our own forecast (forecast-server/),
 * the weather along a drive (drive-server/) and the radar pictures of other countries (radar-server/). They run beside the app, or on a second server (vps/worker.sh), which the app's server reaches
 * over an encrypted line as if it were here (vps/line.sh): then vps/setup.sh sets the addresses below.
 *
 * A line can be cut, silent or slow at any moment. Then nobody waits for it twice: a question has a short limit, and
 * after a few that weren't answered nobody is asked for a minute. Whoever wanted to know gets what they'd get without a
 * worker (Open-Meteo, the National Weather Service).
 */
const WORKERS = {
  forecast: { here: "http://127.0.0.1:8090", address: process.env.OWN_FORECAST_SERVER, on: () => !!process.env.NEXT_PUBLIC_OWN_FORECAST_FOR },
  drive: { here: "http://127.0.0.1:8091", address: process.env.DRIVE_SERVER, on: () => process.env.NEXT_PUBLIC_DRIVES === "on" && !!process.env.NEXT_PUBLIC_OWN_FORECAST_FOR },
  // Without an address the app makes these itself (own-radar/from.ts).
  radar: { here: "http://127.0.0.1:8092", address: process.env.ABROAD_RADAR_SERVER, on: () => !!process.env.ABROAD_RADAR_SERVER && !!process.env.ABROAD_RADAR && process.env.ABROAD_RADAR !== "off" },
};
export type WorkerName = keyof typeof WORKERS;
const addressOf = (name: WorkerName) => WORKERS[name].address || WORKERS[name].here;

/** So many questions in a row without an answer, and it counts as away. */
const FAILURES = 3;
/** For this long. Then one question goes out, and the others wait for how that ends. */
const AWAY_MS = 60_000;
/** An answer that says it's from later than this is a clock's mistake. */
const AHEAD_MS = 5 * 60_000;

interface State {
  /** In a row, without anything answered in between. */
  failures: number;
  /** When it last answered anything. */
  answeredAt: number;
  /** Nobody is asked before then. */
  until: number;
  /** What it said of itself, and when. */
  seen: { at: number; answers: boolean; newest: number | null; resting?: boolean; cannot?: string } | null;
  lookedAt: number;
}
/** One per process: Next.js has this module more than once, and the health page is to know what the others found out. */
const g = globalThis as typeof globalThis & { __stormcentralWorkers?: Partial<Record<WorkerName, State>> };
const stateOf = (name: WorkerName): State => ((g.__stormcentralWorkers ??= {})[name] ??= { failures: 0, answeredAt: -Infinity, until: 0, seen: null, lookedAt: -Infinity });

/** Nothing came from it in time, or nobody asked because nothing did before. */
export class WorkerAway extends Error {}

/**
 * Only as it is: sent on to nobody else (a redirect could lead to an address on this server), and not packed, or a few KB
 * could unpack to more than there is memory for. The line itself packs what goes through it.
 */
const plain = (init: RequestInit = {}): RequestInit => ({ ...init, cache: "no-store", headers: { ...init.headers, "Accept-Encoding": "identity" } });
async function readBytes(res: Response, most: number): Promise<Buffer<ArrayBuffer>> {
  const packed = res.headers.get("content-encoding");
  if (packed && packed !== "identity") {
    void res.body?.cancel().catch(() => {});
    throw new Error("Packed");
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of (res.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    // (Leaving the loop ends the connection.)
    if (size > most) throw new Error("Too long");
    parts.push(part);
  }
  return Buffer.concat(parts);
}
const readBody = async (res: Response, most: number) => JSON.parse((await readBytes(res, most)).toString("utf8")) as unknown;

export interface Limits {
  ms: number;
  /** Bytes. */
  most: number;
  init?: RequestInit;
}
/**
 * Its answer, whatever its status, whole, within `ms` and not longer than `most` bytes; or `WorkerAway`. (`performance.now`:
 * no clock that is set changes a pause.)
 */
export const askWorker = (name: WorkerName, path: string, limits: Limits) => ask(name, path, limits, readBody);
/** The same for a picture. */
export const askWorkerForBytes = (name: WorkerName, path: string, limits: Limits) => ask(name, path, limits, readBytes);

async function ask<T>(name: WorkerName, path: string, { ms, most, init }: Limits, read: (res: Response, most: number) => Promise<T>): Promise<{ status: number; body: T }> {
  const state = stateOf(name);
  const now = performance.now();
  if (state.failures >= FAILURES) {
    if (now < state.until) throw new WorkerAway(`${name} is away`);
    state.until = now + ms + 1_000;
  }
  try {
    // The limit counts for the body too: a line can be cut in the middle of an answer.
    const res = await fetchStraight(`${addressOf(name)}${path}`, { ...plain(init), signal: AbortSignal.timeout(ms) });
    const body = await read(res, most);
    if (state.failures >= FAILURES) console.log(`[workers] ${name} answers again`);
    state.failures = 0;
    state.answeredAt = performance.now();
    return { status: res.status, body };
  } catch {
    // In a rush some wait too long, and others are answered: then it isn't away.
    if (state.answeredAt > now) throw new WorkerAway(`${name} is busy`);
    // The questions that were under way when it went end together: the pause counts from the last of them.
    if (++state.failures === FAILURES) console.error(`[workers] ${name} doesn't answer; nobody is asked for a minute`);
    if (state.failures >= FAILURES) state.until = performance.now() + AWAY_MS;
    throw new WorkerAway(`${name} doesn't answer`);
  }
}

/** Whether something made from data of this time may still be shown, by the app's own right clock and not the worker's. */
export const isRecent = (time: unknown, oldestMs: number, now = trueNow()): time is number => typeof time === "number" && now - time <= oldestMs && time - now <= AHEAD_MS;

const LOOK_EVERY_MS = 60_000;
const LOOK_MS = 3_000;
/** Nobody may ask for hours, and what was seen then would pass for today's. */
const TRUST_MS = 5 * 60_000;

async function look(name: WorkerName): Promise<void> {
  const state = stateOf(name);
  try {
    // Past the pause and without counting for it: this one keeps nobody waiting.
    const res = await fetchStraight(`${addressOf(name)}/status`, { ...plain(), signal: AbortSignal.timeout(LOOK_MS) });
    const said = (await readBody(res, 50_000)) as { run?: string | null; runs?: string[]; resting?: unknown; cannot?: unknown } | null;
    const newest = Math.max(...[said?.run, ...(Array.isArray(said?.runs) ? said.runs : [])].map((t) => (typeof t === "string" ? Date.parse(t) : NaN)).filter((t) => !Number.isNaN(t)));
    state.seen = { at: performance.now(), answers: true, newest: Number.isFinite(newest) ? newest : null, ...(said?.resting === true && { resting: true }), ...(typeof said?.cannot === "string" && { cannot: said.cannot.slice(0, 200) }) };
  } catch {
    state.seen = { at: performance.now(), answers: false, newest: state.seen?.newest ?? null };
  }
}

export interface WorkerHealth {
  /** On this server, or on the second one. */
  on: "here" | "second";
  /** null: not known yet. */
  answers: boolean | null;
  /** It answers, and does nothing for now: its server needs the room for something else. */
  resting?: true;
  /** It answers, and says why it can't do its work. */
  cannot?: string;
  /** The time its newest result's data is from. */
  newest: string | null;
  ageMinutes: number | null;
  /** For our own forecast: what the pages were built with (next.config.ts), whatever the settings say since. */
  use?: string;
}
const aged = (newest: number | null) => {
  const time = new Date(newest ?? NaN);
  const known = !Number.isNaN(time.getTime());
  return { newest: known ? time.toISOString() : null, ageMinutes: known ? Math.round((trueNow() - time.getTime()) / 60_000) : null };
};

/**
 * For the health page: where each one runs and how old its last result is. Only those that are switched on. Never waits: a new look
 * is handed to `later`, once a minute at most.
 */
export function workersHealth(later: (work: () => Promise<void>) => void): Record<string, WorkerHealth> | undefined {
  const out: Record<string, WorkerHealth> = {};
  for (const name of Object.keys(WORKERS) as WorkerName[]) {
    if (!WORKERS[name].on()) continue;
    const state = stateOf(name);
    const now = performance.now();
    if (now - state.lookedAt >= LOOK_EVERY_MS) {
      state.lookedAt = now;
      later(() => look(name));
    }
    const seen = state.seen && now - state.seen.at < TRUST_MS ? state.seen : null;
    out[name] = {
      on: addressOf(name) === WORKERS[name].here ? "here" : "second",
      answers: seen?.answers ?? null,
      ...(seen?.resting && { resting: true as const }),
      ...(seen?.cannot && { cannot: seen.cannot }),
      ...aged(seen?.newest ?? null),
      ...(name === "forecast" && { use: process.env.OWN_FORECAST_BUILT_FOR ?? "" }),
    };
  }
  const nextHour = nextHourHealth();
  if (nextHour) out.nextHour = { on: "here", answers: true, ...aged(Date.parse(nextHour.newest)) };
  return Object.keys(out).length ? out : undefined;
}
