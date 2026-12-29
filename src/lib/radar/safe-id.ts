import type { RadarFrame } from "./frames";

/** What the addresses of pictures in the colour-blind safe colours start with (./recolor-client). */
export const SAFE_SCHEME = "safe-colors";
/** The name a frame has on the map in those colours. Decoded radar is painted in them from the start, and keeps its own. */
export const safeId = (f: Pick<RadarFrame, "id" | "sweep">) => (f.sweep ? f.id : `${SAFE_SCHEME}-${f.id}`);
