/**
 * The radars outside the US and Canada, for a map: those our server makes pictures of, as far as it's switched on for them
 * (own/on.ts), and the services' own (intl-table.ts). Italy's are among them only while our server has them: its half is cut
 * out of Europe's picture then (own/italy.ts), and would be empty without. When they fail, Europe's picture is whole again
 * by itself. The two are swapped in one step, so no place is ever drawn from both.
 */
import { trueNow } from "../feeds/true-time";
import { addRadars } from "./intl";
import { tableOf } from "./intl-table";
import { touchesItaly } from "./own/italy";
import { ownOn, Resting } from "./own/on";
import { ownTimesUrl, type OwnSourceId } from "./own/tiles";

/** So long a map waits to hear which there are, before it shows what doesn't depend on that: Germany's, the Netherlands' and Japan's. */
const KNOW_MS = 2_000;
/** What doesn't come is asked for again after so long. */
const RETRY_MS = 20_000;
/** And so long after the word that they rest. */
const REST_MS = 10 * 60_000;
/** So long a map of Italy waits for the answer before it shows Europe's. */
const WAIT_MS = 2_500;
const GIVE_UP_MS = 20_000;
/** So often it's asked whether they're there (again), while somebody looks. */
const AGAIN_MS = 5 * 60_000;
/** When their newest is this old the service has stopped: Europe's says more then. (It is there some 15 minutes after its time.) */
const OLD_MS = 30 * 60_000;

let on: readonly OwnSourceId[] = [];
/** Our server has said which it makes. Until then nobody says that there's no radar (`farUnknown`). */
let sure = false;
let italy = false;
let here = false;
let asked = -Infinity;

const put = () => addRadars(tableOf(on, italy), look, !sure);
function turn(to: boolean) {
  if (to === italy) return;
  italy = to;
  if (here) put();
}

async function look(view: readonly number[]) {
  if (!on.includes("italy") || Date.now() - asked < AGAIN_MS || !touchesItaly(view)) return;
  asked = Date.now();
  try {
    const res = await fetch(ownTimesUrl("italy", 60) ?? "/api/radar/intl?src=italy&minutes=60", { signal: AbortSignal.timeout(GIVE_UP_MS) });
    const newest = res.ok ? ((await res.json()) as { times?: string[] }).times?.at(-1) : undefined;
    turn(!!newest && trueNow() - Date.parse(newest) < OLD_MS);
  } catch {
    turn(false);
  }
}

/** Their list or a picture couldn't be had. */
export function italyFailed() {
  asked = Date.now();
  turn(false);
}

/** Until it's answered. */
async function ask() {
  try {
    on = await ownOn();
    sure = true;
    if (here) put();
  } catch (err) {
    setTimeout(() => void ask(), err instanceof Resting ? REST_MS : RETRY_MS);
  }
}

const within = (work: Promise<void>, ms: number) => Promise.race([work, new Promise<void>((r) => setTimeout(r, ms))]);

export async function arrive(view: readonly number[]) {
  await within(ask(), KNOW_MS);
  if (on.includes("italy") && touchesItaly(view)) await within(look(view), WAIT_MS);
  here = true;
  put();
}
