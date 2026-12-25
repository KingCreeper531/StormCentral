/** Warnings that the weather service took down, for the notifications' engine. */
import { type Down, KEEP_MS } from "./told";

export const wasTakenDown = (down: Down, event: string, spot: string, listAt: number) => listAt < (down[`${event}@${spot}`] ?? 0);
/** Drops those no server can be behind by. */
export function forgetDown(down: Down, now: number) {
  for (const [k, at] of Object.entries(down)) if (at + KEEP_MS < now) delete down[k];
}
