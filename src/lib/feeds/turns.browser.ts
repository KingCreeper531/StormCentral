import type * as Server from "./turns";

/*
 * "#turns" where a browser loads it (package.json, "imports"): it asks for one person, and nobody waits. The line our
 * server keeps is in ./turns, and no page carries it.
 */
export const inTurn: typeof Server.inTurn = async (_url, run) => run();
export const crowded: typeof Server.crowded = () => ({ few: false, waiting: 0 });
export const gotNoTurn: typeof Server.gotNoTurn = () => false;
