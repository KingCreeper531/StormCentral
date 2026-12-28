import type { Late } from "./late-store";

/** The position is being shared. */
export const CHASER: Late = { name: "stormcentral:chaser:v1", load: () => import("./chaser-store"), needed: (saved) => /"sharing":\s*true/.test(saved) };

/** A theme or a plugin is installed: each has its type with it. Nearly nobody has one, and what reads them is 6 KB. */
export const ADDONS: Late = { name: "stormcentral:addons:v1", load: () => import("./addons-store"), needed: (saved) => /"type":/.test(saved) };
