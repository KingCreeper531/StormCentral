import type { Late } from "./late-store";

/** The position is being shared. */
export const CHASER: Late = { name: "stormcentral:chaser:v1", load: () => import("./chaser-store"), needed: (saved) => /"sharing":\s*true/.test(saved) };
