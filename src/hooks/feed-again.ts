import { isTransient } from "@/lib/api/http";

/**
 * How long after the few quick tries reports and news are asked for again. One number for each device, so that not all of
 * them ask in the same second: a new one at each drawing would start the wait anew each time, and it might never end.
 */
const AGAIN_MS = 20_000 + Math.random() * 20_000;
/** A server that is full on a storm day has room again a little later. */
export const feedAgain = ({ state }: { state: { error: Error | null } }) => (state.error && isTransient(state.error) ? AGAIN_MS : false);
