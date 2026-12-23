import { isModeId, visibleModes, type ModeId } from "./registry";

/**
 * The mode the app is about to open, from the address (`?mode=`) and the saved settings as they lie in storage, before
 * either has been read into the stores: enough to ask for its code while the page is still starting. A wrong guess only
 * means that the right code is asked for a moment later.
 */
export function openingMode(query: string, saved: string | null): ModeId {
  let state: { mode?: unknown; professional?: unknown } = {};
  try {
    state = (JSON.parse(saved ?? "{}") as { state?: typeof state } | null)?.state ?? {};
  } catch {
    /* unreadable: the app starts with its defaults then */
  }
  const asked = new URLSearchParams(query).get("mode");
  const mode = isModeId(asked) ? asked : isModeId(state.mode) ? state.mode : "daily";
  return mode === "professional" && state.professional !== true ? "severe" : mode;
}

/** What browsers say about the connection (Safari and Firefox don't). */
export interface Connection {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * The modes whose code is worth having before they're opened, in the menu's order: the others, once the one on screen
 * is done. None for someone who saves data or has a slow connection: they get a mode's code when they open it.
 */
export function modesAhead(open: ModeId, professional: boolean, connection: Connection | undefined): ModeId[] {
  if (connection?.saveData || /^(slow-)?2g$|^3g$/.test(connection?.effectiveType ?? "")) return [];
  return visibleModes(professional).filter((id) => id !== open);
}
