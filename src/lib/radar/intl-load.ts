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
import { ownOn } from "./own/on";
import { ownTimesUrl, type OwnSourceId } from "./own/tiles";

/** So long a map of Italy waits for the answer before it shows Europe's. */
const WAIT_MS = 2_500;
const GIVE_UP_MS = 20_000;
/** So often it's asked whether they're there (again), while somebody looks. */
const AGAIN_MS = 5 * 60_000;
/** When their newest is this old the service has stopped: Europe's says more then. (It is there some 15 minutes after its time.) */
const OLD_MS = 30 * 60_000;

let on: readonly OwnSourceId[] = [];
let italy = false;
let here = false;
let asked = -Infinity;

const put = () => addRadars(tableOf(on, italy), look);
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

/** Rejects when our server doesn't say what it has: then it's asked again (`wantFar`), and nobody says that there's no radar. */
export async function arrive(view: readonly number[]) {
  on = await ownOn();
  await Promise.race([look(view), new Promise((r) => setTimeout(r, on.includes("italy") && touchesItaly(view) ? WAIT_MS : 0))]);
  here = true;
  put();
}
