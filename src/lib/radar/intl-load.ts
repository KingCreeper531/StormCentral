/**
 * The radars outside the US and Canada, for a map. Italy's are among them only while our server has them: its half is cut
 * out of Europe's picture then (own/italy.ts), and would be empty without. When they fail, Europe's picture is whole again
 * by itself. The two are swapped in one step, so no place is ever drawn from both.
 */
import { addRadars } from "./intl";
import { FAR, WITH_ITALY } from "./intl-table";
import { touchesItaly } from "./own/italy";
import { ownTimesUrl } from "./own/tiles";

/** So long a map of Italy waits for the answer before it shows Europe's. */
const WAIT_MS = 2_500;
const GIVE_UP_MS = 20_000;
/** So often it's asked whether they're there (again), while somebody looks. */
const AGAIN_MS = 5 * 60_000;

let on = false;
let here = false;
let asked = -Infinity;

/** Once known they stay in the table, for whoever still holds the name; they just see nothing. */
const put = () => addRadars({ ...FAR, ...(on ? WITH_ITALY : { italy: { ...WITH_ITALY.italy, sees: () => false } }) }, look);
function turn(to: boolean) {
  if (to === on) return;
  on = to;
  if (here) put();
}

async function look(view: readonly number[]) {
  if (Date.now() - asked < AGAIN_MS || !touchesItaly(view)) return;
  asked = Date.now();
  try {
    const res = await fetch(ownTimesUrl("italy", 60) ?? "/api/radar/intl?src=italy&minutes=60", { signal: AbortSignal.timeout(GIVE_UP_MS) });
    turn(res.ok && !!((await res.json()) as { times?: string[] }).times?.length);
  } catch {
    turn(false);
  }
}

/** Their list or a picture couldn't be had. */
export function italyFailed() {
  asked = Date.now();
  turn(false);
}

export async function arrive(view: readonly number[]) {
  await Promise.race([look(view), new Promise((r) => setTimeout(r, touchesItaly(view) ? WAIT_MS : 0))]);
  here = true;
  put();
}
