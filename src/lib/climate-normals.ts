/** Apart from ./climate, which only the climate panel and the server need: every page starts with this. */
import type { ClimateTable } from "./climate";

/** Whether the table has the normal temperatures: ACIS can fail to send them while it sends the records. */
export const hasNormals = (c: ClimateTable) => c.hi.some((v) => v != null);
