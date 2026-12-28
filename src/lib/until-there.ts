/**
 * Files of the app that didn't come, and when they're asked for again. While our server is away every open page misses
 * some, and thousands of pages asking for each of theirs every few seconds would fall on it just as it starts. So a page
 * waits longer each time, asks one small question for all of them, and gets the files once that is answered. Code that
 * tells of a warning (`urgent`) doesn't wait for that answer: it's asked for itself, every 20 seconds or so.
 */
const WAITS_MS = [5_000, 10_000, 20_000, 40_000, 60_000];
/** The longest wait while urgent code is among them. */
const URGENT_MS = 20_000;
/** Without a connection: seldom, in case the device is wrong about having none. */
const OFFLINE_MS = 60_000;
/** So long after the last question it's another outage, which begins with the short waits. */
const ANEW_MS = 150_000;
/** Every so many turns the files are asked for all the same: the small question may be what fails. */
const ANYWAY = 6;
const PATIENCE_MS = 10_000;

/** What to do once there's hope, and whether it's urgent. */
const waiting = new Map<() => void, boolean>();
let turn = 0;
let last = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let asking = false;

const offline = () => globalThis.navigator?.onLine === false;

/** Whether our server is there. The Android app has its files with it. (Looked up only here: its background runner, which has this code too, knows no `process`.) */
async function answers(): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_BUILD_TARGET === "mobile" || turn % ANYWAY === 0) return true;
  // Not AbortSignal.timeout(): phones before 2022 have none.
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), PATIENCE_MS);
  const there = await fetch("/api/health", { method: "HEAD", cache: "no-store", signal: stop.signal }).then((r) => r.ok, () => false);
  clearTimeout(late);
  return there;
}

function plan() {
  if (timer || !waiting.size) return;
  if (Date.now() - last > ANEW_MS) turn = 0;
  last = Date.now();
  const longest = [...waiting.values()].includes(true) ? URGENT_MS : Infinity;
  const wait = offline() ? OFFLINE_MS : Math.min(longest, WAITS_MS[Math.min(turn, WAITS_MS.length - 1)]!) * (0.75 + Math.random() * 0.5);
  timer = setTimeout(() => void look(), wait);
}

async function look() {
  stop();
  turn++;
  const urgent = [...waiting].filter(([, now]) => now).map(([ask]) => ask);
  for (const ask of urgent) waiting.delete(ask);
  for (const ask of urgent) ask();
  // The next turn doesn't wait for the answer: a server can take a question and say nothing.
  plan();
  if (asking || ![...waiting.values()].includes(false)) return;
  asking = true;
  const there = await answers();
  asking = false;
  if (there) all();
}

function all() {
  stop();
  const asks = [...waiting.keys()];
  waiting.clear();
  for (const ask of asks) ask();
}

function stop() {
  clearTimeout(timer);
  timer = undefined;
}

const online = () => {
  turn = 0;
  all();
};
/** Out of sleep the device may still say it has no connection. */
const seen = () => {
  if (waiting.size && !document.hidden) void look();
};

/**
 * Calls `ask` once when it's worth asking again for a file that didn't come: with the page's other missing ones, at once
 * when the connection is back, and sooner when somebody comes back to the page. What's returned calls it off.
 */
export function askAgain(ask: () => void, urgent = false): () => void {
  // The server and workers have no window. (The same listener twice is one.)
  globalThis.addEventListener?.("online", online);
  globalThis.document?.addEventListener("visibilitychange", seen);
  const sooner = urgent && ![...waiting.values()].includes(true);
  waiting.set(ask, urgent);
  if (sooner) stop();
  plan();
  return () => {
    waiting.delete(ask);
    if (!waiting.size) stop();
  };
}

/** A connection that dropped for a moment: these first tries are each file's own. */
const SOON_MS = [500, 1000, 2000];

/**
 * A `load` that doesn't give up, for code the app can't do without (the notification checks: `urgent`): a file that
 * didn't come is asked for again until it's there.
 */
export const untilThere =
  <T>(load: () => Promise<T>, urgent = false) =>
  async (): Promise<T> => {
    for (let tries = 0; ; tries++) {
      try {
        return await load();
      } catch {
        // The first tries after the connection is back come quickly again.
        if (offline()) tries = -1;
        await new Promise<void>((r) => void (SOON_MS[tries] ? setTimeout(r, SOON_MS[tries]) : askAgain(r, urgent)));
      }
    }
  };

const HELD_MS = 10_000;

/**
 * A `load` for code that's wanted with every question to the server, several a minute: once its file has failed it fails
 * at once, and is asked for again with the page's other missing ones. `anyway`: a question that can't wait for that, though
 * not within ten seconds of the last try: a failed question is asked anew after one, two and four.
 */
export function held<T>(load: () => Promise<T>): (anyway?: boolean) => Promise<T> {
  let missing: unknown;
  let tried = 0;
  return async (anyway) => {
    if (missing && !(anyway && Date.now() - tried >= HELD_MS)) throw missing;
    tried = Date.now();
    try {
      const code = await load();
      missing = undefined;
      return code;
    } catch (err) {
      if (!missing) askAgain(() => (missing = undefined), true);
      throw (missing = err ?? new Error("The file didn't come"));
    }
  };
}
