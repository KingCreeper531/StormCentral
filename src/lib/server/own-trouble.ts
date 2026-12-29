import "server-only";
import { readFileSync } from "node:fs";

/** What our own server notes once a minute of what is wrong with it (vps/trouble.sh). Not there: another kind of server, or one set up before that. */
const FILE = `${process.env.TROUBLE_DIR || "/var/lib/stormcentral/trouble"}/status`;
const MINUTE = 60_000;
/** Older than this, or from later than now, it says nothing of now. */
const RECENT = 15 * MINUTE;
/**
 * Those that somebody has to put right on this server, and how long each has to be there without a break first: an update
 * takes much memory for some minutes, and one that failed is tried once more an hour later (vps/app-deploy.sh),
 * which itself may take up to an hour. The forecast's own are told under `workers`.
 */
const PATIENCE = { memory: 15 * MINUTE, disk: 15 * MINUTE, build: 130 * MINUTE };
type Trouble = keyof typeof PATIENCE;
const OURS = Object.keys(PATIENCE) as Trouble[];

/** Since when each is there. One per process: Next.js has this module more than once, and the health page is to know what the timer saw. */
const g = globalThis as typeof globalThis & { __stormcentralTrouble?: Map<Trouble, number> };
const since = (g.__stormcentralTrouble ??= new Map());

/** Looks at what is noted now. False: nothing is, or it's old. */
function look(now: number): boolean {
  let there: string[] | null = null;
  try {
    // The time is in the first line: on a full disk the file is written over in its place.
    const [at, ...notes] = readFileSync(/* turbopackIgnore: true */ FILE, "utf8").slice(0, 2_000).split("\n");
    if (/^\d{1,12}$/.test(at!) && Math.abs(now - Number(at) * 1000) <= RECENT) there = notes;
  } catch {
    // Not there.
  }
  for (const t of OURS) {
    if (!there?.includes(t)) since.delete(t);
    else if (!since.has(t)) since.set(t, now);
  }
  return there !== null;
}

/** Once, when our server starts (src/instrumentation.ts): the health page may be asked only once a day, and then has to know for how long. */
export function watchServer() {
  look(Date.now());
  setInterval(() => look(Date.now()), MINUTE).unref();
}

/**
 * For the health page, which everybody can read: only whether somebody should have a look at this server, not at what.
 * Nothing while there's trouble that may pass by itself. It can't fail: the update script takes a health page that doesn't
 * answer for a broken version.
 */
export function serverState(now = Date.now()): "well" | "look" | undefined {
  if (!look(now)) return undefined;
  if (OURS.some((t) => since.has(t) && now - since.get(t)! >= PATIENCE[t])) return "look";
  return since.size ? undefined : "well";
}
